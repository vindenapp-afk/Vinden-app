"""Endpoint tests --- token gate, resume parse, and vinden GitHub/PDF paths.
GitHub API mocked via respx, clone monkeypatched, Groq monkeypatched. No live
calls anywhere."""
import json

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app import main as main_module
from app.config import settings
from app.main import app
from app.vinden.llm import LlmInvalidOutput
from app.vinden.schemas import (
    Classification,
    CommitAuthor,
    CommitLogEntry,
    Complexity,
    SkillScore,
)

client = TestClient(app)

TOKEN_HEADER = {"X-Service-Token": settings.service_token}


# ==== Health ====


def test_health_needs_no_token():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
    assert "models" in res.json()


# ==== Resume route ====


def test_parse_rejects_missing_token():
    res = client.post(
        "/v1/resume/parse",
        json={"file_url": "https://example.com/r.pdf", "content_type": "application/pdf"},
    )
    assert res.status_code == 401
    assert res.json()["reason"] == "invalid_service_token"


def test_parse_rejects_wrong_token():
    res = client.post(
        "/v1/resume/parse",
        headers={"X-Service-Token": "wrong"},
        json={"file_url": "https://example.com/r.pdf", "content_type": "application/pdf"},
    )
    assert res.status_code == 401


def test_parse_accepts_matching_token_then_downloads(monkeypatch):
    # A matching token gets past auth; the (fake) download failing yields a 422,
    # proving the token gate opened without needing a real file server.
    res = client.post(
        "/v1/resume/parse",
        headers=TOKEN_HEADER,
        json={"file_url": "https://127.0.0.1:9/nope.pdf", "content_type": "application/pdf"},
    )
    assert res.status_code in (422, 500)


# ==== Vinden GitHub route ====


REPO_JSON = {
    "name": "hello-world",
    "description": "A demo project",
    "private": False,
    "fork": False,
    "archived": False,
    "created_at": "2025-11-01T00:00:00Z",
    "pushed_at": "2026-06-01T00:00:00Z",
    "stargazers_count": 12,
    "homepage": "https://demo.example.com",
    "license": {"spdx_id": "MIT", "key": "mit"},
    "default_branch": "main",
    "clone_url": "https://github.com/octocat/hello-world.git",
}


def _mock_github(respx_mock, repo_json=REPO_JSON, user_status=200):
    respx_mock.get("https://api.github.com/repos/octocat/hello-world").mock(
        return_value=httpx.Response(200, json=repo_json)
    )
    respx_mock.get("https://api.github.com/repos/octocat/hello-world/languages").mock(
        return_value=httpx.Response(200, json={"TypeScript": 91234})
    )
    respx_mock.get("https://api.github.com/users/octocat").mock(
        return_value=httpx.Response(
            user_status, json={"name": "Octo Cat", "email": None}
        )
    )
    respx_mock.get(
        "https://raw.githubusercontent.com/octocat/hello-world/main/README.md"
    ).mock(return_value=httpx.Response(200, text="# Hello World\nA demo."))


def _patch_llm(monkeypatch):
    monkeypatch.setattr(
        main_module,
        "classify",
        lambda digest, client=None: Classification(category="Software Project", confidence=0.93),
    )
    monkeypatch.setattr(
        main_module,
        "analyze_github",
        lambda digest, client=None: (
            Complexity(level="intermediate", reasons=["multi-service"]),
            ["React", "NestJS"],
        ),
    )
    # Echo the scored list back (with the real function's case-insensitive
    # first-wins dedupe) — routes pass claimed ∪ detected to score_skills.
    def _fake_score(evidence, claimed, client=None):
        seen: set[str] = set()
        out = []
        for s in claimed:
            key = s.strip().lower()
            if key in seen:
                continue
            seen.add(key)
            out.append(SkillScore(skill=s, score=75))
        return out

    monkeypatch.setattr(main_module, "score_skills", _fake_score)


def _patch_clone(monkeypatch, result="default"):
    if result == "default":
        result = (
            [CommitAuthor(name="Harsh", email="h@x.com", commits=87)],
            [CommitLogEntry(date="2026-01-05T10:22:00Z", message="fix: auth bug")],
            ["package.json"],
        )
    monkeypatch.setattr(main_module, "clone_commit_data", lambda url: result)
    # Code-sample fetch is network-bound --- default to "nothing sampled".
    _patch_code(monkeypatch)


def _patch_code(monkeypatch, section="", files=None):
    async def _fake(owner, repo, branch, claimed):
        return section, list(files or [])

    monkeypatch.setattr(main_module, "fetch_code_sample", _fake)


def test_github_rejects_missing_token():
    res = client.post("/v1/verify/github", json={"repo_url": "https://github.com/a/b"})
    assert res.status_code == 401
    assert res.json()["reason"] == "invalid_service_token"


def test_pdf_rejects_wrong_token():
    res = client.post(
        "/v1/verify/pdf",
        headers={"X-Service-Token": "wrong"},
        json={"file_url": "https://example.com/f.pdf", "content_type": "application/pdf"},
    )
    assert res.status_code == 401


def test_invalid_repo_url_422():
    res = client.post(
        "/v1/verify/github",
        headers=TOKEN_HEADER,
        json={"repo_url": "https://gitlab.com/a/b"},
    )
    assert res.status_code == 422
    assert res.json()["reason"] == "invalid_repo_url"


@respx.mock
def test_repo_404_maps_to_repo_not_accessible():
    respx.get("https://api.github.com/repos/octocat/hello-world").mock(
        return_value=httpx.Response(404, json={"message": "Not Found"})
    )
    res = client.post(
        "/v1/verify/github",
        headers=TOKEN_HEADER,
        json={"repo_url": "https://github.com/octocat/hello-world"},
    )
    assert res.status_code == 422
    assert res.json()["reason"] == "repo_not_accessible"


@respx.mock
def test_rate_limit_403_passes_through_as_429():
    respx.get("https://api.github.com/repos/octocat/hello-world").mock(
        return_value=httpx.Response(
            403,
            headers={"x-ratelimit-remaining": "0"},
            json={"message": "rate limited"},
        )
    )
    res = client.post(
        "/v1/verify/github",
        headers=TOKEN_HEADER,
        json={"repo_url": "https://github.com/octocat/hello-world"},
    )
    assert res.status_code == 429
    assert res.json()["reason"] == "github_rate_limited"


@respx.mock
def test_github_happy_path(monkeypatch):
    _mock_github(respx)
    _patch_llm(monkeypatch)
    _patch_clone(monkeypatch)

    res = client.post(
        "/v1/verify/github",
        headers=TOKEN_HEADER,
        json={"repo_url": "https://github.com/octocat/hello-world"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["source"]["exists"] is True
    assert body["source"]["is_fork"] is False
    assert body["source"]["owner"]["display_name"] == "Octo Cat"
    assert body["source"]["commit_authors"][0]["email"] == "h@x.com"
    assert body["source"]["commit_log"][0]["message"] == "fix: auth bug"
    assert body["source"]["clone_ok"] is True
    assert body["classification"]["category"] == "Software Project"
    assert body["complexity"]["level"] == "intermediate"
    assert body["detected_technologies"] == ["React", "NestJS"]
    # No claimed skills sent → the scored union is just the detected list.
    assert body["skill_scores"] == [
        {"skill": "React", "score": 75},
        {"skill": "NestJS", "score": 75},
    ]


@respx.mock
def test_github_scores_claimed_union_detected(monkeypatch):
    _mock_github(respx)
    _patch_llm(monkeypatch)
    _patch_clone(monkeypatch)

    res = client.post(
        "/v1/verify/github",
        headers=TOKEN_HEADER,
        json={
            "repo_url": "https://github.com/octocat/hello-world",
            "claimed_skills": ["copywriting", "React"],
        },
    )
    assert res.status_code == 200
    # Claims first (survive the cap), then detected extras; dedupe is
    # case-insensitive inside score_skills itself (unit-tested there).
    assert [s["skill"] for s in res.json()["skill_scores"]] == [
        "copywriting",
        "React",
        "NestJS",
    ]


@respx.mock
def test_github_code_sample_reaches_prompts_and_response(monkeypatch):
    _mock_github(respx)
    _patch_llm(monkeypatch)
    _patch_clone(monkeypatch)
    _patch_code(
        monkeypatch,
        section="CODE SAMPLE (repository snapshot at HEAD):\n--- FILE: src/cache.js ---\nredis.set(k, v)",
        files=["src/cache.js"],
    )

    seen_evidence: list[str] = []

    def _spy_analyze(digest, client=None):
        seen_evidence.append(digest)
        return Complexity(level="intermediate", reasons=[]), ["React"]

    def _spy_score(evidence, claimed, client=None):
        seen_evidence.append(evidence)
        return [SkillScore(skill=s, score=80) for s in claimed]

    monkeypatch.setattr(main_module, "analyze_github", _spy_analyze)
    monkeypatch.setattr(main_module, "score_skills", _spy_score)

    res = client.post(
        "/v1/verify/github",
        headers=TOKEN_HEADER,
        json={
            "repo_url": "https://github.com/octocat/hello-world",
            "claimed_skills": ["Caching"],
        },
    )
    assert res.status_code == 200
    assert res.json()["code_files_sampled"] == ["src/cache.js"]
    # Both the analysis call and the scoring call see the actual code.
    assert len(seen_evidence) == 2
    assert all("redis.set(k, v)" in e for e in seen_evidence)
    # ...appended after the metadata digest, never replacing it.
    assert all(e.startswith("REPOSITORY DIGEST:") for e in seen_evidence)


@respx.mock
def test_fork_and_archived_flags_flow_through(monkeypatch):
    repo_json = {**REPO_JSON, "fork": True, "archived": True}
    _mock_github(respx, repo_json=repo_json)
    _patch_llm(monkeypatch)
    _patch_clone(monkeypatch)

    res = client.post(
        "/v1/verify/github",
        headers=TOKEN_HEADER,
        json={"repo_url": "https://github.com/octocat/hello-world"},
    )
    assert res.status_code == 200
    assert res.json()["source"]["is_fork"] is True
    assert res.json()["source"]["archived"] is True


@respx.mock
def test_clone_failure_falls_back_to_metadata_only(monkeypatch):
    _mock_github(respx)
    _patch_llm(monkeypatch)
    _patch_clone(monkeypatch, result=None)

    res = client.post(
        "/v1/verify/github",
        headers=TOKEN_HEADER,
        json={"repo_url": "https://github.com/octocat/hello-world"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["source"]["clone_ok"] is False
    assert body["source"]["commit_authors"] == []
    assert body["source"]["commit_count_sampled"] == 0


@respx.mock
def test_llm_invalid_output_502(monkeypatch):
    _mock_github(respx)
    _patch_clone(monkeypatch)

    def _raise(digest, client=None):
        raise LlmInvalidOutput()

    monkeypatch.setattr(main_module, "classify", _raise)

    res = client.post(
        "/v1/verify/github",
        headers=TOKEN_HEADER,
        json={"repo_url": "https://github.com/octocat/hello-world"},
    )
    assert res.status_code == 502
    assert res.json()["reason"] == "llm_invalid_output"


# ==== Vinden PDF route ====


def test_pdf_download_failure_422():
    res = client.post(
        "/v1/verify/pdf",
        headers=TOKEN_HEADER,
        json={"file_url": "https://127.0.0.1:9/nope.pdf", "content_type": "application/pdf"},
    )
    assert res.status_code in (422, 500)


# ==== Vinden PPTX route ====

PPTX_CT = "application/vnd.openxmlformats-officedocument.presentationml.presentation"


def _patch_doc_llm(monkeypatch):
    """Patch the shared document pipeline (classify + analyze_pdf + score_skills)."""
    monkeypatch.setattr(
        main_module,
        "classify",
        lambda digest, client=None: Classification(category="Presentation", confidence=0.9),
    )
    monkeypatch.setattr(
        main_module,
        "analyze_pdf",
        lambda text, client=None: {
            "authors": ["Deck Author"],
            "has_abstract": False,
            "has_references": False,
            "has_methodology": False,
            "has_conclusion": True,
            "complexity": Complexity(level="intermediate", reasons=[]),
            "topics": ["growth strategy"],
        },
    )
    monkeypatch.setattr(
        main_module,
        "score_skills",
        lambda evidence, claimed, client=None: [SkillScore(skill=s, score=70) for s in claimed],
    )


def _make_test_pptx() -> bytes:
    import io
    from pptx import Presentation
    from pptx.util import Inches

    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    box = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(8), Inches(2))
    box.text_frame.text = (
        "Growth strategy overview: expand verification to new sources and "
        "double weekly active creators through community loops this year."
    )
    prs.core_properties.author = "Deck Author"
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


@respx.mock
def test_pptx_happy_path(monkeypatch):
    _patch_doc_llm(monkeypatch)
    respx.get("https://files.example.com/deck.pptx").mock(
        return_value=httpx.Response(200, content=_make_test_pptx())
    )
    res = client.post(
        "/v1/verify/pptx",
        headers=TOKEN_HEADER,
        json={
            "file_url": "https://files.example.com/deck.pptx",
            "content_type": PPTX_CT,
            "claimed_skills": ["Storytelling"],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["meta"]["author"] == "Deck Author"
    assert body["meta"]["page_count"] == 1
    assert body["classification"]["category"] == "Presentation"
    # claimed ∪ detected rides the scorer, claims first.
    assert [s["skill"] for s in body["skill_scores"]] == ["Storytelling", "growth strategy"]


@respx.mock
def test_pptx_wrong_content_type_422(monkeypatch):
    respx.get("https://files.example.com/doc.bin").mock(
        return_value=httpx.Response(200, content=b"whatever")
    )
    res = client.post(
        "/v1/verify/pptx",
        headers=TOKEN_HEADER,
        json={"file_url": "https://files.example.com/doc.bin", "content_type": "application/pdf"},
    )
    assert res.status_code == 422
    assert res.json()["reason"] == "unsupported_format"


# ==== Vinden Google Docs/Slides route ====

GDOC_ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789"


def _make_test_pdf() -> bytes:
    import io
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    c.setAuthor("")
    text = (
        "Product strategy memo covering growth loops, retention experiments "
        "and verification pipeline expansion for the next two quarters. " * 3
    )
    y = 750
    for start in range(0, len(text), 90):
        c.drawString(40, y, text[start : start + 90])
        y -= 14
    c.showPage()
    c.save()
    return buf.getvalue()


@respx.mock
def test_gdrive_happy_path_with_drive_owner(monkeypatch):
    _patch_doc_llm(monkeypatch)
    monkeypatch.setattr(settings, "google_api_key", "test-key")
    respx.get(f"https://www.googleapis.com/drive/v3/files/{GDOC_ID}").mock(
        return_value=httpx.Response(
            200,
            json={
                "name": "Q3 Strategy",
                "createdTime": "2026-01-05T10:00:00.000Z",
                "modifiedTime": "2026-03-01T09:00:00.000Z",
                "owners": [{"displayName": "Harsh Jha", "emailAddress": "h@example.com"}],
            },
        )
    )
    respx.get(f"https://docs.google.com/document/d/{GDOC_ID}/export?format=pdf").mock(
        return_value=httpx.Response(200, content=_make_test_pdf())
    )
    res = client.post(
        "/v1/verify/gdrive",
        headers=TOKEN_HEADER,
        json={
            "url": f"https://docs.google.com/document/d/{GDOC_ID}/edit",
            "claimed_skills": ["Product strategy"],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["kind"] == "document"
    assert body["drive"]["owner_display_name"] == "Harsh Jha"
    # Drive metadata overrides the export-time PDF dates/title.
    assert body["meta"]["created"] == "2026-01-05T10:00:00.000Z"
    assert body["meta"]["title"] == "Q3 Strategy"
    assert [s["skill"] for s in body["skill_scores"]] == ["Product strategy", "growth strategy"]


@respx.mock
def test_gdrive_no_key_still_verifies_content(monkeypatch):
    _patch_doc_llm(monkeypatch)
    monkeypatch.setattr(settings, "google_api_key", "")
    respx.get(f"https://docs.google.com/document/d/{GDOC_ID}/export?format=pdf").mock(
        return_value=httpx.Response(200, content=_make_test_pdf())
    )
    res = client.post(
        "/v1/verify/gdrive",
        headers=TOKEN_HEADER,
        json={"url": f"https://docs.google.com/document/d/{GDOC_ID}/edit"},
    )
    assert res.status_code == 200
    assert res.json()["drive"] is None  # byline-only ownership downstream


@respx.mock
def test_gdrive_non_public_doc_422(monkeypatch):
    monkeypatch.setattr(settings, "google_api_key", "")
    # Google serves an HTML sign-in interstitial for restricted docs.
    respx.get(f"https://docs.google.com/document/d/{GDOC_ID}/export?format=pdf").mock(
        return_value=httpx.Response(200, content=b"<html>Sign in</html>")
    )
    res = client.post(
        "/v1/verify/gdrive",
        headers=TOKEN_HEADER,
        json={"url": f"https://docs.google.com/document/d/{GDOC_ID}/edit"},
    )
    assert res.status_code == 422
    assert res.json()["reason"] == "file_not_accessible"


def test_gdrive_invalid_url_422():
    res = client.post(
        "/v1/verify/gdrive",
        headers=TOKEN_HEADER,
        json={"url": "https://drive.google.com/file/d/abc1234567890/view"},
    )
    assert res.status_code == 422
    assert res.json()["reason"] == "invalid_gdrive_url"


# ---- Medium topic merge (Research.md §Medium E) -----------------------------


def test_merge_topics_appends_tags_without_duplicating():
    from app.main import _merge_topics

    # Author-chosen tags are first-class topic evidence, so they join the LLM's
    # detected topics — case-insensitively deduped, LLM order preserved.
    assert _merge_topics(["typescript", "rust"], ["Rust", "Backend"]) == [
        "typescript",
        "rust",
        "Backend",
    ]
    assert _merge_topics([], ["Rust"]) == ["Rust"]
    assert _merge_topics(["rust"], []) == ["rust"]


# ==== Vinden Dribbble route (Research.md §Dribbble) ==========================

DRIBBBLE_SHOT = "https://dribbble.com/shots/27582993-Qonsul-Business-consulting-Website"


def _dribbble_profile_html() -> str:
    return """<!doctype html><html><head>
<meta property="og:title" content="Nizam" />
<meta property="og:url" content="https://dribbble.com/nizamuddin" />
<meta name="description" content="Nizam | Product designer building consulting sites and fintech dashboards. | Connect with them on Dribbble; the global community for designers." />
</head><body><ol>
<li data-thumbnail-id="27582993">
  <img alt="Qonsul - Business consulting Website branding consulting ui website">
  <a href="/shots/27582993-Qonsul-Business-consulting-Website"></a>
  <div class="shot-thumbnail-overlay"><div class="shot-title">Qonsul - Business consulting Website</div>
  <ul><li class="shot-action"><a href="#">Save</a></li></ul></div>
</li></ol></body></html>"""


def _mock_dribbble(respx_mock, profile_html: str | None = None) -> None:
    respx_mock.get(host="dribbble.com", path="/nizamuddin").mock(
        return_value=httpx.Response(200, text=profile_html or _dribbble_profile_html())
    )
    # The real-world case: AWS WAF challenges every shot-page read.
    respx_mock.get(host="dribbble.com", path__startswith="/shots/").mock(
        return_value=httpx.Response(202, text="", headers={"x-amzn-waf-action": "challenge"})
    )


@respx.mock
def test_dribbble_verifies_from_the_profile_when_the_shot_page_is_blocked(monkeypatch):
    _patch_doc_llm(monkeypatch)
    _mock_dribbble(respx)

    res = client.post(
        "/v1/verify/dribbble",
        headers=TOKEN_HEADER,
        json={
            "shot_url": DRIBBBLE_SHOT,
            "profile_url": "https://dribbble.com/nizamuddin",
            "claimed_skills": ["branding"],
        },
    )

    assert res.status_code == 200
    body = res.json()
    # The whole point: the shot page was blocked, yet ownership is established.
    assert body["shot"]["listed_on_profile"] is True
    assert body["shot"]["channel"] == "profile"
    assert body["shot"]["title"] == "Qonsul - Business consulting Website"
    assert body["profile"]["display_name"] == "Nizam"
    # Shot tags join the LLM's topics (§E).
    assert "branding" in body["detected_topics"]


@respx.mock
def test_dribbble_shot_absent_from_profile_is_reported_not_rejected(monkeypatch):
    """A shot that isn't theirs still returns 200 — Nest scores the missing
    ownership arm rather than the sidecar deciding."""
    _patch_doc_llm(monkeypatch)
    _mock_dribbble(
        respx,
        _dribbble_profile_html().replace('data-thumbnail-id="27582993"', 'data-thumbnail-id="111"'),
    )

    res = client.post(
        "/v1/verify/dribbble",
        headers=TOKEN_HEADER,
        json={"shot_url": DRIBBBLE_SHOT, "profile_url": "https://dribbble.com/nizamuddin"},
    )

    assert res.status_code == 200
    assert res.json()["shot"]["listed_on_profile"] is False


@respx.mock
def test_dribbble_unreachable_profile_422(monkeypatch):
    _patch_doc_llm(monkeypatch)
    respx.get(host="dribbble.com", path="/nizamuddin").mock(return_value=httpx.Response(404))
    respx.get(host="dribbble.com", path__startswith="/shots/").mock(
        return_value=httpx.Response(202, text="", headers={"x-amzn-waf-action": "challenge"})
    )

    res = client.post(
        "/v1/verify/dribbble",
        headers=TOKEN_HEADER,
        json={"shot_url": DRIBBBLE_SHOT, "profile_url": "https://dribbble.com/nizamuddin"},
    )

    assert res.status_code == 422
    assert res.json()["reason"] == "dribbble_profile_not_accessible"


def test_dribbble_invalid_shot_url_422():
    res = client.post(
        "/v1/verify/dribbble",
        headers=TOKEN_HEADER,
        json={
            "shot_url": "https://dribbble.com/nizamuddin",
            "profile_url": "https://dribbble.com/nizamuddin",
        },
    )
    assert res.status_code == 422
    assert res.json()["reason"] == "invalid_dribbble_url"


def test_dribbble_invalid_profile_url_422():
    res = client.post(
        "/v1/verify/dribbble",
        headers=TOKEN_HEADER,
        json={"shot_url": DRIBBBLE_SHOT, "profile_url": "https://dribbble.com/designers"},
    )
    assert res.status_code == 422
    assert res.json()["reason"] == "invalid_dribbble_profile_url"


def test_dribbble_rejects_wrong_token():
    res = client.post(
        "/v1/verify/dribbble",
        json={"shot_url": DRIBBBLE_SHOT, "profile_url": "https://dribbble.com/nizamuddin"},
    )
    assert res.status_code == 401
