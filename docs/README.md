# Hatch documentation

Project-level documentation for the Hatch platform. Package-specific docs stay
with their package (`backend/README.md`, `frontend/README.md`, `frontend/TESTING.md`,
`design-system/README.md` + `INDEX.md`, and the `CLAUDE.md`/`AGENTS.md` agent
convention files).

| Path | What it is |
|------|-----------|
| [`PRD/hatch-prd.md`](PRD/hatch-prd.md) | **Product Requirements Document** — the canonical spec. Marks existing vs proposed functionality. |
| [`product/hatch-product-spec.md`](product/hatch-product-spec.md) | Deep behavioural spec of every feature (auth, onboarding, feed, profile, messages, communities, events, work, company, jobs) — flows, states, edge cases. |
| [`product/frontend-screens.md`](product/frontend-screens.md) | Screen-by-screen inventory of the web SPA and how each screen behaves. |
| [`product/vinden-verification.md`](product/vinden-verification.md) | The "Vinden" AI proof-of-work verification subsystem + Work-section social layer. |
| [`architecture/system-architecture.md`](architecture/system-architecture.md) | System + technical architecture (modular monolith, extraction seams, event bus, data model). |
| [`architecture/database.md`](architecture/database.md) | Database reference — schema conventions, the data model by domain (~75 tables), indexing, migrations, retention. |
| [`architecture/tech-stack.md`](architecture/tech-stack.md) | Tech-stack choices and procurement notes. |
| [`architecture/ai-service.md`](architecture/ai-service.md) | Overview of the FastAPI AI sidecar (`backend/ai-service/`). |
| [`api/`](api/) | API design guides. Runtime API reference is Swagger at `/api/docs`; [`api/README.md`](api/README.md) explains the `stage-*.md` files. |
| [`setup/README.md`](setup/README.md) | Local development setup for the whole repo. |
| [`deployment/`](deployment/) | AWS deployment guides, the ops runbook, disaster recovery. |
| [`development/development-plan.md`](development/development-plan.md) | The staged development plan. |
| [`development/end-to-end-stability-plan.md`](development/end-to-end-stability-plan.md) | End-to-end release plan covering supported journeys, reliability, stability, physical-device testing, CI and recovery gates. |
| [`development/reliability-release-acceptance.md`](development/reliability-release-acceptance.md) | Repeatable checks, implemented safeguards, recovery limits and physical-device/staging acceptance. |
| [`development/capability-inventory.md`](development/capability-inventory.md) | Current feature inventory, executed reliability baseline, first implementation changes and outstanding verification. |
| [`development/integration-plan.md`](development/integration-plan.md) | **Active** — wiring the web SPA to the NestJS API: auth pivot, repo restructure, and the M0–M8 milestone roadmap (see "Milestone sequence"). |
| [`development/testing.md`](development/testing.md) | Backend testing notes (see also `frontend/TESTING.md`). |
| [`development/history/`](development/history/) | Per-stage implementation plans (historical; kept for context — their internal relative links may be stale). |
| [`decisions/`](decisions/) | Architecture Decision Records (ADRs). |

## Conventions

- New ADRs: `decisions/NNNN-short-title.md`, incrementing `NNNN`.
- `development/history/` is an archive — do not update those files; write new plans elsewhere.
- Diagrams and long-form specs live here; keep short "how to run this package" notes in each package's own `README.md`.
