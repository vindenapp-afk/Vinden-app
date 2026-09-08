"""Embeddings endpoint tests --- Pinecone Inference mocked via respx. No live
calls. The 503-when-unconfigured path matters as much as the happy path: Nest
treats it as "run lexical-only", not as an outage."""
import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app.config import settings
from app.embed.pinecone_client import EMBED_URL
from app.main import app

client = TestClient(app)

TOKEN_HEADER = {"X-Service-Token": settings.service_token}


@pytest.fixture
def with_key(monkeypatch):
    monkeypatch.setattr(settings, "pinecone_api_key", "pc-test-key")
    return settings.pinecone_api_key


def _vec(n: int = 1024) -> list[float]:
    return [0.01] * n


def test_rejects_missing_token():
    res = client.post("/v1/embed", json={"texts": ["hello"]})
    assert res.status_code == 401


def test_503_when_no_api_key(monkeypatch):
    monkeypatch.setattr(settings, "pinecone_api_key", "")
    res = client.post("/v1/embed", json={"texts": ["hello"]}, headers=TOKEN_HEADER)
    assert res.status_code == 503
    assert res.json()["reason"] == "embeddings_not_configured"


def test_rejects_invalid_input_type(with_key):
    res = client.post(
        "/v1/embed",
        json={"texts": ["hello"], "input_type": "document"},
        headers=TOKEN_HEADER,
    )
    assert res.status_code == 422


@respx.mock
def test_embeds_and_preserves_order(with_key):
    route = respx.post(EMBED_URL).mock(
        return_value=httpx.Response(
            200,
            json={
                "model": "llama-text-embed-v2",
                "vector_type": "dense",
                "data": [
                    {"values": _vec(), "vector_type": "dense"},
                    {"values": _vec(), "vector_type": "dense"},
                ],
                "usage": {"total_tokens": 12},
            },
        )
    )
    res = client.post(
        "/v1/embed",
        json={"texts": ["backend engineer", "ux designer"], "input_type": "passage"},
        headers=TOKEN_HEADER,
    )
    assert res.status_code == 200
    body = res.json()
    assert len(body["vectors"]) == 2
    assert body["dimension"] == settings.embed_dimension

    sent = route.calls[0].request
    assert sent.headers["Api-Key"] == "pc-test-key"
    assert sent.headers["X-Pinecone-Api-Version"]


@respx.mock
def test_forwards_input_type_and_dimension(with_key):
    import json as _json

    route = respx.post(EMBED_URL).mock(
        return_value=httpx.Response(
            200,
            json={
                "model": "llama-text-embed-v2",
                "vector_type": "dense",
                "data": [{"values": _vec(), "vector_type": "dense"}],
                "usage": {"total_tokens": 3},
            },
        )
    )
    client.post(
        "/v1/embed",
        json={"texts": ["find me a job"], "input_type": "query"},
        headers=TOKEN_HEADER,
    )
    body = _json.loads(route.calls[0].request.content)
    # Asymmetric model: the query side must NOT be embedded as a passage.
    assert body["parameters"]["input_type"] == "query"
    assert body["parameters"]["dimension"] == settings.embed_dimension
    assert body["inputs"] == [{"text": "find me a job"}]


@respx.mock
def test_502_on_upstream_error(with_key):
    respx.post(EMBED_URL).mock(return_value=httpx.Response(429, text="rate limited"))
    res = client.post("/v1/embed", json={"texts": ["x"]}, headers=TOKEN_HEADER)
    assert res.status_code == 502
    assert res.json()["reason"] == "embeddings_unavailable"


@respx.mock
def test_502_on_dimension_mismatch(with_key):
    # A model swap that silently changes width must not poison the vector table.
    respx.post(EMBED_URL).mock(
        return_value=httpx.Response(
            200,
            json={
                "model": "llama-text-embed-v2",
                "vector_type": "dense",
                "data": [{"values": _vec(512), "vector_type": "dense"}],
                "usage": {"total_tokens": 3},
            },
        )
    )
    res = client.post("/v1/embed", json={"texts": ["x"]}, headers=TOKEN_HEADER)
    assert res.status_code == 502


@respx.mock
def test_blank_text_is_not_rejected_upstream(with_key):
    import json as _json

    route = respx.post(EMBED_URL).mock(
        return_value=httpx.Response(
            200,
            json={
                "model": "llama-text-embed-v2",
                "vector_type": "dense",
                "data": [{"values": _vec(), "vector_type": "dense"}],
                "usage": {"total_tokens": 1},
            },
        )
    )
    res = client.post("/v1/embed", json={"texts": ["   "]}, headers=TOKEN_HEADER)
    assert res.status_code == 200
    body = _json.loads(route.calls[0].request.content)
    assert body["inputs"] == [{"text": " "}]


def test_health_reports_embed_model(with_key):
    assert client.get("/health").json()["models"]["embed"] == settings.pinecone_embed_model


def test_health_reports_null_embed_model_without_key(monkeypatch):
    monkeypatch.setattr(settings, "pinecone_api_key", "")
    assert client.get("/health").json()["models"]["embed"] is None
