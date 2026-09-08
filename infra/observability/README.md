# Observability stack (Stage 10 WS2.4)

Versioned Prometheus + Alertmanager + Tempo + Grafana config. The same files run
locally (compose profile) and ship to the ECS `hatch-observability` service.

## Run it

```bash
docker compose -f infra/docker/docker-compose.yml --profile observability up -d
```

| Service | URL | Notes |
|---|---|---|
| Grafana | http://localhost:3001 | admin/admin; datasources + 4 dashboards pre-provisioned |
| Prometheus | http://localhost:9090 | rules at `/alerts`, targets at `/targets` |
| Alertmanager | http://localhost:9093 | |
| Tempo | http://localhost:3200 | OTLP/HTTP ingest on `:4318` |

The API must be running for the `hatch-api` target to come up:

```bash
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 npm run dev
```

## What is where

| File | Purpose |
|---|---|
| `prometheus.yml` | Scrape config — `api:9464` and `worker:9465`, separate jobs |
| `alerts.yml` | 14 rules across API / queues / realtime / data / process |
| `alertmanager.yml` | Routing, grouping, inhibition |
| `tempo.yml` | Single-binary trace backend |
| `grafana/provisioning/` | Datasources + dashboard provider |
| `grafana/dashboards/` | API RED, Queues, Realtime, DB & Drift |

## Two things worth knowing

**`/metrics` is on its own port.** `METRICS_PORT` (9464) is separate from the API
port so the ALB never exposes it — no auth needed because it is simply not
routable from outside. Scrape targets 9464, never 3000.

**api and worker are scraped as separate jobs** because they carry different
instruments. The API owns the HTTP RED histogram and the WS gauge; the worker
owns queue depth and counter drift (`QueueMetricsService` and `SchedulerWorker`
only run when `PROCESS_ROLE ∈ {worker, all}`). Merging them would make "which
role is behind?" unanswerable mid-incident.

With the default single `PROCESS_ROLE=all` process, the `hatch-worker` target is
**DOWN and that is expected** — every instrument is already on the api target. To
exercise the split locally, run a second process with `PROCESS_ROLE=worker
METRICS_PORT=9465`.

## Alert → runbook

Every rule carries a `runbook` annotation pointing at `docs/runbooks/`, so the
page contains the fix procedure rather than just the symptom. Thresholds are
duplicated from `docs/slo.md` — change them there first.

## Counter drift

`counter_drift_corrections{counter}` is set nightly by the reconcile job and
counts rows whose denormalized counter **disagreed** with its source table (the
reconcile uses `IS DISTINCT FROM`, so it reports real drift, not rows scanned).
Healthy is ~0: the counter workers are idempotent and floor at 0, so persistent
drift means the event bus is losing or double-applying messages. It stays absent
until the first reconcile runs at 03:00 — `ReconcileNotRunning` covers the case
where it never appears.

## Local gotcha: nothing scrapes and the API hangs at boot

On Windows, `wslrelay.exe` can claim `[::1]:6379` / `[::1]:6380` and black-hole
them while Docker's IPv4 mapping still works. `localhost` resolves to `::1`
first, so the app connects to the relay and BullMQ — configured with
`maxRetriesPerRequest: null` — retries **forever without erroring**, hanging
`NestFactory.create` with no log output at all (`bufferLogs: true` swallows
everything up to that point).

Symptom: the process starts, prints nothing past the Clerk telemetry banner, and
never listens. Fix: use `127.0.0.1` instead of `localhost` in `REDIS_CACHE_URL`
and `REDIS_QUEUE_URL`, or restart the WSL relay.
