# Significant decisions

Use this file for choices with lasting product or technical consequences. Record context, decision, reasoning, alternatives and consequences; do not add an entry for every small fix. Historical ADR originals are retained in [HISTORY](reference/HISTORY.md), with their original dates/statuses as historical statements. The status below reflects the current implementation.

## D1 — One monorepo with two clients and shared packages

**Status:** implemented; expands historical ADRs 0001/0003/0005/0007.

**Context:** API, browser, native UI and an earlier nested Expo app had divergent histories and dependency/layout conventions.

**Decision:** keep root npm workspaces for `backend`, `frontend`, `mobile`, `design-system` and `packages/api`; platform infrastructure lives at `infra/`. Browser is Vite/React; the current root-level Expo app is a new client, not the removed `backend/frontend` app.

**Reasoning/alternatives:** shared API hooks and compatible dependency resolution reduce duplicated networking and version drift. A single UI implementation was not selected; separate clients allow native and browser behavior. Separate repositories or vendored UI/API copies would add synchronization work.

**Consequences:** install from the root and preserve compatible React versions. Shared hooks do not eliminate screen parity work. Backend Docker builds still have a separate lockfile/context and need independent dependency checks. The old three-package description and “Expo removed” overview are superseded.

## D2 — NestJS modular monolith and role-selectable workers

**Status:** implemented; historical ADR 0002 retained.

**Context:** many related social/recruiting domains share authorization and transaction boundaries; asynchronous work needs independent throughput.

**Decision:** keep domain modules and public barrels in one NestJS codebase, with `api`, `worker` and `all` process roles. Use a private FastAPI sidecar for AI extraction/provider integration.

**Reasoning/alternatives:** maintain transaction consistency and avoid premature microservice coordination. Separate services per domain were not required by observed production load, which remains unknown.

**Consequences:** boundaries and shared DB schema require discipline. API/worker artifacts can be identical while runtime roles differ. Sidecar failures are external-effect/retry concerns, not solved by modularity.

## D3 — Local JWT authentication with SQL-backed sessions

**Status:** implemented; supersedes ADR 0004's deferred web auth and ADR 0008's initial stateless/single-admin phase.

**Context:** Clerk-dependent setup and unauthenticated placeholder screens prevented usable local end-to-end flows; stateless tokens could not support reliable revocation.

**Decision:** use local HS256 JWTs plus SQL sessions, email/password OTP signup/reset and optional Google exchange. Keep token access behind the auth/API seam; use localStorage on web and SecureStore natively.

**Reasoning/alternatives:** self-contained local operation and explicit revocation avoid mandatory third-party auth setup. Pure stateless tokens were insufficient for logout/reset/session controls; retaining Clerk as required runtime auth was rejected.

**Consequences:** legacy `ClerkService`/`clerkId` names remain but do not imply Clerk SDK use. The application owns OTP abuse protection, session security and credential recovery. Browser storage has XSS exposure; refresh-token rotation is not claimed.

## D4 — Separate cache/queue Redis, durable SQL journals and effect-specific recovery

**Status:** implemented on selected paths; remaining consumer rollout open.

**Context:** evictable Redis operation/processed markers and commit/enqueue gaps could lose writes or repeat effects after restart.

**Decision:** separate cache Redis from noeviction/AOF queue Redis; use SQL operation/outbox records for covered mutations and transactional receipts where source effects can share a DB transaction. Deterministic projections/scoring can safely rerun; external effects need individual delivery/reconciliation designs.

**Reasoning/alternatives:** moving every marker after the effect allows duplicates; keeping a marker before it allows crash loss. A global Redis-only or blanket exactly-once claim is insufficient.

**Consequences:** partial coverage must be documented. Historical cutover and retention need explicit policies. Queue loss still requires recovery beyond delivered outbox rows, and provider calls may repeat after crashes.

## D5 — Evidence-grounded work verification

**Status:** implemented pipeline; fairness/provider/device acceptance open.

**Context:** work-based professional identity needs evidence stronger than unverified résumé claims, without presenting model output as guaranteed truth.

**Decision:** separate source/ownership/activity extraction from deterministic confidence/work-score calculations in backend verification libraries; skill estimates may use model output. Keep provider credentials in the sidecar. Store embedding vectors in PostgreSQL; use external inference only for configured embeddings.

**Reasoning/alternatives:** deterministic final formulas are inspectable and provider extraction can be tested independently. A model-only final score or a claimed deployed knowledge graph would overstate the actual implementation.

**Consequences:** adapter signals vary, providers can fail, and exact algorithms must be read from code. Research into additional platforms is not evidence of shipped support. Scores require product/fairness acceptance and honest UX wording.

## D6 — Reference fidelity with platform-appropriate layouts

**Status:** implemented partially; user-directed desktop change on 5 October 2026.

**Context:** mobile reference exports guided the UI, but a fixed phone frame made the browser uncomfortable on desktop and independent icon substitutions drifted.

**Decision:** use shared exported SVG paths/local assets, a light Expo reference theme, and a fluid desktop browser shell. Preserve mobile-native behavior and readable web content widths. Use Inter while licensed Graphik assets are unavailable.

**Reasoning/alternatives:** copying a 393-point phone frame onto desktop was rejected by the user. Invented logo/icon replacements do not preserve reference fidelity. A complete new desktop visual system is not claimed.

**Consequences:** both clients need screen/state comparisons; the browser responsive change intentionally supersedes earlier phone-frame guidance. Asset correctness and token verification are not a full design pass.

## D7 — Six maintained project documents with specialized inputs and historical preservation

**Status:** documentation refactor, 5 October 2026.

**Context:** 143 documentation/text files scattered setup, product, architecture, stage plans and audits, with contradictory current claims.

**Decision:** maintain README plus PROJECT, ARCHITECTURE, DEVELOPMENT, QUALITY and this file. Preserve superseded source material in one clearly noncanonical history reference. Retain component specs/registry because verification tools consume them, agent instructions because tools discover them, and license/dependency files because they are operational/legal inputs.

**Reasoning/alternatives:** blindly deleting granular files risks losing unique contracts/evidence; leaving dozens of overlapping current guides preserves confusion. Each reader-facing topic now has one current owner.

**Consequences:** old paths map to current owners and historical sections in `documentation-map.json`; internal links must be checked. New overview content must be verified against source. Historical instructions/pricing/statuses must never be mistaken for current operating guidance.

## Historical choices now superseded

| Earlier claim | Current interpretation |
|---|---|
| Three-package monorepo | Five workspaces, including mobile and shared API |
| Removed nested Expo means no mobile client | Root `mobile/` is the current Expo app |
| Web auth deferred / Clerk required | Real email/OTP/reset and optional Google with local JWT/SQL sessions |
| Stateless single-admin JWTs with no session controls | SQL-backed sessions and revocation are implemented |
| Nested CI/deploy workflows run from repository root | Only root `.github/workflows/` is active; nested workflow files are historical |
| Browser must appear in a phone frame | User requested responsive desktop layout; current shell is fluid |
| Written AWS/DR plans imply deployed capacity/backups | Infrastructure source and planned drills are not deployment evidence |
