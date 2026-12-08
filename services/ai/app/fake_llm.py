"""Deterministic, offline LLM stand-in for local and E2E runs (LLM_PROVIDER=fake).

It presents the same Groq-shaped surface as the real clients
(`client.chat.completions.create(...)` -> `choices[0].message.content` + `usage`),
so every call site, parser and validation ladder runs unchanged. Only the
model's answer is simulated. Everything around it stays real: PDF download and
pypdf extraction here, scoring, the publish gate and notifications in Nest.

The answer is derived from the input text with plain rules, so the same
document always gets the same answer and the outcome follows the document:

  byline authors  lines like "Author: Ada Lovelace" / "By: ..." / "Authors: A, B"
  structure       headings Abstract / Methodology (or Method) / References / Conclusion
  complexity      advanced: methodology + references; intermediate: any 2 sections
  topics          words from a fixed vocabulary found in the text
  skill scores    80 when the claimed skill appears in the evidence, else 10

Guard rails:
  - config.Settings refuses LLM_PROVIDER=fake unless APP_ENV is development/test.
  - make_client() never falls back here from Groq or Bedrock.
  - An unrecognised prompt raises instead of inventing an answer.
  - Logs carry the operation and input length only, never document text.
"""
from __future__ import annotations

import json
import logging
import re
from types import SimpleNamespace
from typing import Any

from .config import FAKE_MODEL_ID

logger = logging.getLogger("hatch.llm.fake")

VOCABULARY = [
    "TypeScript", "JavaScript", "Python", "PostgreSQL", "Postgres", "Redis", "NestJS",
    "Node.js", "React", "Prisma", "BullMQ", "Docker", "Kubernetes", "AWS", "SQL",
    "GraphQL", "Machine Learning", "Data Analysis", "Statistics", "Figma", "UI/UX",
    "Marketing", "Finance", "Research",
]
_SECTIONS = {
    "has_abstract": re.compile(r"\babstract\b", re.I),
    "has_methodology": re.compile(r"\bmethod(?:ology|s)?\b", re.I),
    "has_references": re.compile(r"\b(?:references|bibliography)\b", re.I),
    "has_conclusion": re.compile(r"\bconclusions?\b", re.I),
}
_AUTHOR_LINE = re.compile(r"^\s*(?:authors?|by)\s*[:\-]\s*(.+?)\s*$", re.I | re.M)


class FakeProviderError(Exception):
    """The fake was asked something it does not know how to answer."""


def _vocab_hits(text: str) -> list[str]:
    out: list[str] = []
    for word in VOCABULARY:
        if re.search(r"(?<![\w])" + re.escape(word) + r"(?![\w])", text, re.I):
            out.append(word)
    return out


def _authors(text: str) -> list[str]:
    names: list[str] = []
    for m in _AUTHOR_LINE.finditer(text):
        for part in re.split(r",|\band\b|;", m.group(1)):
            name = part.strip()
            if name and name not in names:
                names.append(name)
    return names[:10]


def _sections(text: str) -> dict[str, bool]:
    return {key: bool(rx.search(text)) for key, rx in _SECTIONS.items()}


def _level(flags: dict[str, bool]) -> str:
    if flags["has_methodology"] and flags["has_references"]:
        return "advanced"
    if sum(flags.values()) >= 2:
        return "intermediate"
    return "basic"


def _classify(user: str) -> dict:
    flags = _sections(user)
    if flags["has_abstract"] or flags["has_references"]:
        category = "Research Report"
    elif re.search(r"\b(?:repository|readme|languages|manifest)\b", user, re.I):
        category = "Software Project"
    else:
        category = "Other"
    return {"category": category, "confidence": 0.9}


def _analyze_pdf(user: str) -> dict:
    flags = _sections(user)
    present = [k.removeprefix("has_") for k, v in flags.items() if v]
    return {
        "authors": _authors(user),
        **flags,
        "level": _level(flags),
        "reasons": [f"{s} section present" for s in present] or ["no standard sections found"],
        "topics": _vocab_hits(user),
    }


def _analyze_github(user: str) -> dict:
    tech = _vocab_hits(user)
    return {
        "level": "intermediate" if len(tech) >= 2 else "basic",
        "reasons": [f"uses {t}" for t in tech[:5]] or ["small project"],
        "technologies": tech,
    }


def _score_skills(user: str) -> dict:
    evidence, sep, claimed_json = user.rpartition("CLAIMED SKILLS:")
    if not sep:
        raise FakeProviderError("score_skills prompt without CLAIMED SKILLS")
    claimed = json.loads(claimed_json.strip())
    scores = [
        {"skill": s, "score": 80 if re.search(re.escape(s), evidence, re.I) else 10}
        for s in claimed
        if isinstance(s, str)
    ]
    return {"skill_scores": scores}


def _resume(user: str) -> dict:
    return {
        "keywords": [k.lower() for k in _vocab_hits(user)][:10],
        "profile": {"role": None, "location": None, "years_experience": None},
    }


_FIRST_PERSON = re.compile(r"\b(I|we)\s+(built|wrote|designed|chose|decided|added|implemented|fixed|debugged|used)\b", re.I)


def _interview_question(user: str) -> dict:
    data = json.loads(user)
    ev = data.get("evidence", {})
    topic = (ev.get("technologies") or ev.get("languages") or ev.get("claimed_skills") or ["this project"])[0]
    repo = ev.get("repo") or ev.get("title") or "the project"
    return {
        "question": f"In {repo}, why did you use {topic}, and what would you change if it had to scale?",
        "focus": "technical_understanding",
    }


def _interview_turn(user: str) -> dict:
    """Scores follow the answer: specifics from the evidence -> understanding,
    first-person decisions -> ownership, length and sentences -> communication."""
    data = json.loads(user)
    answer = str(data.get("answer", ""))
    ev = data.get("evidence", {})
    terms = [t for t in (ev.get("technologies", []) + ev.get("languages", []) + ev.get("claimed_skills", [])) if t]
    hits = [t for t in terms if t.lower() in answer.lower()]
    words = len(answer.split())
    sentences = max(1, len(re.findall(r"[.!?]+", answer)))
    understanding = min(100, 20 + 25 * len(hits) + min(30, words // 4))
    ownership = min(100, 15 + 35 * len(_FIRST_PERSON.findall(answer)))
    communication = min(100, 20 + min(50, words // 3) + min(30, 10 * sentences))
    turn_no = len(data.get("history", [])) + 2
    nxt = None
    if data.get("want_next"):
        focus = ["ownership", "problem_solving", "technical_understanding"][turn_no % 3]
        nxt = {"question": f"Question {turn_no}: walk me through a bug or trade-off you handled in this project.", "focus": focus}
    return {
        "evaluation": {
            "technical_understanding": understanding,
            "ownership": ownership,
            "communication": communication,
            "strengths": [f"mentions {h}" for h in hits][:3],
            "gaps": [] if hits else ["no project specifics"],
            "summary": f"{words} words, {len(hits)} project terms",
        },
        "next_question": nxt,
    }


# System-prompt fingerprint -> (operation name, answer builder). The prompts are
# owned by verification/llm.py and resume/keywords.py; matching on a stable opening
# phrase keeps this file free of import cycles.
_OPERATIONS = [
    ("You are a work-classification engine", "classify", _classify),
    ("You are a document analyst", "analyze_pdf", _analyze_pdf),
    ("You are a software-complexity analyst", "analyze_github", _analyze_github),
    ("You are a skill-evidence scorer", "score_skills", _score_skills),
    ("You are a resume parsing engine", "resume_keywords", _resume),
    ("You are a technical interviewer", "interview_question", _interview_question),
    ("You are a technical interview evaluator", "interview_turn", _interview_turn),
]


class _Completions:
    def create(self, *, model: str, messages: list[dict[str, str]], **_ignored: Any):
        system = next((m["content"] for m in messages if m["role"] == "system"), "")
        user = next((m["content"] for m in messages if m["role"] == "user"), "")
        for prefix, operation, build in _OPERATIONS:
            if system.startswith(prefix):
                answer = build(user)
                break
        else:
            raise FakeProviderError("unrecognised prompt; the fake provider has no answer for it")
        logger.warning(
            "llm_fake provider=fake model=%s operation=%s input_chars=%d",
            FAKE_MODEL_ID,
            operation,
            len(user),
        )
        return SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(content=json.dumps(answer)),
                    finish_reason="stop",
                )
            ],
            usage=SimpleNamespace(prompt_tokens=0, completion_tokens=0, total_tokens=0),
        )


class FakeChatClient:
    """Groq-shaped facade that answers from rules, never from the network."""

    def __init__(self) -> None:
        logger.warning("LLM_PROVIDER=fake: answers are simulated (model %s)", FAKE_MODEL_ID)
        self.chat = SimpleNamespace(completions=_Completions())
