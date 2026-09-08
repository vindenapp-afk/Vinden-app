# AI service (`backend/ai-service/`)

A **FastAPI sidecar**, deployed as a single container alongside the NestJS API.
Each AI feature is a sub-module under `app/`. The NestJS API calls it over HTTP
with a shared bearer token (`AI_SERVICE_TOKEN` on the Nest side must equal the
sidecar's `SERVICE_TOKEN`).

## Features

| Endpoint | Purpose |
|----------|---------|
| `POST /v1/resume/parse` | Extract keywords/structure from an uploaded résumé (via Groq). Feeds job-matching + profile enrichment. |
| `POST /v1/verify/github`, `POST /v1/verify/pdf` | **Vinden** — proof-of-work verification for Work-section posts. Scores authenticity of a claimed project. See [`../product/vinden-verification.md`](../product/vinden-verification.md) and `backend/ai-service/vinden-verification-scoring-system.md`. |
| embeddings (`app/embed/`) | Produce vectors for job ↔ seeker matching. The embedding provider API key lives **only** in the sidecar; Nest records only which `EMBED_MODEL` produced each stored vector. |

## Why a separate service

- Python ML ecosystem (parsers, model SDKs) without pulling it into the Node runtime.
- Independent scaling and deploy cadence from the API.
- Blast-radius isolation: an AI dependency issue can't take down core API traffic.

## Local dev

```bash
cd backend/ai-service
pip install -r requirements.txt
cp .env.example .env        # GROQ_API_KEY, embedding key
uvicorn app.main:app --reload --port 8000
pytest tests/
```

Design notes and research: `backend/ai-service/README.md`, `Research.md`,
`vinden-verification-scoring-system.md` (kept next to the service).
