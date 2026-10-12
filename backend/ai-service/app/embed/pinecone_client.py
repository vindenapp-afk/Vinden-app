"""Pinecone Inference embeddings.

Standalone `POST https://api.pinecone.io/embed` --- the Inference API is used
WITHOUT a Pinecone index. Vectors come back here and are stored in Postgres
(pgvector), because job matching has to rank inside a query that already
filters on viewer-specific predicates (job_hides, preference AND-filters) that
no external vector store can see.

`input_type` is required and asymmetric: documents are embedded as "passage",
search vectors as "query". Mixing them silently degrades similarity, so the
caller must say which side it is on.
"""
from __future__ import annotations

import httpx

from ..config import settings

EMBED_URL = "https://api.pinecone.io/embed"
# Pinned: the response shape and `input_type` requirement are version-gated.
API_VERSION = "2025-10"

# Pinecone's own cap for llama-text-embed-v2. Longer inputs are truncated at
# the END server-side rather than rejected.
MAX_BATCH = 96


class EmbeddingUnavailable(RuntimeError):
    """Transient upstream failure --- the caller should retry, not poison state."""


class EmbeddingNotConfigured(RuntimeError):
    """No API key. Deployments without one degrade to lexical-only matching."""


def is_configured() -> bool:
    # Bedrock authenticates with the task's IAM role: nothing to be missing.
    if settings.embed_provider == "bedrock":
        return True
    return bool(settings.pinecone_api_key)


def active_model() -> str:
    """Model id that produced (or will produce) vectors; stored beside each row."""
    if settings.embed_provider == "bedrock":
        return settings.bedrock_embed_model
    return settings.pinecone_embed_model


async def embed_texts(texts: list[str], *, input_type: str) -> list[list[float]]:
    """Embed a batch of texts. Returns one dense vector per input, in order."""
    if input_type not in ("passage", "query"):
        raise ValueError("input_type must be 'passage' or 'query'")
    if not texts:
        return []
    if not is_configured():
        raise EmbeddingNotConfigured("pinecone_api_key is not set")
    if len(texts) > MAX_BATCH:
        raise ValueError(f"batch of {len(texts)} exceeds MAX_BATCH={MAX_BATCH}")

    if settings.embed_provider == "bedrock":
        from .bedrock_client import embed_texts as bedrock_embed

        return await bedrock_embed(texts, input_type=input_type)

    payload = {
        "model": settings.pinecone_embed_model,
        "parameters": {
            "input_type": input_type,
            "truncate": "END",
            "dimension": settings.embed_dimension,
        },
        # Empty strings are rejected upstream; a single space keeps positions
        # aligned with the caller's list so results can be zipped back.
        "inputs": [{"text": t.strip() or " "} for t in texts],
    }
    headers = {
        "Api-Key": settings.pinecone_api_key,
        "Content-Type": "application/json",
        "X-Pinecone-Api-Version": API_VERSION,
    }

    try:
        async with httpx.AsyncClient(timeout=settings.http_timeout_s) as client:
            res = await client.post(EMBED_URL, json=payload, headers=headers)
    except httpx.HTTPError as exc:
        raise EmbeddingUnavailable(f"pinecone unreachable: {exc}") from exc

    if res.status_code >= 400:
        raise EmbeddingUnavailable(f"pinecone returned {res.status_code}: {res.text[:200]}")

    try:
        data = res.json()["data"]
        vectors = [item["values"] for item in data]
    except (KeyError, TypeError, ValueError) as exc:
        raise EmbeddingUnavailable(f"pinecone returned unparseable JSON: {exc}") from exc

    if len(vectors) != len(texts):
        raise EmbeddingUnavailable(f"expected {len(texts)} vectors, got {len(vectors)}")
    for v in vectors:
        if len(v) != settings.embed_dimension:
            raise EmbeddingUnavailable(
                f"expected {settings.embed_dimension}-dim vectors, got {len(v)}"
            )
    return vectors
