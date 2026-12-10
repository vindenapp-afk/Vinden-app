# services/ai: AI sidecar (FastAPI)

A private Python service the API calls over HTTP (`X-Service-Token`). It holds every model provider key; the API never talks to an LLM directly.

## Run

Part of the stack (`node scripts/stack/stack.mjs up`, service `ai-service`, port 8000). Provider keys go in the git-ignored `.env` (see `.env.example`); `--fake-llm` on the stack runs a deterministic offline model instead.

Tests (from the repo root): `bash scripts/ci/local.sh ai`.

## Where things live

| Path | What it does |
|---|---|
| `app/main.py` | all HTTP routes |
| `app/verification/` | work verification: GitHub, Google Docs, Medium, Dribbble adapters, prompts, schemas |
| `app/interview/` | AI interview: questions, answer evaluation, speech adapters with fallback |
| `app/resume/` | résumé text extraction and keyword parsing |
| `app/embed/` | embeddings for job matching |
| `app/llm_provider.py`, `fake_llm.py` | provider clients (Groq, Bedrock) and the offline fake |
| `app/provider_errors.py`, `usage.py`, `model_check.py` | error taxonomy, token usage logs, model availability check |
| `tests/` | pytest suites |
