import json

import pytest

from app.resume import keywords as kw
from app.resume.keywords import LlmInvalidOutput, extract_keywords


class FakeChoice:
    def __init__(self, content):
        self.message = type("M", (), {"content": content})()


class FakeCompletion:
    def __init__(self, content):
        self.choices = [FakeChoice(content)]


class FakeClient:
    """Returns queued responses in order; records call count."""

    def __init__(self, responses):
        self._responses = list(responses)
        self.calls = 0
        self.chat = type("Chat", (), {"completions": self})()

    def create(self, **_kwargs):
        self.calls += 1
        return FakeCompletion(self._responses.pop(0))


def _json(keywords):
    return json.dumps({"keywords": keywords})


TEN = [f"skill{i}" for i in range(10)]


def test_valid_json_first_try():
    client = FakeClient([_json(TEN)])
    out = extract_keywords("resume text", client=client)
    assert out == TEN
    assert client.calls == 1


def test_malformed_then_valid_retries_once():
    client = FakeClient(["not json at all", _json(TEN)])
    out = extract_keywords("resume text", client=client)
    assert out == TEN
    assert client.calls == 2


def test_twice_malformed_raises():
    client = FakeClient(["garbage", "still garbage"])
    with pytest.raises(LlmInvalidOutput):
        extract_keywords("resume text", client=client)
    assert client.calls == 2


def test_more_than_ten_truncated():
    fifteen = [f"kw{i}" for i in range(15)]
    client = FakeClient([_json(fifteen)])
    out = extract_keywords("resume text", client=client)
    assert len(out) == 10


def test_fewer_than_three_rejected_then_fails():
    client = FakeClient([_json(["a", "b"]), _json(["x", "y"])])
    with pytest.raises(LlmInvalidOutput):
        extract_keywords("resume text", client=client)


def test_normalization_lowercases_trims_and_dedupes():
    client = FakeClient([_json(["  Python ", "PYTHON", "Redis", "redis", "Kafka", "AWS"])])
    out = extract_keywords("resume text", client=client)
    assert out == ["python", "redis", "kafka", "aws"]


def test_overlong_tokens_dropped():
    long_token = "x" * 61
    client = FakeClient([_json([long_token, "python", "redis", "kafka"])])
    out = extract_keywords("resume text", client=client)
    assert long_token not in out
    assert "python" in out


def test_non_string_entries_ignored():
    client = FakeClient([json.dumps({"keywords": ["python", 42, None, "redis", "kafka"]})])
    out = extract_keywords("resume text", client=client)
    assert out == ["python", "redis", "kafka"]
