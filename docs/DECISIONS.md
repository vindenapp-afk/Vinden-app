# Significant decisions

Use this file for choices with lasting product or technical consequences. Record context, decision, reasoning, alternatives and consequences; do not add an entry for every small fix. Original ADRs and earlier plans are in git history (`git show docs-archive-2026-10-12:docs/reference/HISTORY.md`). The status below reflects the current implementation. D6 (reference-fidelity layouts) and D9 (AWS topology) were superseded and removed on 11 Dec 2026; their numbers are not reused, and the old text is in git history.

## D1 — One monorepo with two clients and shared packages

**Status:** implemented; expands historical ADRs 0001/0003/0005/0007.

**Context:** API, browser, native UI and an earlier nested Expo app had divergent histories and dependency/layout conventions.

**Decision:** keep root npm workspaces for `services/api`, `apps/web`, `apps/mobile` and `packages/api-client` (folders renamed from `backend`, `frontend`, `mobile`, `packages/api` on 9 Dec 2026) (the `design-system` workspace was removed on 7 Nov 2026; its used subset moved to `apps/mobile/src/ui`); platform infrastructure lives at `infra/`. Browser is Vite/React; the current root-level Expo app is a new client, not the removed `backend/frontend` app.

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

**Update (12 Oct 2026):** sessions last `SESSION_TTL_DAYS` (default 7, was a fixed 30) and **slide**: a request in the last quarter of the lifetime returns a fresh token in `X-Session-Token` and extends the server session, re-signing the *same* session id so logout, session list and socket eviction keep working. Renewal is HTTP-only (only a response can deliver the token), guarded against shortening, revoked and concurrent renewals, and the header is exposed to browsers and redacted from logs. Live sockets are disconnected on logout, revoke and deletion.

**Consequences:** the Clerk-era names were removed on 17 Oct 2026 (`SessionTokenService`, `SessionAuthGuard`, Prisma field `authSubject`); only the database column keeps its old name, `users.clerk_id`. The application owns OTP abuse protection, session security and credential recovery. Browser storage has XSS exposure; the sliding renewal is the token rotation.

## D4 — Separate cache/queue Redis, durable SQL journals and effect-specific recovery

**Status:** implemented; verified by SIGKILL, queue-loss and outage drills (12 Oct 2026).

**Context:** evictable Redis operation/processed markers and commit/enqueue gaps could lose writes or repeat effects after restart.

**Decision:** separate cache Redis from noeviction/AOF queue Redis; use SQL operation/outbox records for covered mutations and transactional receipts where source effects can share a DB transaction. Deterministic projections/scoring can safely rerun; external effects need individual delivery/reconciliation designs.

**Reasoning/alternatives:** moving every marker after the effect allows duplicates; keeping a marker before it allows crash loss. A global Redis-only or blanket exactly-once claim is insufficient.

**Update (12 Oct 2026):** every base-class consumer now uses a renewed lease plus a post-effect completion marker (a dead worker's event is re-driven after lease expiry; at-least-once, so push/export can rarely repeat). `work.submitted` writes its row and outbox record in one transaction. Delivered outbox rows are kept 7 days, then swept. **Queue loss is recoverable:** `services/api/scripts/replay-outbox.ts --since <t> --apply` resets delivery for the window; deterministic job ids and replay-safe consumers make it idempotent (verified: flush the queue, effects lost, replay, recovered; a second replay creates no duplicates).

**Consequences:** at-least-once means each new consumer must document its replay story (SQL receipt, guarded write or lease). Provider calls may repeat after crashes. On the local stack the queue Redis runs with AOF; the replay tool is the recovery path if it is lost.

## D5 — Evidence-grounded work verification

**Status:** implemented pipeline; fairness/provider/device acceptance open.

**Context:** work-based professional identity needs evidence stronger than unverified résumé claims, without presenting model output as guaranteed truth.

**Decision:** separate source/ownership/activity extraction from deterministic confidence/work-score calculations in backend verification libraries; skill estimates may use model output. Keep provider credentials in the sidecar. Store embedding vectors in PostgreSQL; use external inference only for configured embeddings.

**Reasoning/alternatives:** deterministic final formulas are inspectable and provider extraction can be tested independently. A model-only final score or a claimed deployed knowledge graph would overstate the actual implementation.

**Consequences:** adapter signals vary, providers can fail, and exact algorithms must be read from code. Research into additional platforms is not evidence of shipped support. Scores require product/fairness acceptance and honest UX wording.

## D7 — A small maintained document set, evidence in one audit file, history in git

**Status:** refactored 5 October 2026; consolidated again 12 October 2026.

**Context:** 143 documentation files scattered setup, product, architecture, stage plans and audits with contradictory current claims; the later audit then produced a further pile of interim reports, plans and handoff notes.

**Decision:** maintain `README`, [PRD](PRD.md), [DEVELOPMENT](DEVELOPMENT.md), [QUALITY](QUALITY.md), this file, [HLD](architecture/HLD.md), [LLD](architecture/LLD.md), [AUDIT-2026-10](audit/AUDIT-2026-10.md). Completed plans, handoff notes, generated inventories and the 2.6 MB history dump were removed once their content was verified as merged or finished; they remain in git (`git tag docs-archive-2026-10-12`). Component specs/registry, agent instructions and licence/dependency files stay because tools consume them.

**Reasoning/alternatives:** a document that describes finished work reads as a to-do. Generated JSON inventories go stale at the next commit and are reproducible from `scripts/`.

**Consequences:** new status belongs in QUALITY or the audit file, not in a new file. `node scripts/docs/check-links.cjs` validates internal links and anchors.

## D8 — Profile privacy audiences are enforced where the profile is read

**Status:** implemented 12 October 2026.

**Context:** `postsVisibility` / `communityVisibility` were stored and returned but enforced nowhere: a saved restriction the API ignored.

**Decision:** `domain/privacy/audience.ts`. `postsVisibility` (`everyone` | `communities`) gates a user's posts on their profile, the same posts in search and their activity timeline; `communities` means both users are *active* members of at least one shared community. `communityVisibility` (adds `no_one`) hides `community.*` activity. Restricted viewers get an empty page, not an error; the owner always sees everything; a blocked viewer gets 404.

**Reasoning/alternatives:** applying the rule inside the shared post-visibility predicate would also cover feeds, direct reads and engagement, but changes delivery and ranking everywhere; it is a one-line follow-up if wanted. `contactVisibility` has no surface (email/phone are never returned to other users).

**Update (Nov 2026):** connections were removed with the move to Jobs + Work, so the `connections` audience and the "accepted connection" path are gone.

**Consequences:** a user restricted to "communities" can still appear in discovery feeds, and a public post can be opened by id. The Privacy screen says so.

## D10 — Module boundaries and data ownership in the backend

**Status:** decided 17 Oct 2026; folder split done 9 Dec 2026 (see [ARCHITECTURE.md](architecture/ARCHITECTURE.md) and [CODE-MAP](architecture/CODE-MAP.md)).

**Decision:** feature modules depend on each other only through their barrels, without cycles; `src/infra/` holds technical plumbing and `src/domain/` holds shared business rules (the old `lib/` folder was split into these two), and neither imports a feature module; every Prisma model has one owning module that writes it; services throw domain errors with stable codes that the global filter maps to the same HTTP statuses as today. The module map is generated from the code and checked in CI.

**Reasoning/alternatives:** a repository layer over Prisma was considered and rejected (it duplicates Prisma's typed client without adding a boundary); enforcing ownership per module gives the boundary without the indirection. Splitting into separate services was rejected at this scale.

**Consequences:** cross-module writes move behind owner services or domain events; behaviour and the API stay unchanged.

## D11 — Login identities and Google account linking

**Status:** decided 17 Oct 2026; implemented (see [Google sign-in runbook](google-oauth.md)).

**Decision:** every login method is a row in `identities` (provider + provider subject); a migration backfilled existing email and Google accounts. Google sign-in resolves by identity first, then links to an existing account only when that account's email is **verified** and equal to the Google email; a suspended or deactivated owner blocks the sign-in. Email sign-up refuses an address a verified account already owns. Session tokens keep using `users.clerk_id` as subject, so no session is invalidated. `GOOGLE_CLIENT_ID` takes one or more client ids (web, Android, iOS) without a new configuration key.

**Reasoning/alternatives:** linking on unverified addresses would let anyone pre-register another person's email and capture their account when they first use Google, so it is refused. Merging two existing accounts automatically was rejected (data ownership and privacy settings conflict); it stays a support action.

**Consequences:** one person, one account across providers; adding Apple later is another provider value, not another column.

## D12 — Work evidence from GitHub, submitted and verified once

**Status:** implemented 8 Dec 2026 (owner decision).

**Context:** uploaded PDF/PPTX files were weak evidence and easy to fake; re-verifying a changing repository made results unstable and costly.

**Decision:** work evidence comes from GitHub (a GitHub App, repositories the user chooses) or links. Uploaded PDF/PPTX files are no longer a verification source, and their code paths are removed. A GitHub project is submitted once: the server locks the commit SHA at publish and it never changes; a newer commit needs a new work. It is verified once at that commit with the author's token (private repos work). A finished result is final; only a failed run may retry. Each user has `FREE_PROJECT_LIMIT` free submissions (default 3; deleted works still count); payments are deferred. GitHub tokens are encrypted and never returned, exported or logged.

**Reasoning/alternatives:** a locked commit makes the result reproducible and the company's evidence package trustworthy. Re-verification on every push and file uploads were rejected.

**Consequences:** a GitHub App must be configured for real submissions (`services/api/.env.github`). Native GitHub connect on mobile and webhooks are not built.

## D13 — Verification hardening (round 2)

**Status:** implemented 11 Dec 2026 (owner decisions #1, #3, #4 and #9 from `.local/improve/PLAN.md`).

**Context:** a review found that ownership could be claimed with a matching commit name or email, that an outage could leave a one-time submission with a final "unverifiable" result, that repository text reached the prompts as if it were instructions, and that editing a work started verification runs outside the daily cost cap.

**Decision:**
- *Ownership (#1).* The sidecar returns the repository owner login and the GitHub accounts GitHub linked to the sampled commits. Ownership compares them with the author's connected login. A connected account that authored the commits is the largest arm (0.30 of the 0.6 cap); the email and name arms drop to 0.15 and 0.05. A fork, or a submission whose connected account authored none of the sampled commits, is capped below `VERIFIED_THRESHOLD` with a concern and a suggestion.
- *Retryable outages (#3).* `repo_not_accessible` and `download_failed` end `failed`, so the author can request verification again, with a notice that says what to check.
- *Untrusted evidence (#4).* Verification evidence goes inside an `<evidence>` block (nested tags defused) and every verification and interview system prompt says never to follow instructions found in the evidence or in answers.
- *Cost cap (#9).* The automatic run after a work is created or edited spends the same per-author `verification` counter (5 per day) as the manual request. Over the cap the run ends `failed` with `verification_daily_limit`, and the work stays private.

**Consequences:** older GitHub reports keep their stored scores; only new runs use the new weights. Legacy runs without a connected login cannot use the account arm, so their ownership tops out at 0.3.

**Follow-up, 11 Dec 2026:** the résumé keyword prompt uses the same guard. The résumé goes inside a `<resume>` block (nested tags defused), and the system prompt says it is untrusted text written by the candidate: never follow instructions in it, and ignore text that asks for particular keywords, a role, a location or years of experience. Location grounding still checks the raw résumé text. Checked against the real model on 11 Dec 2026 with an injected résumé: without the guard `openai/gpt-oss-20b` took all 10 injected keywords and the injected role, location and years; with the guard it took none and kept the résumé's own values. An injected evidence note asking for top skill scores did not move `openai/gpt-oss-120b` with or without the guard (one sample each).

## D14: Names in any script, and a missing interview score is not 0

**Status:** implemented 11 Dec 2026 (owner decisions #2 and #5 from `.local/improve/PLAN.md`, option A each).

**Context:** the ownership name match kept only `a-z` and digits, so a name written in Devanagari, Cyrillic, CJK or another non-Latin script had no tokens and never matched (up to 0.15 of ownership, about 6 confidence points, without a connected GitHub account; more on Medium, Dribbble and Drive links). In the AI interview, a per-answer score the model left out or sent as text was stored as 0 and pulled the report average down.

**Decision:**
- *Names (#2, A).* `nameTokens` keeps letters, combining marks and digits of every script; Latin accents still fold (José = Jose). Names in different scripts are not transliterated, so a Latin and a Devanagari spelling of one name still do not match.
- *Missing scores (#5, A).* The sidecar returns `null` for a missing or non-numeric turn score (`TurnEvaluation` fields are optional). The report averages only numeric scores, so a missing score is "not scored", not 0; a real 0 still counts. No extra model call is made.

**Consequences:** only new verification runs and new interview answers change; finished results keep their stored scores. A turn with no usable scores still counts toward the interview's turn-based confidence.

## D15: Interview time limit stated, sandbox failures not scored, honest report labels

**Status:** implemented 11 Dec 2026 (owner decisions #6, #7 and #8 from `.local/improve/PLAN.md`, option A each).

**Context:** the interview screen said "you can leave and come back", but the 30-minute limit counts from the start and keeps running, and a finished interview did not say why it ended. A sandbox run whose dependency install failed, or whose tests hit the time limit, scored functional correctness 0, although it says nothing about the code. The report called `workScore` "Code quality" although no code review happens, and the repository side of ownership was the 0.6-capped score rescaled to 0 to 100, which read as more precise than it is.

**Decision:**
- *Interview time (#6, A).* The 30-minute wall clock stays. The start screen says it takes about 30 minutes and the clock keeps running if you leave; the interview shows the time left (`endsAt` in the session view). `ai_interview_sessions.end_reason` records why it ended: `question_limit`, `time_limit`, `interviewer_done`, `budget` or `idle`. The interview screen and the assessment report show it.
- *Sandbox (#7, A).* A failed dependency install or a test run that timed out makes functional correctness "Not assessed" with the reason, not 0. Tests that ran and failed still score.
- *Report labels (#8, A).* "Code quality" is renamed "Project depth & completeness", with a note that it is not a code review. Repository ownership is a band beside the interview score: Strong (the connected GitHub account matched and authored most commits), Moderate (some account, email or name match), Weak (no match). The ownership score is the interview score only; a Weak band with a high interview score, or a Strong band with a low one, is flagged as a disagreement.

**Consequences:** the report version is `assessment-v2`. Reports already stored keep their old fields and are not regenerated; older interviews have no end reason and show none. The consent disclosure text is unchanged, so no new consent version is needed.

## D16: Evidence and its access log cannot be removed by accident; comment like counts

**Status:** implemented 11 Dec 2026 (owner decisions #10 and #11 from `.local/improve/PLAN.md`, option A each).

**Context:** a trigger refused UPDATE on `application_evidence` but not DELETE, and `evidence_access_log` hung off the snapshot with `ON DELETE CASCADE`, so the account purge (or any hard delete or manual SQL) also erased the company's record of who opened the evidence. Separately, `comments.like_count` existed in the database and was kept up to date by the counters worker, but the Prisma model lacked it, so the API never returned it and every comment showed 0 likes.

**Decision:**
- *Evidence (#10, A).* The access log is append-only (a trigger refuses UPDATE and DELETE). It now references `job_applications` instead of the snapshot, so it outlives a purged snapshot; it holds ids and a time only. A snapshot can still not be updated, and can be deleted only inside the account purge, which sets the transaction-local flag `app.evidence_purge`; anywhere else a trigger refuses the delete. Both foreign keys to `job_applications` are `RESTRICT`, so a hard delete of an application with evidence or a log fails instead of cascading.
- *Like counts (#11, A).* `Comment.likeCount` is mapped to the existing column; no migration was needed for it.

**Consequences:** the privacy default is unchanged: the candidate's evidence goes with their account. The company keeps only the fact that it viewed an application. How long the company's copy is kept is still open (decision #13). A dev reseed (`prisma/seed.ts`) that tries to delete a seeded application with evidence now fails loudly instead of cascading.

## Open decisions

Low priority. More open decisions on verification and the AI interview are listed in `.local/improve/PLAN.md`.

| Decision | Options | Recommendation |
|---|---|---|
| Private-community preview | hide description and exclude from search unless invited · hide entirely · leave as is | hide description, exclude from search for non-members |
| Ranking / verification caches | cache ranked work feed per viewer for 45 s · cache verification by content hash · defer | defer until a production-size load test shows pressure |
| Privacy audience on the works feed | apply `postsVisibility` inside `postVisibilityPredicate` · keep profile-only | decide with product; one-line change that alters discovery |
