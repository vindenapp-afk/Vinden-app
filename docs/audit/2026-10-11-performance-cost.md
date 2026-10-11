# Performance and cost — slice 4 (first pass)

Date: 11 October 2026. Environment: **developer laptop**, Windows 11, API under `nest start --watch` (ts-node, no production build, single process), Postgres/Redis/MinIO in Docker Desktop on the same machine, load generator on the same machine. Fixture: 50 `loadtest_*` users, 2,042 posts (407 works), ring connection mesh. Results are directional, **not production capacity numbers**.

## API latency (sequential, 150 samples/endpoint, warm, 50 distinct users)

| Endpoint | p50 | p95 | p99 | KB/resp | Notes |
|---|---|---|---|---|---|
| `GET /feed/home` | 16 ms | 39 | 65 | 14.4 | 20 items (~720 B/item) |
| `GET /feed/home?limit=50` | 19 | 44 | 88 | 35.8 | |
| `GET /profiles/:username` | 13 | 39 | 52 | 0.5 | |
| `GET /profiles/:u/posts` | 11 | 33 | 47 | 14.4 | |
| `GET /conversations` | 8 | 23 | 41 | 0.3 | **empty list — not representative** |
| `GET /notifications` | 5 | 20 | 28 | 0.0 | **empty — not representative** |
| `GET /notifications/unread-counts` | 4 | 17 | 28 | 0.1 | |
| `GET /search?type=all` | 8 | 22 | 39 | 1.0 | |
| `GET /search?type=people` | 8 | 34 | 60 | 3.7 | |
| `GET /communities/recommended` | 6 | 21 | 23 | 3.4 | |
| `GET /events` | 5 | 20 | 35 | 0.0 | **empty — not representative** |
| `GET /jobs` | 10 | 38 | 61 | 13.3 | |
| **`GET /works/feed`** | **40** | 59 | 100 | 12.4 | slowest; ~23 rps/core |
| `GET /connections` | 6 | 25 | 45 | 2.5 | |

Concurrency 10 (same box): feed 117 rps, p50 83 ms / p95 130 ms; profile 160 rps; conversations 179 rps; search 147 rps. These are dominated by a single dev-mode Node process sharing CPU with the load generator and Docker.

**NOT MEASURED:** populated conversations/notifications/events (fixture lacked them), write paths, WebSocket fan-out, cold start, memory/CPU, production build, remote network, Redis/DB on separate hosts, p99.9, soak.

## Browser (production build, headless Chromium, localhost)
- `/home` issues 4 API calls (`/auth/me`, `/feed/home`, two unread-count calls), no duplicates; `/events` and `/profile` 2 calls each. (Dev server shows 7 because React StrictMode re-runs effects.)
- All 24 audited routes settle in ~0.95–1.0 s *including* Playwright's 500 ms network-idle wait, i.e. roughly 0.45 s to usable on localhost. Main JS chunk 324 kB (104 kB gzip); largest route chunk 48 kB (14 kB gzip).

## Findings
| # | Sev | Finding | Status |
|---|---|---|---|
| P-1 | P2 | `GET /works/feed` (recommended sort) scores a 500-row pool with three correlated sub-selects per row and a TypeScript ranker on **every** request; 40 ms p50 and ~23 rps/core is ~3× the home feed. Cost is O(`POOL_SIZE`), independent of table size. Indexes are already appropriate (`posts_work_feed_keyset_idx` partial index, `work_link_clicks(post_id, clicked_at)`), so more indexes will not help. | Not changed. Options: cache the ranked pool per `(viewer, scope)` for 30–60 s (cursor already pins `t0`), or shrink the pool. Needs a ranking-freshness decision. |
| P-2 | P2 | **No completion cap on any LLM call.** None of the 5 Groq call sites set `max_tokens`, so output length is unbounded — latency/cost exposure, and a prompt-injection amplifier (a hostile PDF/README can ask the model to emit a long answer). | **Fixed**: `llm_max_output_tokens=2048` (verification) and `resume_max_output_tokens=1024` (résumé), both configurable. Real outputs are bounded well below that (≤ 20 skill scores, ≤ 15-item lists, ≤ 6 reasons). AI-service suite 165/165 in a throw-away container. |
| P-3 | P3 | No result cache for verification: re-verifying an unchanged artifact repeats 3 LLM calls (classify 8B → analyze 70B → score-skills 70B), plus one corrective retry per call on invalid JSON (worst case 6). Spend is bounded by the `verification` rate class (5 per user per day) = ≤ 15 calls (≤ 30 with retries) per user per day. | Not changed — content-hash cache is a design item (invalidate on model/prompt change). |
| P-4 | Info | Embeddings come from Pinecone Inference (`llama-text-embed-v2`, 1024-d) and are stored in Postgres/pgvector; `/v1/embed` 503s when unset and ranking degrades to lexical. No vector DB cost beyond inference. | — |

## LLM call inventory
| Trigger | Calls | Model | Notes |
|---|---|---|---|
| Work verification | classify + analysis + skill-score = 3 (≤ 6 with retries) | 8B fast, 70B ×2 | `temperature=0`, JSON mode, 5/user/day |
| Résumé parse | 1 (≤ 2) | 8B | text capped at `max_text_chars=12000` |
| Job-match embedding | 1 embed call per résumé/job index | Pinecone embed | async worker |

**Cost model: NOT PRODUCED.** Token counts per call were not measured (no provider key/traffic in this environment) and provider pricing was not looked up, so any dollar figure would be invented. The measurable levers are above: calls/action, caps, and the per-user daily limit.

## Scalability reading (inferred, not load-tested)
First bottleneck for a read-heavy product at this shape is Node CPU on the ranked feeds (`/works/feed`, then `/feed/home`) — scale API replicas horizontally; Postgres comes next via the visibility predicate's per-row `EXISTS` on `user_connections`. Redis is only the rate limiter, cache and queues. No architectural change is justified by the data collected.

---

# LLM usage telemetry (follow-up)

A cost model needs measured tokens and none could be measured without spending provider credits, so the service now **logs usage for every completion** (`hatch.llm.usage`): `operation`, `model`, `attempt`, `prompt_tokens`, `completion_tokens`, `total_tokens`, `latency_ms`, `finish_reason`. No prompt or document text is logged. `finish_reason=length` marks a completion cut by the new `max_tokens` cap, so a cap that is too low shows up immediately. 3 tests; AI-service suite 168/168.

**To get the cost model:** run a day of real verifications, then aggregate `llm_usage` lines by `operation` → mean/p95 tokens per call × calls per verification (3, ≤ 6 with corrective retries) × the provider's current per-token price. That arithmetic is deliberately left out until the tokens are real.
