# CLAUDE.md

Working rules the owner has set for this repository. They apply to every session and override defaults. Backend specifics live in `services/api/AGENTS.md`.

Code layout: `apps/` (web, mobile), `services/` (api, ai, sandbox-runner), `packages/api-client`. Each has a README; [docs/architecture/CODE-MAP.md](docs/architecture/CODE-MAP.md) maps every feature to its code.

## Communication

- Chat replies in Hinglish, in simple words. Prefer short bullets and tables. No em-dashes.
- Everything written into the repo (code, comments, docs, commit messages) is in English.
- Report outcomes faithfully: say what was verified, what was not tested, and what failed, with the output.

## Scope and approval

- Work only on what the owner explicitly approved (a stage or a slice). Anything else needs a separate approval first.
- Never change verification scoring, thresholds, prompts, parsers, retry policy or schemas unless that change is the approved work.
- Spec or architecture documents do not authorize code or infrastructure changes on their own.
- When the approved work is done: give a short report and stop for review. Do not start the next stage.
- An ambiguous reply ("ok") is not an approval. Confirm before starting new work.

## Local-first

- No production, AWS or other cloud work. The target is the app running locally on the Docker stack.
- Do not migrate to another platform (for example Cloudflare) unless the owner approves it.

## Git

- Stay on the current working branch. Never commit directly to `main`; branch first if needed.
- Do not push, open pull requests or merge unless the owner asks.
- Small, reviewable commits. Conventional commit format: `type(scope): message`.
- Commits go out under the owner's name and email only. No `Co-Authored-By` or any other Claude attribution line in commits or pull requests.
- Never commit secrets, `.env` files or local data.

## Files and storage

- Store everything on the D: drive. Scratch files, reports, logs and evaluation data go in `.local/` (git-ignored). Never use C: temp folders.

## Secrets

- Never ask the owner to paste a key or secret into chat.
- Never print, log, commit or include a secret in a report. Redact values when showing config.
- `.env` files belong to the owner: tell them which variable to set, they set the value.
- If a secret is pasted into chat, do not write it anywhere and advise revoking it.

## Testing

- Do not write new automated tests for now (owner's instruction, 8 Dec 2026), until the owner lifts this.
- Do not run the full backend CI (or `bash scripts/ci/local.sh all`) after every change. Use quick targeted checks on what changed: typecheck, lint and prettier on the touched files, the affected existing tests, and a live check on the local stack. Run the full CI only when the owner asks, or once before a push.
- Run prettier on the files you changed only, never on whole folders (it reformats unrelated files).
- Existing tests must stay green. Keeping an existing test working after a change is allowed.

## AI provider (Groq)

- Rate limits are per organization. Never rotate or load-balance across several accounts or keys to raise limits.
- Record 429s separately from model failures. After a daily limit, check the reset with one minimal call and do not retry in a loop.
- Keep the local GPT-OSS overrides in `services/ai/.env`: `GROQ_MODEL=openai/gpt-oss-20b`, `GROQ_MODEL_FAST=openai/gpt-oss-20b`, `GROQ_MODEL_ANALYSIS=openai/gpt-oss-120b`.

## Local stack

- Start: `S3_PUBLIC_HOST=<current LAN IP> node scripts/stack/stack.mjs up [--no-build] [--fake-llm]`, then `node scripts/stack/stack.mjs smoke`.
- App http://localhost:8080, mail http://localhost:8025, admin login `admin@hatch.local` / `devpass123`.
- Always restart through `stack.mjs`. A plain `docker compose up` drops the admin password hash and admin login fails.
- The stack runs `NODE_ENV=staging` on http://localhost. Auth routes allow 5 calls per 15 minutes.
- GitHub App values for the stack go in the git-ignored `services/api/.env.github` (see `services/api/.env.example`).

## Product decisions already made

- Work evidence comes from GitHub (GitHub App, repositories the user chooses) or links. Uploaded PDF/PPTX files are no longer a verification source, and their code paths are removed.
- A submitted GitHub project is verified once, at its locked commit, with the author's token (private repos work). A finished result is final; only a failed run may retry.
- A GitHub project is submitted once: the server locks the commit SHA at publish and it never changes. A newer commit needs a new work.
- Free project submissions per user: `FREE_PROJECT_LIMIT` (default 3). Deleted works still count. Payments are deferred.
- GitHub tokens are encrypted, never returned, exported or logged.


# Response style

| Rule | Meaning |
|---|---|
| No over-explain | Get to the point. Skip extra background. |
| Simple words | Use easy words. Avoid heavy jargon. |
| Hinglish in chat | Chat replies use a Hindi + English mix. |
| English in the repo | Every file in the repo stays in English. |
| No long paragraphs | Break the answer into short pieces. |
| Points and tables | Use bullets or tables. |
| Proper spacing | Leave space between lines. Do not pack text together. |
| Crisp | Say only what is needed. |
| No em-dashes | Do not use an em-dash. Use a comma or a period. |

Apply this to every response: code, explanation, and discussion.
