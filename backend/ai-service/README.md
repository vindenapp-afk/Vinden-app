# Hatch AI Service

Unified FastAPI sidecar for Hatch's AI features. Runs as a single container; each feature is a sub-module under `app/`.

## Features

- **Resume parsing** (`/v1/resume/parse`) -- extracts keywords from uploaded resumes via Groq
- **Vinden verification** (`/v1/verify/github`, `/v1/verify/pdf`) -- proof-of-work verification for work posts

## Development

```bash
pip install -r requirements.txt
cp .env.example .env   # fill in GROQ_API_KEY
uvicorn app.main:app --reload --port 8000
pytest tests/
```

## Adding a new AI feature

1. Create `app/<feature>/` with `__init__.py`, schemas, and business logic
2. Import and wire routes in `app/main.py`
3. Add feature-specific config to `app/config.py`
4. Add tests under `tests/<feature>/`
