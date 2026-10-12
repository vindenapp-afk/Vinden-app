"""Groq keyword extraction + validation ladder (WS8.4). Provider swap = this
file only. temperature=0 + JSON mode maximizes output stability; the validation
ladder means one flaky generation never fails the pipeline."""
import json

from groq import Groq  # type hints only; make_client() picks the provider
from ..llm_provider import make_client

import time

from ..config import settings
from ..usage import log_usage
from .schemas import ParsedProfile

SYSTEM_PROMPT = (
    "You are a resume parsing engine for a job-matching platform. "
    "From the resume text you are given, extract BOTH of the following. "
    "(A) keywords: exactly 10 keywords that best represent the candidate for "
    "matching against job requirements. Prioritize, in order: (1) concrete "
    "technical skills, tools and technologies; (2) the candidate's role/title "
    "domain; (3) certifications; (4) industry domains. Each keyword is 1-3 "
    "words; lowercase; no duplicates or near-duplicates; no soft skills "
    "(\"team player\"), no company names, no personal data (names, emails, "
    "phone numbers, addresses), no full sentences. "
    "(B) profile: the candidate's current or most recent job title as `role` "
    "(e.g. \"Senior Backend Engineer\", title case, no company name); their "
    "city and country as `location` (e.g. \"Bengaluru, India\"); and total "
    "professional years of experience as an integer `years_experience`, "
    "counting full-time work only, excluding internships and education. "
    "Use null for any profile field the resume does not clearly state — never "
    "guess. Respond with only a JSON object in exactly this shape, with no "
    "other text: "
    '{"keywords": ["...", "...", "...", "...", "...", "...", "...", "...", "...", "..."], '
    '"profile": {"role": "...", "location": "...", "years_experience": 0}}'
)

MIN_KEYWORDS = 3
MAX_KEYWORDS = 10
MAX_KEYWORD_LEN = 60
# Mirrors the backend's putPreferencesSchema field caps, so a suggestion can
# always be submitted as-is without tripping validation.
MAX_ROLE_LEN = 120
MAX_LOCATION_LEN = 120
MAX_YEARS = 60


class LlmInvalidOutput(Exception):
    """The model returned unparseable / too-few keywords twice."""


def _client():
    return make_client()


def _normalize(raw: list) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for k in raw:
        if not isinstance(k, str):
            continue
        n = k.strip().lower()
        if not n or len(n) > MAX_KEYWORD_LEN or n in seen:
            continue
        seen.add(n)
        out.append(n)
    return out[:MAX_KEYWORDS]


def _clean_str(value, max_len: int) -> str | None:
    """Trim a free-text profile field, or drop it. Never raises."""
    if not isinstance(value, str):
        return None
    s = " ".join(value.split())
    if not s or s.lower() in ("null", "none", "n/a", "unknown"):
        return None
    return s[:max_len]


def _clean_years(value) -> int | None:
    # Models emit "8", 8 and 8.0 interchangeably; accept all, reject nonsense.
    if isinstance(value, bool):
        return None
    try:
        n = int(float(value))
    except (TypeError, ValueError):
        return None
    return n if 0 <= n <= MAX_YEARS else None


def _parse_profile(data) -> ParsedProfile:
    """Profile extraction is best-effort — a bad field is dropped, never fatal."""
    raw = data.get("profile") if isinstance(data, dict) else None
    if not isinstance(raw, dict):
        return ParsedProfile()
    return ParsedProfile(
        role=_clean_str(raw.get("role"), MAX_ROLE_LEN),
        location=_clean_str(raw.get("location"), MAX_LOCATION_LEN),
        years_experience=_clean_years(raw.get("years_experience")),
    )


def _parse(content: str) -> list[str]:
    data = json.loads(content)
    kws = data.get("keywords") if isinstance(data, dict) else None
    if not isinstance(kws, list):
        raise ValueError("keywords not a list")
    return _normalize(kws)


def extract_keywords(text: str, client: Groq | None = None) -> list[str]:
    """Keywords only — kept for callers that don't need the structured profile."""
    return extract_resume(text, client=client)[0]


def extract_resume(
    text: str, client: Groq | None = None
) -> tuple[list[str], ParsedProfile]:
    """
    One LLM call returns both the matching keywords and the form-fill profile.

    Keywords gate success (the validation ladder retries on too few); the
    profile does not — a résumé with solid skills but no parseable job title
    still yields a usable parse, just with nothing to pre-fill.
    """
    client = client or _client()
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": f"RESUME TEXT:\n---\n{text}\n---"},
    ]

    for attempt in range(2):
        _started = time.monotonic()
        completion = client.chat.completions.create(
            model=settings.groq_model,
            temperature=0,
            max_tokens=settings.resume_max_output_tokens,
            response_format={"type": "json_object"},
            messages=messages,
        )
        log_usage("resume_keywords", settings.groq_model, completion, _started, attempt + 1)
        content = completion.choices[0].message.content or ""
        try:
            data = json.loads(content)
            keywords = _parse(content)
        except (json.JSONDecodeError, ValueError):
            data, keywords = None, []
        if len(keywords) >= MIN_KEYWORDS:
            return keywords, _parse_profile(data)
        # Retry once with a corrective nudge.
        messages.append({"role": "assistant", "content": content})
        messages.append(
            {
                "role": "user",
                "content": "Your previous response was invalid. Respond with only the JSON object.",
            }
        )

    raise LlmInvalidOutput()
