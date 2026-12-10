"""AI interview routes on the fake provider: grounding, evaluation bounds,
untrusted answers, speech fallback and usage reporting."""
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.interview import providers
from app.interview.providers import FakeStt, ProviderUnavailable, with_fallback

EVIDENCE = {
    "title": "Feed service",
    "repo": "asha/feed",
    "commit_sha": "a" * 40,
    "languages": ["TypeScript"],
    "technologies": ["PostgreSQL", "Redis"],
    "claimed_skills": ["typescript"],
}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "fake")
    monkeypatch.setattr(settings, "app_env", "test")
    from app.main import app

    return TestClient(app)


def post(client, path, body):
    return client.post(path, headers={"X-Service-Token": settings.service_token}, json=body)


def test_start_asks_about_the_project_and_reports_usage(client):
    res = post(client, "/v1/interview/start", {"evidence": EVIDENCE, "role_family": "backend"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert "PostgreSQL" in body["question"]["text"] and "asha/feed" in body["question"]["text"]
    kinds = {u["kind"]: u for u in body["usage"]}
    assert set(kinds) == {"llm", "tts"}
    assert kinds["tts"]["units"] == len(body["question"]["text"])


def turn(client, answer, want_next=True):
    return post(client, "/v1/interview/turn", {
        "evidence": EVIDENCE, "role_family": "backend", "history": [],
        "question": {"text": "Why PostgreSQL?", "focus": "technical_understanding"},
        "answer_text": answer, "want_next": want_next,
    })


def test_a_specific_first_person_answer_scores_higher(client):
    weak = turn(client, "It is fine.").json()["evaluation"]
    strong = turn(client, "I chose PostgreSQL for keyset pagination. I added Redis to cache the feed. "
                          "We fixed a slow query with a partial index.").json()["evaluation"]
    assert strong["technical_understanding"] > weak["technical_understanding"]
    assert strong["ownership"] > weak["ownership"]
    for ev in (weak, strong):
        assert all(0 <= ev[k] <= 100 for k in ("technical_understanding", "ownership", "communication"))


def test_turn_bills_stt_llm_and_tts_and_stops_when_asked(client):
    body = turn(client, "I built it with Redis.").json()
    assert {u["kind"] for u in body["usage"]} == {"stt", "llm", "tts"}
    assert body["next_question"] is not None
    last = turn(client, "I built it with Redis.", want_next=False).json()
    assert last["next_question"] is None
    assert {u["kind"] for u in last["usage"]} == {"stt", "llm"}


def test_answer_size_and_token_are_enforced(client):
    assert turn(client, "x" * 4001).status_code == 422
    res = client.post("/v1/interview/start", json={"evidence": EVIDENCE, "role_family": "backend"})
    assert res.status_code == 401


def test_fallback_uses_the_next_provider_and_fails_when_all_fail():
    class Down:
        name = "down"

        def transcribe(self, _):
            raise ProviderUnavailable("down")

    registry = {"down": Down(), "fake-stt": FakeStt()}
    name, (text, seconds) = with_fallback(["missing", "down", "fake-stt"], registry, lambda p: p.transcribe("a b c"))
    assert name == "fake-stt" and text == "a b c" and seconds >= 1
    with pytest.raises(ProviderUnavailable):
        with_fallback(["down"], registry, lambda p: p.transcribe("a"))


def test_speech_outage_is_a_503(client, monkeypatch):
    monkeypatch.setattr(settings, "interview_stt_providers", ["nope"])
    res = turn(client, "I built it.")
    assert res.status_code == 503 and res.json()["reason"] == "speech_unavailable"
    assert providers.STT_PROVIDERS["fake-stt"]  # registry untouched
