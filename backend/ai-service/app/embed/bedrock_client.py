"""Amazon Bedrock embeddings (Titan Text Embeddings V2).

Selected with EMBED_PROVIDER=bedrock. Auth is the task's IAM role. Titan V2
returns 1024-dim vectors when asked, matching the vector(1024) column, but its
vector space is NOT comparable with Pinecone's: flipping provider requires
re-embedding every stored vector (the `model` column on job_embeddings /
seeker rows records which model produced each one).

Titan has no passage/query asymmetry, so `input_type` is accepted and ignored.
"""
from __future__ import annotations

import asyncio
import json

from ..config import settings
from .pinecone_client import EmbeddingUnavailable

# Titan V2 accepts up to 8k tokens; cut well below that on characters.
MAX_CHARS = 20000
_CONCURRENCY = 8
_runtime = None


def _get_runtime():
    global _runtime
    if _runtime is None:
        import boto3
        from botocore.config import Config

        _runtime = boto3.client(
            "bedrock-runtime",
            region_name=settings.bedrock_region or settings.aws_region,
            config=Config(
                read_timeout=settings.http_timeout_s,
                retries={"max_attempts": 3, "mode": "standard"},
            ),
        )
    return _runtime


def _embed_one(text: str) -> list[float]:
    body = json.dumps(
        {
            "inputText": (text.strip() or " ")[:MAX_CHARS],
            "dimensions": settings.embed_dimension,
            "normalize": True,
        }
    )
    try:
        out = _get_runtime().invoke_model(
            modelId=settings.bedrock_embed_model,
            body=body,
            contentType="application/json",
            accept="application/json",
        )
        return json.loads(out["body"].read())["embedding"]
    except Exception as exc:  # botocore errors, throttling, missing credentials
        raise EmbeddingUnavailable(f"bedrock embed failed: {exc}") from exc


async def embed_texts(texts: list[str], *, input_type: str = "passage") -> list[list[float]]:
    sem = asyncio.Semaphore(_CONCURRENCY)

    async def one(t: str) -> list[float]:
        async with sem:
            return await asyncio.to_thread(_embed_one, t)

    vectors = await asyncio.gather(*(one(t) for t in texts))
    for v in vectors:
        if len(v) != settings.embed_dimension:
            raise EmbeddingUnavailable(
                f"expected {settings.embed_dimension}-dim vectors, got {len(v)}"
            )
    return list(vectors)
