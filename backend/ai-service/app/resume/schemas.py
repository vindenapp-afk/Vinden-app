"""Request/response models for the resume-parse endpoint."""
from pydantic import BaseModel, HttpUrl


class ParseRequest(BaseModel):
    file_url: HttpUrl
    content_type: str


class ParsedProfile(BaseModel):
    """Best-effort structured fields used to pre-fill the Job Preferences form.

    Every field is optional on purpose: a résumé that yields good keywords but
    no clean job title must still parse. The client treats these as SUGGESTIONS
    the user can overwrite, never as authoritative.
    """

    role: str | None = None
    location: str | None = None
    years_experience: int | None = None


class ParseResponse(BaseModel):
    keywords: list[str]
    profile: ParsedProfile = ParsedProfile()
    model: str


class KeywordsPayload(BaseModel):
    """The exact shape the LLM is instructed to return."""

    keywords: list[str]
