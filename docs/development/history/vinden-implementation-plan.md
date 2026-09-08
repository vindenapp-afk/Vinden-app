# Hatch — Vinden Proof-of-Work Verification (V1) — Implementation Plan

> **Source documents:** [vinden/vinden-ai.md](./vinden-ai.md) (Vinden AI platform doc v1.1 — §5 Proof of Work Verification Engine, §6 Work Score Engine, §12 Phase 1 cut), the Stage-7 résumé sidecar (`resume-service/` + `src/workers/resume-parse.worker.ts`) as the architectural template, and the Stage-9 Work Section (works are the verification target).
>
> **Prerequisite:** Stages 0–9 implemented & verified. Stage 10 (Hardening/AWS) is planned but NOT a dependency — this plan runs locally against the compose stack and containerizes the same way `resume-service` does. If Stage 10 lands first, the new sidecar slots into its ECS/Cloud Map pattern with one more service + secret.
>
> **Goal:** A work post (`post_type='work'`) with a GitHub repo or an attached PDF (research paper / report) can be **verified**: an async pipeline checks the source is real, estimates ownership, classifies the work, rates complexity, and produces a per-work **Verification Report** (confidence 0–100 + strong/weak signals + concerns) and a **Work Score** (complexity + completeness). Results surface on the work card and a report view.
>
> **Out of scope (V1 and beyond, per product):** any GitHub login/OAuth/token-based ownership — ownership is name/email matching against public data only. **Out of scope (V1):** verification steps 6/7/8/10/11 (external, domain-specific, contribution %, embedding fraud detection, AI Q&A discussion); the **full** versions of steps 3/4 (drafts/supporting-artifact comparison, LLM-judged timeline narrative). **V1 does ship free, heuristic-only slices of steps 3 (process) and 4 (timeline)** — added 2026-07-22, §0-15 — since they cost nothing beyond data already fetched for step 2. Figma/Loom/website adapters; knowledge graph; job-matching integration; vouch-weight reputation. Deferrables parked in Appendix C.

---

## §0 Resolved decisions

| # | Decision | Resolution | Why |
|---|----------|-----------|-----|
| 1 | Pipeline scope | Doc's Phase-1 cut — steps **1 (classify), 2 (source), 5 (ownership), 9 (complexity), 12 (report)** — for **GitHub + PDF** sources. Figma/YouTube-only works → `unverifiable`. | User decision 2026-07-21; PDF explicitly added for research papers. |
| 2 | Ownership method | **Name/email matching only — no login, no OAuth, no tokens, ever.** The Hatch profile's `name` + `email` are matched against public GitHub data: the repo owner's public profile display name / public email, and commit author names/emails; for PDFs, the metadata author + LLM-extracted byline. All GitHub data comes from anonymous fetches of public URLs (see §0-6). Ownership sub-score **capped at 0.6**, so overall confidence caps ≈ **76/100** — heuristic signals are spoofable and the cap says so honestly. | User decision 2026-07-22: no account linking of any kind; verify name and email only. |
| 3 | LLM provider | **Groq only**, exact resume-service pattern: JSON mode, temperature 0, pydantic validation ladder, 502 `llm_invalid_output` after retries. Two models via env: `GROQ_MODEL_FAST` (classification, default `llama-3.1-8b-instant`) and `GROQ_MODEL_ANALYSIS` (complexity/report signals, default `llama-3.3-70b-versatile`). Provider swap isolated to one module (`llm.py`), mirroring `keywords.py`. | User decision. |
| 4 | Plan placement | Standalone `vinden/` plan, **outside the stage sequence** — can ship before/parallel to Stage 10. Not renumbered into `Hatch_Development_Plan.md`. | User decision. |
| 5 | Service shape | New **`vinden-service/`** at repo root: stateless FastAPI sidecar, no DB/Redis, `X-Service-Token` (constant-time compare), never public. Local port **8001** (resume-service holds 8000). Nest owns persistence, retries, idempotency via BullMQ — identical division of labor to Stage 7. | Copy the proven pattern; user asked for "a container like the resume service". |
| 6 | Who calls GitHub | The **sidecar**, via **anonymous access to public URLs only — no PAT, no credentials of any kind**: (a) unauthenticated GETs to public JSON/raw endpoints (`api.github.com` repo metadata/languages, `raw.githubusercontent.com` README) — public URLs, no auth header ever sent; (b) an **anonymous shallow `git clone`** (`--bare --depth 200 --filter=blob:none`) of the public https clone URL to read commit author names/emails/dates — this is the only reliable public source of commit emails and has no API rate cap. Anonymous api.github.com is capped at 60 req/h per egress IP — fine at V1 volume (5 verifications/user/day) since only ~3 small metadata GETs per verification; the clone carries the heavy part. Nest never talks to GitHub. For PDFs, Nest passes a **presigned download URL** (Stage-7 `generatePresignedGetUrl` helper) exactly like résumé parsing. | User decision 2026-07-22: public-URL scraping only, nothing token-based. Clone-over-scrape because GitHub's HTML/atom pages don't expose commit emails, which the ownership check needs. |
| 7 | Who matches ownership | The sidecar returns **raw public evidence** (owner login, contributor names/emails, PDF author metadata, extracted byline). **Nest matches** it against the user's profile in a pure TS helper (`src/lib/verification/ownership.ts`). | PII stays in Nest; matching is deterministic and golden-testable. |
| 8 | Scoring locus | Verification confidence + Work Score computed in **Nest**, pure TS `src/lib/verification/scoring.ts` with exported weight tables — the `src/lib/ats/scoring.ts` / `src/lib/work-feed/scoring.ts` precedent. The LLM never emits the final numbers. | Deterministic, unit-testable, rubric-versioned. |
| 9 | Data model | One row per work: `work_verifications` (PK `post_id`), upserted on re-verify (résumé-table precedent — no history in V1). `report_version = 'v1'` column so future rubric changes stay comparable. | Simplest thing that supports the UI. History → Appendix C #8. |
| 10 | Source selection | `portfolio.githubUrl` wins; else the **first `blockType='file'` portfolio block whose media is a PDF**; else `422 no_verifiable_source` → status `unverifiable`. Multi-source aggregation → Appendix C #7. | One source per report keeps V1 signal assembly simple. |
| 11 | Public visibility | GET follows work visibility (`work-access.helper`). Everyone (who can see the work) sees: status, confidence, workScore, scoreComponents, strongSignals, generatedAt, `stale`. **Owner additionally** sees weakSignals, concerns, failureReason, stepOutputs. Work cards get a compact `verification` embed. **Refined 2026-07-22 (§0-16):** confidence/workScore/scoreComponents/strongSignals are shown publicly **only when `verified=true`**; otherwise public sees just status+verified+generatedAt. | Report is a trust signal; concerns shouldn't be a public shaming surface — and neither should a low score. |
| 12 | Rate & idempotency | New `RATE_LIMITS.verification = { limit: 5, windowMs: 86_400_000 }` (LLM cost control). `409 verification_in_progress` while processing. Re-verify allowed from any terminal status. BullMQ jobId `verify-{postId}` — **hyphens only, no colons** (known gotcha). | |
| 13 | Skill proof | **Verify declared + suggest** (user decision 2026-07-22). Skill tags stay user-authored free text (Stage-9 semantics untouched — verification NEVER writes `work_skills`). The pipeline stores canonicalized `detected_skills` on the report; **evidence-backing is computed at read time** as `declared ∩ detected` (per-tag `evidenceBacked` flag), and **suggestions** (`detected − declared`, owner-only) are one-tap additions via the existing Stage-9 `setWorkSkills` barrel. Read-time intersection means editing tags after verification can't leave stale flags. Canonicalization = lowercase/strip + a curated alias map (`react.js`/`reactjs` → `react`) in `src/lib/verification/skills.ts`. | The doc's §4.3 inversion, scoped to fit Stage-9's free-text-skills convention; taxonomy growth → Appendix C. |
| 14 | Trigger | **Manual only** (user decision 2026-07-22): the owner presses Verify (`POST /works/:id/verification`). No auto-run on `work.published` — auto-trigger on publish is deferred (Appendix C #12) and would just mean routing that existing event to `QUEUES.VERIFICATION`. | Cost control + user consent to LLM analysis of their repo. |
| 15 | Process + timeline signals | Added 2026-07-22, free heuristic-only slices of doc Steps **3 (process)** and **4 (timeline)** — no new fetches, no new LLM calls. The sidecar's existing Step-2 clone already walks `git log`; it additionally returns each sampled commit's **message** alongside date/author (`commit_log[]`). Nest's `scoring.ts` computes, purely: **process** = commit count + message-diversity ratio (unique first-words / total — catches "wip"/"update" spam); **timeline** = date-spread + burst detection (doc's "200 commits in one hour" example) → `timeline_natural: bool` + `red_flags[]`. PDF gets a weak timeline signal only (`created_at` vs `modified_at` gap from metadata already fetched) — no process signal, since revision history isn't available without a paid API. Both fold into the existing `activity` sub-score / `weakSignals` / `concerns` — **no new weight category**. | Free: same clone, same PDF metadata, zero marginal LLM or network cost. Doc's fuller Steps 3/4 (uploaded drafts/supporting artifacts, LLM-judged timeline narrative) stay deferred — Appendix C #3. |
| 16 | Not-verified UX | Added 2026-07-22: a `completed` report isn't automatically "good enough" — a low-confidence report needs a distinct, actionable UX, not a silently-displayed low number. `verified: boolean = status==='completed' && confidence >= VERIFIED_THRESHOLD` computed **read-time** (same pattern as `stale`/`evidenceBacked`, no new column). `VERIFIED_THRESHOLD` (default 60, `src/lib/verification/constants.ts`) formalizes what was Appendix C #9 tuning-only. **Public visibility refines §0-11:** when `verified=false`, the public GET drops `confidence`/`workScore`/`scoreComponents`/`strongSignals` entirely — public sees only `status`+`verified`+`generatedAt`, so an outside viewer can't tell "tried and scored low" from "never verified" (same shaming-avoidance logic §0-11 already applied to concerns). **Owner** always sees full numbers, plus new `improvementSuggestions: string[]` — a pure function (`src/lib/verification/suggestions.ts`) mapping the report's own `weakSignals`/`concerns` **codes** to actionable copy, e.g. `author_name_not_matched` → "Add a public email on your GitHub profile matching your Hatch account — this is the single biggest lever (+0.35 of the ownership score)"; `repository_is_fork` → "Verify the original repo, not a fork"; `commits_clustered` → "A natural commit history over time scores higher than an imported/squashed one." This requires `strongSignals`/`weakSignals`/`concerns` to carry a stable `{ code, message }` shape rather than free-text strings (upgrade to `scoring.ts`'s signal assembly, §WS3) — a code is what `suggestions.ts` pattern-matches on; the `Json?` columns need no migration change. Terminal `failed`/`unverifiable` statuses are unaffected — they already carry their own actionable `failureReason` (e.g. `no_verifiable_source` already tells the owner to add a source). | User: "if not verified, we ask for more proof/tell them work not verified." |

**Boundary rules:** new bounded context `src/modules/verification/` with barrel `index.ts`; other modules reach it only through the barrel (ESLint-enforced). It reads `posts`/`portfolios`/`users`/`media_assets` via Prisma directly (module-internal read pattern, as jobs/works do) but never writes content-owned tables. No new npm dependencies on the Node side (global `fetch`, as ResumeParseWorker). Python side is a new service with its own `requirements.txt` and gitignored `.env`.

---

## §1 Plug-in points

| File / area | Change |
|---|---|
| `vinden-service/` (new, repo root) | FastAPI sidecar: `app/main.py`, `config.py`, `llm.py`, `github_adapter.py`, `pdf_adapter.py`, `schemas.py`; `tests/`; `Dockerfile`; `README.md`; `.env.example`. |
| `prisma/schema.prisma` | New enums `WorkVerificationStatus`, `WorkVerificationSourceType`; new model `WorkVerification` (`work_verifications`). All-additive migration. |
| `src/lib/queue/queues.ts` | Add `VERIFICATION: 'verification'`. |
| `src/lib/queue/queue.module.ts` + dispatcher routing | Register queue; route `work.verification.requested` → `[VERIFICATION]`, `work.verification.completed` → `[NOTIFICATIONS]`. |
| `src/lib/config/config.schema.ts` + `.env.example` | `VINDEN_SERVICE_URL` (default `http://localhost:8001`), `VINDEN_SERVICE_TOKEN`; prod boot guards (refuse dev-default token / localhost URL in `NODE_ENV=production`) — the `RESUME_SERVICE_TOKEN` precedent. |
| `src/lib/verification/` (new lib) | `scoring.ts` (pure: confidence + work score, exported `VERIFICATION_WEIGHTS` / `WORK_SCORE_WEIGHTS`, golden specs), `ownership.ts` (pure evidence matcher), `skills.ts` (pure: `normalizeSkill` + alias map + declared/detected intersection), `suggestions.ts` (pure: signal `code` → actionable copy, §0-16), `constants.ts` (categories, caps, `VERIFIED_THRESHOLD`). |
| `src/modules/verification/` (new module) | `verification.controller.ts` (2 endpoints), `verification.service.ts`, `schemas/verification.schema.ts` (Zod), `index.ts` barrel, `verification.module.ts`. |
| `src/workers/verification.worker.ts` (new) | BullMQ consumer mirroring `resume-parse.worker.ts`: build input → call sidecar → match ownership → score → upsert → emit `work.verification.completed`. |
| `src/common/interceptors/rate-limit.interceptor.ts` | Add `verification` class (5/day). |
| `src/lib/work-card/` | Work-card hydration gains optional `verification: { confidence, workScore } \| null` (left join on `work_verifications` where `status='completed'`). |
| `src/modules/notifications/` | New arm for `work.verification.completed` → owner notification ("Your work '…' was verified — score 84"). |
| `prisma/seed.ts` | One seeded completed verification row on a demo work. |
| `test/integration/verification.test.ts` (new) | Testcontainers + stub sidecar HTTP server (the `jobs.test.ts` stub pattern). |
| `frontend/` | Verify button + status polling on own work detail, badge on work cards, report screen (WS6). |

---

## §2 Workstream dependency graph

```
WS0 (pre-flight: env, keys, ports)
  ├─► WS1 (vinden-service sidecar)  ──┐
  └─► WS2 (Prisma migration)          ├─► WS4 (worker + events + notifications) ─► WS5 (surfacing: API reads, work-card, seed)
        └─► WS3 (Nest module + libs) ─┘                                             └─► WS6 (frontend)
WS7 (tests + container build + exit gate) — continuous, gates merge

WS8 (job-listing verified-work gate) — DEFERRED, post-V1, not part of the WS0-WS7 exit gate; consumes work_verifications once V1 has live data
```

---

## WS0 — Pre-flight

1. Generate per-env `VINDEN_SERVICE_TOKEN` / sidecar `SERVICE_TOKEN` (`openssl rand -hex 32`). Never commit; root `.env` + `vinden-service/.env` (gitignored — verify `.gitignore` covers `vinden-service/.env` like `resume-service/.env`).
2. `GROQ_API_KEY`: reuse the rotated Stage-7 key or issue a second key scoped to this service (preferred — independent revocation).
3. **No GitHub credentials of any kind** (user directive): the sidecar container must have `git` installed (Dockerfile `apk add git`) for anonymous shallow clones; confirm outbound https/git access from the container.
4. Confirm port 8001 free locally; `.env.example` entries added for both sides.
5. Confirm `media_assets` can carry PDFs referenced by portfolio `file` blocks (Stage-3 media kinds) — if portfolio file uploads only allow certain kinds, note the allowed `content_type` check the worker must apply (`application/pdf` only in V1).

## WS1 — `vinden-service/` sidecar

Mirror `resume-service` file-for-file in structure and conventions (token check via `hmac.compare_digest`, flat-JSON error bodies, `GET /health` with no secrets).

**Endpoints:**

### `POST /v1/verify/github` — body `{ repo_url }`
1. Parse/validate URL → `owner/repo` (reject non-github.com, 422 `invalid_repo_url`).
2. Fetch **anonymously — public URLs only, no auth header, no credentials** (`httpx`, timeout 30s):
   - `GET api.github.com/repos/{owner}/{repo}` (unauthenticated) → exists, `private` (404/403 → 422 `repo_not_accessible`), `fork`, `archived`, `created_at`, `pushed_at`, `stargazers_count`, `homepage`, `license`, `open_issues_count`, `default_branch`; plus `GET .../languages`
   - `GET api.github.com/users/{owner}` (unauthenticated) → the owner account's **public display name** + **public profile email** (often null) — matching evidence only, never an auth mechanism
   - README via `raw.githubusercontent.com/{owner}/{repo}/{default_branch}/README.md` (public raw URL; truncate `MAX_TEXT_CHARS`)
   - **Anonymous shallow clone** `git clone --bare --depth 200 --filter=blob:none https://github.com/{owner}/{repo}.git` into a temp dir (size/time capped, cleaned up in `finally`) → `git log` yields per-commit **author name, author email, date, and message (first line, truncated)** and the file tree listing for manifest detection (`package.json`, `requirements.txt`, `go.mod`, `Cargo.toml`, `pom.xml`, `Dockerfile`, …). No GitHub API involved, no rate cap. The per-commit messages are the only addition over the original clone read — same command, same cost — and are what let Nest score doc Steps 3/4 (process/timeline, §0-15) purely, with no extra sidecar logic.
3. LLM calls (Groq, JSON mode, temp 0, pydantic ladder):
   - **Classification** (`GROQ_MODEL_FAST`): digest (name, description, README head, languages, manifests) → one of the doc's ~12 categories + confidence.
   - **Complexity** (`GROQ_MODEL_ANALYSIS`): digest + commit stats + file-tree summary against the §5 Step-9 rubric → `basic | intermediate | advanced` + reasons[].
4. Response (pydantic `GithubVerifyResponse`):
```json
{
  "source": { "exists": true, "is_fork": false, "archived": false, "created_at": "...", "pushed_at": "...",
              "stars": 12, "homepage": "https://...", "license": "mit", "default_branch": "main",
              "owner": { "display_name": "Harsh", "public_email": null },
              "readme_present": true, "manifests": ["package.json"],
              "languages": {"TypeScript": 91234}, "commit_count_sampled": 100,
              "commit_authors": [{"name": "Harsh", "email": "h@x.com", "commits": 87}],
              "commit_log": [{"date": "2026-01-05T10:22:00Z", "message": "fix: auth bug"}, "..."] },
  "classification": { "category": "Software Project", "confidence": 0.93 },
  "complexity": { "level": "intermediate", "reasons": ["multi-service", "CI configured"] },
  "detected_technologies": ["React", "NestJS", "PostgreSQL"],
  "models": { "fast": "llama-3.1-8b-instant", "analysis": "llama-3.3-70b-versatile" }
}
```

### `POST /v1/verify/pdf` — body `{ file_url, content_type }`
1. Download via presigned URL (stream, `MAX_FILE_MB` cap — reuse resume-service `_download` shape). Only `application/pdf` (422 `unsupported_format`).
2. `pypdf`: metadata (`author`, `title`, `creation_date`, `mod_date`, `producer`), page count, text extraction (422 `no_extractable_text` for scanned/encrypted docs — V1 has no OCR).
3. LLM calls:
   - **Classification** (fast): first `MAX_TEXT_CHARS` of text → category (research papers → "Research Report").
   - **Analysis** (analysis model, single call, structured): extracted **byline authors[]**, structure signals (`has_abstract`, `has_references`, `has_methodology`, `has_conclusion`), complexity level + reasons, detected topics/skills.
4. Response `PdfVerifyResponse`: `{ meta: {author, title, created, modified, page_count}, text_signals: {char_count, has_abstract, has_references, has_methodology, has_conclusion}, extracted_authors: ["A. Name", ...], classification, complexity, detected_topics, models }`.

**Errors:** 401 bad token; 422 with `{reason}`; 502 `llm_invalid_output`; 429 passthrough when GitHub rate-limits (Nest retries handle it).
**Tests (pytest):** Groq mocked; GitHub HTTP endpoints mocked via `respx`; clone step tested against tiny local fixture repos created with `git init` in tmp dirs (no network); fixtures for fork/archived/empty repo, oversized-clone fallback, authorless PDF, scanned PDF, clustered-commit burst (Step 4 red flag), low-message-diversity repo (Step 3 weak signal). No live calls anywhere.
**Dockerfile:** copy of resume-service's (same base, uvicorn, port 8001 via env) **plus `git`** (`apk add --no-cache git`) for anonymous shallow clones.

## WS2 — Prisma migration (all-additive)

```prisma
enum WorkVerificationStatus { processing  completed  failed  unverifiable  @@map("work_verification_status") }
enum WorkVerificationSourceType { github  pdf  @@map("work_verification_source_type") }

// One report per work; upserted on re-verify. Stage-7 candidate_resumes precedent.
model WorkVerification {
  postId          String                      @id @map("post_id") @db.Uuid
  status          WorkVerificationStatus
  sourceType      WorkVerificationSourceType? @map("source_type")
  sourceRef       String?                     @map("source_ref") // repo URL or media id snapshot at verify time
  confidence      Int?                        // 0..100
  workScore       Int?                        @map("work_score") // 0..100
  scoreComponents Json?                       @map("score_components")
  strongSignals   Json?                       @map("strong_signals")
  weakSignals     Json?                       @map("weak_signals")
  concerns        Json?
  detectedSkills  String[]                    @map("detected_skills") // canonicalized detections; read-time ∩ work_skills = evidence-backed
  stepOutputs     Json?                       @map("step_outputs") // raw sidecar payload + ownership result (owner-only in API)
  reportVersion   String                      @default("v1") @map("report_version")
  failureReason   String?                     @map("failure_reason")
  requestedAt     DateTime                    @default(now()) @map("requested_at") @db.Timestamptz()
  completedAt     DateTime?                   @map("completed_at") @db.Timestamptz()

  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)

  @@index([status])
  @@map("work_verifications")
}
```

Authored via `prisma migrate diff` + hand review (FTS-drop gotcha applies — see memory conventions). `migrate deploy` proven on testcontainers + local dev DB.

## WS3 — Nest module + pure libs

**`src/lib/verification/ownership.ts`** (pure): inputs = Hatch user `{ name, email }` + sidecar evidence. Pure name/email comparison — no account identifiers, no login concepts. Rules (deterministic, case/diacritic-normalized):
- GitHub: Hatch email exact-matches a commit author email → +0.35; Hatch name fuzzy-matches (token-set ratio ≥ 0.8) commit author names or the repo owner's public display name → +0.15; the matched author accounts for ≥50% of sampled commits → +0.10; owner public profile email matches Hatch email → counts toward the +0.35 arm. **Cap 0.6.**
- PDF: metadata `author` fuzzy-matches profile name → +0.3; LLM byline contains profile name → +0.3. **Cap 0.6.**
- Returns `{ score: 0..0.6, matched: string[], unmatched: string[] }` — matched/unmatched feed strong/weak signals.

**`src/lib/verification/scoring.ts`** (pure, golden-spec'd like ATS):
```ts
export const VERIFICATION_WEIGHTS = { source: 0.35, ownership: 0.40, activity: 0.25 } as const;
export const WORK_SCORE_WEIGHTS  = { complexity: 0.55, completeness: 0.45 } as const; // renormalized from doc's 20/15
```
- `source` sub-score: exists (base 0.6) + not-fork (+0.2) + not-archived (+0.1) + license/readme (+0.1); PDF: extractable (0.6) + metadata dates (+0.2) + structure signals (+0.2).
- `activity`: GitHub — computed purely from `source.commit_log[]` (date + message per sampled commit, §0-15): **process** (Step 3 lite) = commit count + message-diversity ratio (unique first-words ÷ total — flags "wip"/"update" spam); **timeline** (Step 4 lite) = date-spread + burst detection (>80% of sampled commits inside one hour → `red_flags: ['commits_clustered']` + concern, doc's "200 commits in one hour" example) → `timeline_natural: bool`. PDF — `created_at` vs `modified_at` gap (weak timeline signal only, no process signal available) + page count + methodology/references presence.
- `confidence = round(100 * Σ w·sub)`; hard cap follows from ownership ≤ 0.6 (≈76 max — the report always carries an `"ownership estimated from public name/email signals"` weak signal so the cap is self-explaining).
- Work Score: complexity map `basic=45 / intermediate=70 / advanced=90`; completeness — GitHub: readme +25, pushed within 180d +25, homepage or releases +25, not fork/archived +25; PDF: abstract +25, references +25, methodology +25, ≥6 pages +25.
- Signal assembly: pure function → `{ strongSignals[], weakSignals[], concerns[] }`, each entry `{ code, message }` (stable `code`, e.g. `email_matched`, `is_fork`, `commits_clustered`, `low_message_diversity`, `author_name_not_matched` — **not** free text, so `suggestions.ts` §0-16 can pattern-match deterministically instead of parsing prose).

**`src/modules/verification/`:**
- `POST /works/:id/verification` — auth'd, owner-only (`403 not_work_owner`), work must be `post_type='work'` & not deleted (404), `@RateLimit('verification')`. Source selection per §0-10; none → upsert `status='unverifiable'` + `422 no_verifiable_source`. Processing → `409 verification_in_progress`. Else upsert `status='processing'`, snapshot `sourceType/sourceRef`, emit `work.verification.requested`, return row.
- `GET /works/:id/verification` — visibility via `work-access.helper`; owner gets full row, others get the public subset (§0-11, §0-16) + `stale: currentSource !== sourceRef`. Response carries `verified: boolean` (§0-16) always; **owner-only** additionally gets `improvementSuggestions: string[]` (derived from `weakSignals`/`concerns` via `src/lib/verification/suggestions.ts`, empty when `verified=true`). Response also carries `skills: [{ skill, evidenceBacked }]` (declared tags ∩ `detectedSkills`, computed read-time via `src/lib/verification/skills.ts`) and, **owner-only**, `suggestedSkills: detected − declared` — the frontend adds accepted suggestions through the existing Stage-9 `setWorkSkills` flow (no new write endpoint).
- Zod schemas for both responses; barrel exports `getVerificationEmbed(postIds)` for work-card hydration.

## WS4 — Worker + events + notifications

- `QUEUES.VERIFICATION`; dispatcher routes `work.verification.requested → [VERIFICATION]`, `work.verification.completed → [NOTIFICATIONS]`, `work.verification.failed → []`.
- **`VerificationWorker`** (mirrors ResumeParseWorker): re-check post alive & still owner-requested; PDF → presign 300s download URL; `fetch(VINDEN_SERVICE_URL + '/v1/verify/{github|pdf}', { headers: X-Service-Token, signal: AbortSignal.timeout(60_000) })`; on 2xx → ownership match → scoring → upsert `completed` + emit completed event; on 422 → terminal `unverifiable`/`failed` with mapped `failure_reason` (no retry); on 429/5xx/network → throw (BullMQ attempts 3, exp backoff) → final failure upserts `failed` + `sidecar_unavailable`/`llm_invalid_output`. JobId `verify-{postId}` (no colons).
- Notifications arm: completed → owner push/in-app under existing engagement/activities category (reuse Stage-9 bucketing conventions).

## WS5 — Surfacing + seed

- Work-card hydration (`src/lib/work-card/`): left-join completed verifications → `verification: { confidence, workScore } | null` on feed/profile/community work cards, populated **only when `verified=true`** (§0-16) — a completed-but-unverified report renders identically to no report at all on public surfaces, so a weak attempt is never visible outside the owner's own report screen.
- Seed: one demo work with a completed verification (fixed component JSON, no sidecar call).
- Swagger annotations; API guide page `api_guide/vinden.md` (follow the stage guides' format).

## WS6 — Frontend (Expo)

1. **Own work detail:** "Verify this work" button (visible when no report or terminal status) → POST, then poll GET (5s, stop on terminal). Processing spinner state.
2. **Badge:** confidence + work-score chip on work cards (feed/profile/community) only when `verification` present, i.e. only when `verified=true` (`VERIFIED_THRESHOLD`, default 60 — product may retune, Appendix C #9).
3. **Report screen:** score breakdown, strong/weak signals, concerns (owner only), stale banner ("Source link changed since verification — re-verify"). **When `verified=false`:** owner sees a "Not verified yet" banner in place of the badge, with `improvementSuggestions` as a checklist and a "Re-verify" CTA once they've acted on one; non-owner viewers of the same report just see it as unverified (no numbers, no suggestions — those are owner-only per §0-16).
4. **Skill evidence:** declared skill tags render an evidence check when `evidenceBacked`; owner sees "Detected in your work: Docker, PostgreSQL — add?" suggestion chips that append via the existing skill-edit flow.
4. Follow `frontend/CLAUDE.md` conventions; media-URL rules from the CDN/storage-key memory apply to any report imagery (none in V1).

## WS7 — Tests, container, exit gate

- **Sidecar:** pytest suite green offline (mocked Groq/GitHub); `docker build vinden-service/` succeeds.
- **Nest unit:** scoring + ownership golden fixtures (incl. cap proofs: max confidence with perfect heuristics = expected constant); service authz/409/422 paths; worker error ladder with mocked fetch.
- **Integration** `test/integration/verification.test.ts`: stub sidecar HTTP server (jobs.test.ts pattern) — happy GitHub path end-to-end (POST → worker → completed row → GET public vs owner shape), PDF path with seeded media, 422 repo_not_accessible → `unverifiable`, sidecar 500×3 → `failed`, rate-limit 429 on 6th trigger, migration + seed on testcontainers.
- **Exit gate:** lint 0 / typecheck 0 / all unit + integration green / `migrate deploy` clean / both docker builds succeed / manual smoke: real repo verified locally with live Groq once (then key usage reviewed).

## WS8 — Job-listing verified-work gate (deferred, post-V1)

> **Not part of the V1 exit gate.** User decision 2026-07-22: "only show jobs to candidates who have verified experience and proof of work." Scoped in full here so it's ready to pick up once V1 has shipped and real `work_verifications` rows exist to gate on — building it earlier has nothing to check against.

**Existing jobs module (Stage 8, already shipped — confirmed by code read, not assumed):** `GET /jobs` (`jobs.controller.ts`) → `DiscoveryService.list()`, a personalized candidate browse feed (résumé keywords + `JobPreference`, no gating today). Separately, `POST /jobs/:id/apply` writes a `JobApplication` scored **after the fact** by the pure `src/lib/ats/scoring.ts` (`matchScore`, `skillMatchScore`, etc. per `ATS_WEIGHTS`) — informational/ranking only, nothing currently blocks browsing or applying.

**Gate definition:** a candidate is "verified" for this purpose iff they own **≥1 `work_verifications` row with `status='completed' AND confidence >= VERIFIED_THRESHOLD`** — reusing the exact `verified` boolean and threshold from §0-16, so "verified" means the same thing everywhere in the product, not a second definition invented for jobs.

**Where to enforce:** scoped to the literal ask — the **listing** endpoint only (`GET /jobs`). Mirror the existing `OnboardingGuard` pattern (`src/common/guards/onboarding.guard.ts`) exactly: a new `VerifiedWorkGuard` + `@SkipVerifiedWorkGate()` escape decorator, same shape as `@SkipOnboarding()`. On fail: `403 { reason: 'verified_work_required' }` — never a silent empty list — so the frontend renders a dedicated "Verify a work to unlock Jobs" screen, exactly how an onboarding-incomplete 403 drives today's onboarding flow.

**Open questions to resolve when this is picked up (deliberately not pre-decided):**
- Does the gate also cover `GET /jobs/:id` (a shared direct link to one job) and `POST /jobs/:id/apply`, or only the browse feed? A candidate reaching a job via a shared link before verifying anything is the edge case to design for.
- Is "verified experience" any completed verified work, or should it require overlap between the job's `JobSkillRequired` and the candidate's `evidenceBacked` skills (§0-13) — a per-job relevance gate rather than a blanket account-level unlock? The user's phrasing reads as account-level; skill-relevance is a natural, stronger v2, not assumed here.
- Does `CandidateResume` (Stage-7 parsed résumé keywords) ever count toward "verified"? **Recommend no** — résumé parsing is LLM keyword extraction with no ownership check, unlike Vinden's GitHub/PDF ownership matching; conflating the two would quietly weaken what "verified" means.

**Perf note:** "does this user have ≥1 verified work" on every jobs-feed load is a join `users → posts → work_verifications`. A per-request `EXISTS` query is fine at V1 scale; if it gets hot, the cheap upgrade is a denormalized `users.hasVerifiedWork` boolean flipped by `VerificationWorker` on completion (O(1) check, small eventual-consistency window) — not needed to start.

**No change needed elsewhere:** the ATS scorer (`scoreApplication`/`matchScore`) keeps operating exactly as today post-apply; the gate sits upstream of it and doesn't touch ranking logic.

---

## Appendix A — New/changed files (summary)

`vinden-service/{app/{main,config,llm,github_adapter,pdf_adapter,schemas}.py, tests/*, Dockerfile, README.md, .env.example}` · `prisma/schema.prisma` + migration · `src/lib/queue/{queues,queue.module}.ts` + dispatcher routing · `src/lib/config/config.schema.ts` · `.env.example` · `src/lib/verification/{scoring,ownership,skills,suggestions,constants}.ts` (+ specs) · `src/modules/verification/*` · `src/workers/verification.worker.ts` (+ spec) · `src/common/interceptors/rate-limit.interceptor.ts` · `src/lib/work-card/*` · notifications arm · `prisma/seed.ts` · `test/integration/verification.test.ts` · `api_guide/vinden.md` · frontend screens.

## Appendix B — Edge-case map

| Case | Behavior |
|---|---|
| Repo 404 / private / non-github URL | Sidecar 422 → terminal `unverifiable`, reason `repo_not_accessible` / `invalid_repo_url` |
| Repo is fork / archived | Verifies, but concern + source/completeness penalty — never auto-fail |
| Empty repo (0 commits) | Source exists but activity 0, ownership unprovable → low confidence + weak signals |
| GitHub rate limit (429/403-ratelimit on anonymous api.github.com) | Sidecar returns 429 → BullMQ backoff retries; only ~3 metadata GETs per verification (commit data comes from the clone), so the 60/h anonymous cap holds at V1 volume |
| Repo too large to clone within caps | `--depth 200 --filter=blob:none` + clone timeout/size cap; on breach fall back to metadata-only verification with weak signal "commit history unavailable" |
| Monorepo / huge README | `MAX_TEXT_CHARS` truncation caps prompt size & cost |
| PDF scanned/encrypted (no text) | 422 `no_extractable_text` → `unverifiable` (no OCR in V1) |
| PDF metadata author missing | Ownership relies on LLM byline extraction only; weight unchanged, cap unchanged |
| Nickname vs legal name | Fuzzy token-set match ≥0.8; miss → weak signal "author name not matched", not a concern |
| Work has both GitHub + PDF | GitHub wins (§0-10); multi-source → C#7 |
| `githubUrl` edited after verification | Report kept; GET returns `stale: true`; UI prompts re-verify |
| Re-verify while processing / spam | 409; 5/day rate class |
| Work deleted mid-pipeline | Worker re-checks `deleted_at`, no-ops |
| LLM invalid JSON after ladder | Sidecar 502 → retries → terminal `failed: llm_invalid_output` |
| Sidecar down | Retries → terminal `failed: sidecar_unavailable`; user can re-trigger |
| Non-owner POST / hidden work GET | 403 / work-visibility 404 via `work-access.helper` |
| Same repo verified by two users | Both succeed in V1 (no duplicate detection) — C#5 |
| Commits imported/squashed into a short burst (e.g. migrated repo) | `timeline.red_flags` includes `commits_clustered`; concern surfaced + activity sub-score penalized — never auto-failed |
| Low commit-message diversity (all "update"/"wip") | Weak signal "low commit message diversity"; doesn't block verification, just softens `activity` |
| Report completes below `VERIFIED_THRESHOLD` | Status stays `completed` (pipeline succeeded) but `verified=false` (§0-16): public sees no numbers/badge (identical to no report); owner sees full report + "Not verified yet" banner + `improvementSuggestions[]` + re-verify CTA |
| Owner acts on a suggestion (e.g. adds public GitHub email) then re-verifies | Same `POST` endpoint, same upsert-on-re-verify (§0-9/§0-12) — no special-cased flow, just a normal re-verification that may now cross the threshold |

## Appendix C — Open product items / deferred

1. **Stronger ownership without account linking** — OAuth/PAT are **explicitly ruled out by product** (2026-07-22). If heuristic spoofing becomes a real problem, the only compatible upgrade is a **challenge file** (user commits a Hatch-generated code to the repo; worker checks the public raw URL) — still no login, lifts the 0.6 cap.
2. Figma / Loom / website / Notion adapters (doc Phase 2).
3. **Full** versions of verification steps 3 & 4 — uploaded drafts/supporting-artifact comparison (Step 3) and LLM-judged timeline narrative (Step 4). V1 ships free heuristic-only slices of both instead (§0-15, WS1/scoring.ts). Steps 6, 7, 8 — external/domain-specific/contribution — remain fully deferred.
4. Step 11 AI Project Discussion (chat) & Step 10 embedding-based duplicate/fraud detection (needs pgvector).
5. Duplicate-repo submissions across users (depends on #4 or a simple unique-source lookup — cheap interim: flag exact `sourceRef` collisions).
6. Work-feed ranking / vouch-weighting (Stage-11 reputation seam) inputs from verification data — still open. **Job-listing gating** is now fully scoped as **WS8** (deferred, post-V1) per user decision 2026-07-22.
7. Multi-source aggregation (GitHub + PDF + deployed URL combined report).
8. Report history + rubric-version migrations (currently single upserted row, `report_version` column ready).
9. Product tuning: the exact `VERIFIED_THRESHOLD` value (V1 default 60, mechanism now decided §0-16 — only the number is open, given the ≈76 heuristic ceiling leaves little headroom), rate-limit size, whether failed status is publicly visible (currently public subset shows `failed` status but not `failureReason`).
10. OCR for scanned PDFs (Tesseract in sidecar) — research-paper scans are common.
11. Cost telemetry: per-verification Groq token spend (doc target <$0.30 — V1 should be ≪ that with Groq).
12. **Auto-verification on publish** — route the existing `work.published` event to `QUEUES.VERIFICATION` (V1 is manual-only by product decision; the seam is one dispatcher line).
13. Skill canonicalization growth: alias map → curated taxonomy (doc §4.3 O*NET idea); evidence-backed skills feeding vouch weighting / profile `skill_confidence_map`.
14. **Knowledge Graph** (doc §4.1) — connect users, projects, skills, technologies, jobs, communities into a relationship graph (Neo4j/AuraDB or Postgres recursive CTEs per doc's MVP alternative) to power multi-hop matching queries. Out of scope for V1 by product decision (line 9); natural Phase-2 follow-on once real `work_verifications` rows (ownership, `detected_skills[]`, complexity) exist to populate graph edges — building it earlier has no verified data to feed it.
