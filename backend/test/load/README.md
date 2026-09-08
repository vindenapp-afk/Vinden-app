# Load tests (Stage 10 WS6.1)

k6 scripts for the six hot paths. Plain JavaScript with no build step and **no
npm dependency** — k6 has its own JS runtime, so these run straight out of this
directory via the `grafana/k6` Docker image.

## Authentication

A load run cannot mint real Clerk session JWTs at thousands of VUs: the run
would end up measuring Clerk's rate limiter instead of ours, and tokens would
expire mid-test. So the API under test is started with:

```
LOAD_TEST_AUTH_BYPASS=true
```

which teaches `ClerkService` to accept `Bearer loadtest:<clerk_id>` for the
synthetic users created by `scripts/seed-load-users.ts`.

**This is a real authentication bypass.** `NODE_ENV=production` plus this flag is
a **boot failure** (`src/lib/config/config.schema.ts`), so the production image
physically cannot start with it enabled — the guard is enforced by config
validation, not by remembering to unset an environment variable. Never point a
load run at an internet-reachable deployment.

## Setup

```bash
# 1. Start the API against a database you are willing to write to.
#    OTEL_SDK_DISABLED matters — see "Disable console tracing" below.
LOAD_TEST_AUTH_BYPASS=true OTEL_SDK_DISABLED=true npm run dev

# 2. Seed the fixture (users, connection mesh, posts/works, group conversation).
npx ts-node scripts/seed-load-users.ts --users 50 --posts 500

# 3. Export what it prints.
export LOAD_USERS=50
export LOAD_CONVERSATION_ID=<uuid from the script>
```

Tear the fixture down with `npx ts-node scripts/seed-load-users.ts --purge`.

### Disable console tracing before measuring anything

Outside production, `src/tracing.ts` falls back to OpenTelemetry's
`ConsoleSpanExporter` when `OTEL_EXPORTER_OTLP_ENDPOINT` is unset — every span
is serialised and written to stdout. Under concurrency those writes block the
event loop and become the bottleneck, so the run measures span printing rather
than the API.

Measured on this codebase, 10 VUs across the six read endpoints:

| | p95 |
|---|---|
| Console span exporter on (the default in dev) | **863 ms** |
| `OTEL_SDK_DISABLED=true` | **56 ms** |

Same code, same queries, 15× apart. Always set `OTEL_SDK_DISABLED=true` (or
point `OTEL_EXPORTER_OTLP_ENDPOINT` at a real collector) before drawing any
conclusion from a load run. Production is unaffected — it never uses the console
exporter.

## Running

```bash
# CI smoke: 10 VU × 1m across the read paths
npm run load:smoke

# One scenario, full load profile
npm run load -- test/load/feed.js
```

Or invoke Docker directly (this is all the npm scripts do):

```bash
docker run --rm -i \
  -v "$PWD/test/load:/scripts" \
  -e BASE_URL=http://host.docker.internal:3000/api/v1 \
  -e LOAD_USERS=50 \
  -e PROFILE=load \
  grafana/k6 run /scripts/feed.js
```

On Linux, `host.docker.internal` needs
`--add-host=host.docker.internal:host-gateway`.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `BASE_URL` | `http://localhost:3000/api/v1` | API root, **including** the prefix |
| `WS_URL` | derived from `BASE_URL` | Socket.IO origin (no `/api/v1`) |
| `LOAD_USERS` | `50` | Seeded user count — must match the seeder |
| `LOAD_CONVERSATION_ID` | — | Required by `messaging.js` |
| `PROFILE` | `smoke` | `smoke` (10 VU × 1m) or `load` (the real ramp) |

## Scenarios

| Script | What it exercises |
|---|---|
| `feed.js` | Home feed, walking the cursor 3 pages deep |
| `profile.js` | Stranger profiles + posts tab, notifications list |
| `works.js` | `recommended` ranker (the 500-row pool), keyset sorts, job discovery |
| `write.js` | Post create + engagement burst — the event-bus amplifier |
| `messaging.js` | REST send with WS receipt timing (true end-to-end latency) |
| `ws-storm.js` | Connect storm ramping to 5,000 concurrent sockets |
| `smoke.js` | The CI gate — all read paths, 10 VU × 1m |

Two deliberate choices worth knowing about:

- **The feed walks its cursor.** A suite that only ever reads page 1 passes on
  an unindexed table; deep pagination is where a keyset degrades.
- **Messaging times receipt, not the POST.** `MESSAGE_NEW` goes to recipients
  only, so a VU's socket receives what *other* VUs sent. Each body carries the
  sender's timestamp and all VUs share one k6 process — one clock, so
  `now - sentAt` is a true end-to-end number rather than a round-trip estimate.

## Thresholds

From the Stage 10 NFRs. `thresholdsFor(scenario)` in `lib/config.js` composes
them: a common set (error rate, check rate, throttling) plus the scenario's own
latency budget, tagged to that scenario so one slow endpoint cannot hide inside
another's headroom.

- Reads (feed, profile, works, messaging): `p(95) < 300ms`
- Writes: `p(95) < 600ms` (they carry an event fan-out)
- Message end-to-end: `p(95) < 1000ms` — declared by `messaging.js` itself,
  since k6 rejects a threshold naming a metric the running script never defines
- Error rate: `< 0.1%`

### Pacing and the rate limiter

`RateLimitInterceptor` allows 100 req/60s **per user**, and each VU is one user,
so every scenario has to bound its own request rate — otherwise the run measures
a queue of throttled requests instead of the endpoints.

Pacing uses a wall-clock target (`lib/pace.js`), not a fixed `sleep()`. A fixed
sleep makes iteration duration depend on how fast the API answered, so speeding
the API up *raises* the request rate: a suite comfortably inside the limit can
fall outside it with no test change at all. That is not hypothetical — it
happened here the moment the tracing bottleneck above was removed.

`checkOk()` treats 429 as a pass (it is a correct response) but counts it in the
`rate_limited` metric, which is itself thresholded. A run that trips it should be
paced down, not granted a higher limit.

`smoke.js` uses a looser `p(95) < 1500ms`, on purpose: a shared CI runner with a
cold cache and a co-located Postgres is not the target hardware, and pinning the
gate to the production NFR would make it permanently flaky. It exists to catch
order-of-magnitude regressions — a keyset turned into a full scan, an N+1 added
to a card hydrator — not to certify capacity.

## Running the 5k connect storm

`ws-storm.js` at `PROFILE=load` needs headroom on both ends, or it caps out well
below target and looks like a server limit when it is a client one:

- **Client file descriptors** — `ulimit -n 65535`. The default 1024 caps you at
  ~1000 sockets.
- **Ephemeral ports** — one storm host cannot exceed ~28k outbound connections
  to a single destination. 5k is fine; 30k needs several load generators.
- **Server** — `PROCESS_ROLE=api` tasks only. The gateway holds one Redis
  adapter subscription per node, so watch cache-Redis connection count as you
  scale API tasks out.

## Interpreting results

The API p95 is only half the write story. A create that returns in 80ms while
the queue backs up indefinitely is still a failure — run `write.js` alongside
the queue-depth metric (`queue_jobs`, exposed on `METRICS_PORT`) and treat a
monotonically climbing backlog as a failed run regardless of what the HTTP
percentiles say.

When a read threshold fails, get the query plan before touching the code:
`test/integration/query-plans.test.ts` pins the six hot queries to their
indexes, and a plan regression usually shows up there first.
