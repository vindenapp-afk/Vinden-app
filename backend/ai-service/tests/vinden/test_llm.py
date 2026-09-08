import json

import pytest

from app.vinden.llm import LlmInvalidOutput, analyze_github, analyze_pdf, classify, score_skills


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


def test_classify_valid_first_try():
    client = FakeClient([json.dumps({"category": "Software Project", "confidence": 0.93})])
    out = classify("digest", client=client)
    assert out.category == "Software Project"
    assert out.confidence == 0.93
    assert client.calls == 1


def test_classify_malformed_then_valid_retries_once():
    client = FakeClient(
        ["garbage", json.dumps({"category": "Data Science", "confidence": 0.7})]
    )
    out = classify("digest", client=client)
    assert out.category == "Data Science"
    assert client.calls == 2


def test_classify_unknown_category_raises():
    client = FakeClient([json.dumps({"category": "Cooking", "confidence": 0.9})])
    with pytest.raises(LlmInvalidOutput):
        classify("digest", client=client)


def test_classify_confidence_clamped():
    client = FakeClient([json.dumps({"category": "Other", "confidence": 3.5})])
    out = classify("digest", client=client)
    assert out.confidence == 1.0


def test_analyze_github_valid():
    client = FakeClient(
        [
            json.dumps(
                {
                    "level": "Intermediate",
                    "reasons": ["multi-service", "CI configured"],
                    "technologies": ["React", "react", "NestJS", 42],
                }
            )
        ]
    )
    complexity, technologies = analyze_github("digest", client=client)
    assert complexity.level == "intermediate"
    assert complexity.reasons == ["multi-service", "CI configured"]
    # Dedupe is case-insensitive; non-strings dropped.
    assert technologies == ["React", "NestJS"]


def test_analyze_github_bad_level_raises():
    client = FakeClient(
        [json.dumps({"level": "expert", "reasons": []}), json.dumps({"level": "guru"})]
    )
    with pytest.raises(LlmInvalidOutput):
        analyze_github("digest", client=client)


def test_analyze_pdf_full_shape():
    client = FakeClient(
        [
            json.dumps(
                {
                    "authors": ["A. Author", "B. Author"],
                    "has_abstract": True,
                    "has_references": True,
                    "has_methodology": False,
                    "has_conclusion": True,
                    "level": "advanced",
                    "reasons": ["rigorous methodology"],
                    "topics": ["machine learning"],
                }
            )
        ]
    )
    out = analyze_pdf("text", client=client)
    assert out["authors"] == ["A. Author", "B. Author"]
    assert out["has_abstract"] is True
    assert out["has_methodology"] is False
    assert out["complexity"].level == "advanced"
    assert out["topics"] == ["machine learning"]


def test_analyze_pdf_authorless():
    client = FakeClient(
        [
            json.dumps(
                {
                    "authors": [],
                    "has_abstract": False,
                    "has_references": False,
                    "has_methodology": False,
                    "has_conclusion": False,
                    "level": "basic",
                    "reasons": [],
                    "topics": [],
                }
            )
        ]
    )
    out = analyze_pdf("text", client=client)
    assert out["authors"] == []
    assert out["complexity"].level == "basic"


def test_twice_invalid_json_raises():
    client = FakeClient(["nope", "still nope"])
    with pytest.raises(LlmInvalidOutput):
        classify("digest", client=client)
    assert client.calls == 2


def test_score_skills_valid():
    client = FakeClient(
        [
            json.dumps(
                {
                    "skill_scores": [
                        {"skill": "React", "score": 88},
                        {"skill": "PostgreSQL", "score": 40.6},
                    ]
                }
            )
        ]
    )
    out = score_skills("evidence", ["React", "PostgreSQL"], client=client)
    assert [(s.skill, s.score) for s in out] == [("React", 88), ("PostgreSQL", 41)]
    assert client.calls == 1


def test_score_skills_empty_claimed_skips_llm():
    client = FakeClient([])
    assert score_skills("evidence", [], client=client) == []
    assert score_skills("evidence", ["  ", 42], client=client) == []
    assert client.calls == 0


def test_score_skills_missing_skill_defaults_to_zero():
    # Model dropped "copywriting" → treated as no evidence (0), order preserved.
    client = FakeClient([json.dumps({"skill_scores": [{"skill": "react", "score": 70}]})])
    out = score_skills("evidence", ["React", "copywriting"], client=client)
    assert [(s.skill, s.score) for s in out] == [("React", 70), ("copywriting", 0)]


def test_score_skills_clamps_and_ignores_garbage_entries():
    client = FakeClient(
        [
            json.dumps(
                {
                    "skill_scores": [
                        {"skill": "go", "score": 250},
                        {"skill": "rust", "score": -5},
                        {"skill": 42, "score": 10},
                        "not-a-dict",
                        {"skill": "zig", "score": "NaN-ish"},
                    ]
                }
            )
        ]
    )
    out = score_skills("evidence", ["Go", "Rust", "Zig"], client=client)
    assert [(s.skill, s.score) for s in out] == [("Go", 100), ("Rust", 0), ("Zig", 0)]


def test_score_skills_caps_at_twenty():
    # ≤10 claimed + AI-detected extras — hard cap 20, first entries win.
    claimed = [f"skill{i}" for i in range(25)]
    client = FakeClient(
        [json.dumps({"skill_scores": [{"skill": s, "score": 50} for s in claimed[:20]]})]
    )
    out = score_skills("evidence", claimed, client=client)
    assert len(out) == 20
    assert out[0].skill == "skill0"


def test_score_skills_dedupes_case_insensitively_first_wins():
    # claimed ∪ detected union can repeat a skill across casings — one entry.
    client = FakeClient([json.dumps({"skill_scores": [{"skill": "react", "score": 90}]})])
    out = score_skills("evidence", ["React", "react", "REACT", "Go"], client=client)
    assert [(s.skill, s.score) for s in out] == [("React", 90), ("Go", 0)]


def test_score_skills_non_list_payload_raises():
    client = FakeClient(
        [json.dumps({"skill_scores": "nope"}), json.dumps({"skill_scores": {}})]
    )
    with pytest.raises(LlmInvalidOutput):
        score_skills("evidence", ["react"], client=client)
