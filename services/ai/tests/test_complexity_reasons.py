"""Stage 4C / F1: complexity reasons have their own 200-character limit
(they are sentences); tags keep the 60-character MAX_ITEM_LEN."""
import io
import json
from types import SimpleNamespace

import pytest

from app.config import settings
from app.logging_setup import configure_logging
from app.main import app  # noqa: F401  imported first: it configures logging at import
from app.verification import llm

# Real gpt-oss-120b reasons for the strong PDF (validation run, 7 Nov):
# 130, 122 and 126 characters. All three were dropped before this fix.
REAL_REASONS = [
    "The document includes a clear abstract, methodology, results, and conclusion, indicating structured research beyond a simple note.",
    "It presents experimental load testing and performance measurement, which requires systematic approach but remains concise.",
    "The presence of references and technical details (PostgreSQL, TypeScript, NestJS, Prisma, BullMQ, Redis) shows moderate depth.",
]


# ---- F1: complexity reasons --------------------------------------------------

def test_a_130_character_reason_survives():
    assert len(REAL_REASONS[0]) == 130
    c = llm._parse_complexity({"level": "intermediate", "reasons": [REAL_REASONS[0]]})
    assert c.reasons == [REAL_REASONS[0]]


def test_multiple_real_reasons_survive_in_order():
    c = llm._parse_complexity({"level": "intermediate", "reasons": REAL_REASONS})
    assert c.level == "intermediate" and c.reasons == REAL_REASONS


def test_reasons_are_capped_in_count_and_deduplicated():
    raw = ["Same reason here.", "same   reason HERE.", *[f"Reason number {i}." for i in range(10)]]
    c = llm._parse_complexity({"level": "basic", "reasons": raw})
    assert c.reasons[0] == "Same reason here."
    assert len(c.reasons) == llm.MAX_REASONS
    assert "same   reason HERE." not in c.reasons


@pytest.mark.parametrize("raw", [None, "a string", 42, {"r": "x"}, [None, 3, {}, [], "", "   "]])
def test_malformed_or_empty_reasons_yield_nothing(raw):
    assert llm._parse_complexity({"level": "basic", "reasons": raw}).reasons == []


def test_mixed_list_keeps_only_valid_strings():
    c = llm._parse_complexity({"level": "basic", "reasons": [7, "  Uses a\nqueue  ", None, "Has tests."]})
    assert c.reasons == ["Uses a queue", "Has tests."]


def test_excessively_long_reason_is_shortened_visibly_not_dropped():
    long = "word " * 200  # 1000 characters
    buf = io.StringIO()
    configure_logging("INFO", stream=buf)
    try:
        c = llm._parse_complexity({"level": "advanced", "reasons": [long, REAL_REASONS[1]]})
    finally:
        configure_logging(settings.log_level)
    first = c.reasons[0]
    assert len(first) <= llm.MAX_REASON_LEN and first.endswith("…")
    assert first.startswith("word word") and not first[:-1].endswith(" ")
    assert c.reasons[1] == REAL_REASONS[1]
    out = buf.getvalue()
    assert "llm_reasons_shortened count=1 limit=200" in out and "word word" not in out


def test_reason_at_the_limit_is_kept_whole():
    exact = "x" * llm.MAX_REASON_LEN
    assert llm._parse_complexity({"level": "basic", "reasons": [exact]}).reasons == [exact]


def test_a_long_unbroken_token_is_cut_at_the_limit():
    s = llm._shorten("y" * 500, llm.MAX_REASON_LEN)
    assert len(s) == llm.MAX_REASON_LEN and s.endswith("…")


def test_tags_keep_the_60_character_limit():
    assert llm.MAX_ITEM_LEN == 60
    tag60, tag61 = "t" * 60, "t" * 61
    assert llm._clean_str_list([tag60, tag61, "PostgreSQL"]) == [tag60, "PostgreSQL"]


def stub_client(answer: dict):
    completion = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(answer)), finish_reason="stop")],
        usage=None,
    )
    return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=lambda **_: completion)))


def test_analyze_pdf_keeps_reasons_but_drops_long_topics_and_authors():
    answer = {
        "level": "intermediate",
        "reasons": REAL_REASONS,
        "topics": ["PostgreSQL", "a topic that is far too long to be a tag and goes past sixty chars"],
        "authors": ["Wren Tester", "An Author Name That Is Much Too Long To Be A Real Byline Here"],
        "has_abstract": True, "has_references": True, "has_methodology": True, "has_conclusion": True,
    }
    out = llm.analyze_pdf("doc", client=stub_client(answer))
    assert out["complexity"].reasons == REAL_REASONS
    assert out["topics"] == ["PostgreSQL"]
    assert out["authors"] == ["Wren Tester"]


def test_analyze_github_keeps_reasons_and_technology_limit():
    answer = {"level": "advanced", "reasons": REAL_REASONS[:2], "technologies": ["TypeScript", "z" * 61]}
    complexity, tech = llm.analyze_github("digest", client=stub_client(answer))
    assert complexity.reasons == REAL_REASONS[:2]
    assert tech == ["TypeScript"]
