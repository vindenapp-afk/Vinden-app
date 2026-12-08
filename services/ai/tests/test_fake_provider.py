"""Fake LLM provider: safety gates, schema fidelity, determinism, and the real
PDF route running end to end with only the model answer simulated.

Run inside the image (pytest ships in requirements.txt):
  docker run --rm -v "$PWD/services/ai:/app" -w /app hatch-ai:dev python -m pytest -q
"""
import io
import json
import logging

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from pydantic import ValidationError
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from app import llm_provider
from app.config import FAKE_MODEL_ID, Settings, settings
from app.fake_llm import FakeChatClient, FakeProviderError
from app.verification import llm as vinden_llm
from app.verification.pdf_adapter import extract_pdf

SECRET_LINE = "Confidential marker 7f3a: do not log me."

STRONG_TEXT = [
    "Keyset pagination for a Postgres work feed",
    "Author: Wren Tester",
    "Abstract",
    "We measure query latency of a PostgreSQL keyset feed under load in a TypeScript service.",
    "Methodology",
    "A NestJS API with Prisma, BullMQ workers and a Redis cache was load tested.",
    "Results",
    "p95 latency fell from 180 ms to 42 ms after adding a partial index.",
    "Conclusion",
    "Partial indexes keep keyset pagination fast as the table grows.",
    "References",
    "[1] PostgreSQL documentation, Indexes.",
    SECRET_LINE,
]
WEAK_TEXT = [
    "Some notes",
    "These are a few loose thoughts written quickly without any real structure at all.",
    "There is no byline, no sections and nothing that looks like a report here.",
    "It keeps going for a while so that it has enough characters to be extracted.",
    "Another line of filler text to pass the minimum extraction length threshold.",
]


def make_pdf(lines, author=None):
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    if author:
        c.setAuthor(author)
    y = 800
    for line in lines:
        c.drawString(50, y, line)
        y -= 18
    c.showPage()
    c.save()
    return buf.getvalue()


@pytest.fixture
def fake(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "fake")
    monkeypatch.setattr(settings, "app_env", "test")
    for name in ("groq_model", "groq_model_fast", "groq_model_analysis"):
        monkeypatch.setattr(settings, name, FAKE_MODEL_ID)
    return FakeChatClient()


# ---- safety ---------------------------------------------------------------

def test_fake_is_refused_in_production():
    with pytest.raises(ValidationError, match="only allowed with APP_ENV"):
        Settings(_env_file=None, llm_provider="fake", app_env="production")


def test_fake_is_refused_when_app_env_is_unset(monkeypatch):
    # APP_ENV defaults to production, so forgetting it cannot unlock the fake.
    # (conftest sets APP_ENV=test for the session; unset it for this case.)
    monkeypatch.delenv("APP_ENV", raising=False)
    with pytest.raises(ValidationError, match="only allowed with APP_ENV"):
        Settings(_env_file=None, llm_provider="fake")


@pytest.mark.parametrize("env", ["development", "test"])
def test_fake_starts_in_dev_and_test_and_reports_its_model(env):
    s = Settings(_env_file=None, llm_provider="fake", app_env=env)
    assert (s.groq_model, s.groq_model_fast, s.groq_model_analysis) == (FAKE_MODEL_ID,) * 3


def test_real_providers_never_fall_back_to_fake(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "groq")
    client = llm_provider.make_client()
    assert not isinstance(client, FakeChatClient)
    monkeypatch.setattr(settings, "llm_provider", "bedrock")
    assert isinstance(llm_provider.make_client(), llm_provider.BedrockChatClient)


def test_make_client_returns_fake_only_when_configured(fake):
    assert isinstance(llm_provider.make_client(), FakeChatClient)


def test_make_client_rechecks_app_env(fake, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "production")
    with pytest.raises(RuntimeError, match="refused"):
        llm_provider.make_client()


def test_unknown_prompt_raises_instead_of_inventing(fake):
    with pytest.raises(FakeProviderError):
        fake.chat.completions.create(model="x", messages=[{"role": "system", "content": "Hi"}])


# ---- schema fidelity through the real parsers ------------------------------

def test_outputs_pass_the_production_parsers(fake):
    text = "\n".join(STRONG_TEXT)
    c = vinden_llm.classify(text, client=fake)
    assert c.category == "Research Report" and c.category in vinden_llm.CATEGORIES
    a = vinden_llm.analyze_pdf(text, client=fake)
    assert a["authors"] == ["Wren Tester"]
    assert a["has_abstract"] and a["has_methodology"] and a["has_references"] and a["has_conclusion"]
    assert a["complexity"].level == "advanced"
    assert {"PostgreSQL", "TypeScript", "Redis"} <= set(a["topics"])
    scores = vinden_llm.score_skills(text, ["PostgreSQL", "Kotlin"], client=fake)
    assert [(s.skill, s.score) for s in scores] == [("PostgreSQL", 80), ("Kotlin", 10)]
    level, tech = vinden_llm.analyze_github("README: a React and Docker repository", client=fake)
    assert level.level == "intermediate" and "React" in tech


def test_weak_document_gets_a_weak_answer(fake):
    a = vinden_llm.analyze_pdf("\n".join(WEAK_TEXT), client=fake)
    assert a["authors"] == []
    assert not any(a[k] for k in ("has_abstract", "has_methodology", "has_references", "has_conclusion"))
    assert a["complexity"].level == "basic"


def test_answers_are_deterministic(fake):
    text = "\n".join(STRONG_TEXT)
    first = [vinden_llm.analyze_pdf(text, client=fake) for _ in range(3)]
    assert all(json.dumps(x, default=str) == json.dumps(first[0], default=str) for x in first)


def test_logs_name_the_fake_and_never_the_document(fake, caplog):
    with caplog.at_level(logging.INFO):
        vinden_llm.analyze_pdf("\n".join(STRONG_TEXT), client=fake)
    log = caplog.text
    assert "llm_fake provider=fake" in log and FAKE_MODEL_ID in log
    assert SECRET_LINE not in log and "Wren Tester" not in log


# ---- a document route, real PDF extraction, simulated model ---------------

@respx.mock
def test_verify_document_route_end_to_end_with_real_extraction(fake):
    from app.main import app

    pdf = make_pdf(STRONG_TEXT, author="Wren Tester")
    meta, text = extract_pdf(pdf, "application/pdf")  # the real pypdf path
    assert meta.author == "Wren Tester" and "Methodology" in text

    doc = "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345"
    respx.get(f"{doc}/export?format=pdf").mock(return_value=httpx.Response(200, content=pdf))
    res = TestClient(app).post(
        "/v1/verify/gdrive",
        headers={"X-Service-Token": settings.service_token},
        json={"url": f"{doc}/edit", "claimed_skills": ["PostgreSQL"]},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["meta"]["author"] == "Wren Tester"
    assert body["extracted_authors"] == ["Wren Tester"]
    assert body["text_signals"]["has_methodology"] is True
    assert body["complexity"]["level"] == "advanced"
    assert body["models"] == {"fast": FAKE_MODEL_ID, "analysis": FAKE_MODEL_ID}
    assert any(s["skill"] == "PostgreSQL" and s["score"] == 80 for s in body["skill_scores"])
