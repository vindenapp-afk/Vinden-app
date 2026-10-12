"""Provider switch tests: Bedrock LLM adapter + Bedrock embeddings, with the
bedrock-runtime client stubbed. No AWS calls."""
import asyncio
import io
import json

import pytest

from app import llm_provider
from app.config import Settings, settings
from app.embed import bedrock_client
from app.embed.pinecone_client import (
    EmbeddingUnavailable,
    active_model,
    embed_texts,
    is_configured,
)


class FakeRuntime:
    def __init__(self):
        self.converse_calls = []
        self.invoke_calls = []
        self.reply = '```json\n{"ok": true}\n```'

    def converse(self, **kw):
        self.converse_calls.append(kw)
        return {
            "output": {"message": {"content": [{"text": self.reply}]}},
            "usage": {"inputTokens": 11, "outputTokens": 5, "totalTokens": 16},
            "stopReason": "end_turn",
        }

    def invoke_model(self, **kw):
        self.invoke_calls.append(kw)
        dim = json.loads(kw["body"])["dimensions"]
        payload = json.dumps({"embedding": [0.5] * dim}).encode()
        return {"body": io.BytesIO(payload)}


@pytest.fixture
def runtime(monkeypatch):
    rt = FakeRuntime()
    monkeypatch.setattr(bedrock_client, "_runtime", rt)
    return rt


def test_defaults_keep_groq_and_pinecone():
    s = Settings(_env_file=None)
    assert s.llm_provider == "groq"
    assert s.embed_provider == "pinecone"
    assert s.groq_model == "llama-3.1-8b-instant"


def test_bedrock_llm_provider_swaps_active_model_ids():
    s = Settings(_env_file=None, llm_provider="bedrock", bedrock_model_fast="m.fast")
    assert s.groq_model_fast == "m.fast"
    assert s.groq_model == s.bedrock_model


def test_bedrock_chat_adapter_has_groq_shape_and_cleans_json():
    rt = FakeRuntime()
    client = llm_provider.BedrockChatClient()
    client._runtime = rt

    out = client.chat.completions.create(
        model="meta.llama3-70b-instruct-v1:0",
        temperature=0,
        max_tokens=256,
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content": "Be terse."},
            {"role": "user", "content": "hi"},
        ],
    )

    assert json.loads(out.choices[0].message.content) == {"ok": True}  # fences stripped
    assert out.usage.total_tokens == 16
    assert out.choices[0].finish_reason == "end_turn"

    call = rt.converse_calls[0]
    assert call["modelId"] == "meta.llama3-70b-instruct-v1:0"
    assert call["inferenceConfig"] == {"temperature": 0, "maxTokens": 256}
    assert call["messages"] == [{"role": "user", "content": [{"text": "hi"}]}]
    # system prompt kept + the JSON-only nudge appended
    assert call["system"][0] == {"text": "Be terse."}
    assert "JSON" in call["system"][-1]["text"]


def test_make_client_picks_provider(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "bedrock")
    assert isinstance(llm_provider.make_client(), llm_provider.BedrockChatClient)


def test_bedrock_embeddings_dimension_and_model(monkeypatch, runtime):
    monkeypatch.setattr(settings, "embed_provider", "bedrock")
    monkeypatch.setattr(settings, "pinecone_api_key", "")  # must not matter

    assert is_configured() is True
    assert active_model() == settings.bedrock_embed_model

    vectors = asyncio.run(embed_texts(["a", "b", "c"], input_type="passage"))

    assert len(vectors) == 3
    assert all(len(v) == settings.embed_dimension for v in vectors)
    body = json.loads(runtime.invoke_calls[0]["body"])
    assert body["dimensions"] == settings.embed_dimension and body["normalize"] is True
    assert runtime.invoke_calls[0]["modelId"] == settings.bedrock_embed_model


def test_bedrock_embedding_failure_is_unavailable_not_500(monkeypatch):
    class Boom:
        def invoke_model(self, **_):
            raise RuntimeError("throttled")

    monkeypatch.setattr(settings, "embed_provider", "bedrock")
    monkeypatch.setattr(bedrock_client, "_runtime", Boom())

    with pytest.raises(EmbeddingUnavailable):
        asyncio.run(embed_texts(["x"], input_type="query"))
