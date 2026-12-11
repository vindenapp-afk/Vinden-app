from typing import Literal

from pydantic import BaseModel, Field

FOCUS = ("technical_understanding", "ownership", "problem_solving")
Focus = Literal["technical_understanding", "ownership", "problem_solving"]


class InterviewEvidence(BaseModel):
    """What the verification found about the submitted project (no PII)."""

    title: str = ""
    summary: str | None = None
    repo: str | None = None
    commit_sha: str | None = None
    languages: list[str] = []
    technologies: list[str] = []
    complexity_reasons: list[str] = []
    commit_messages: list[str] = []
    claimed_skills: list[str] = []


class InterviewQuestion(BaseModel):
    text: str
    focus: Focus


class QA(BaseModel):
    question: str
    answer: str


class Usage(BaseModel):
    kind: Literal["stt", "llm", "tts"]
    provider: str
    units: float
    unit: Literal["seconds", "tokens", "chars"]


class InterviewStartRequest(BaseModel):
    evidence: InterviewEvidence
    role_family: str = Field(max_length=20)


class InterviewStartResponse(BaseModel):
    question: InterviewQuestion
    usage: list[Usage]


class TurnEvaluation(BaseModel):
    # None = the model gave no usable score for this answer ("not scored").
    technical_understanding: int | None = Field(default=None, ge=0, le=100)
    ownership: int | None = Field(default=None, ge=0, le=100)
    communication: int | None = Field(default=None, ge=0, le=100)
    strengths: list[str] = []
    gaps: list[str] = []
    summary: str = ""


class InterviewTurnRequest(BaseModel):
    evidence: InterviewEvidence
    role_family: str = Field(max_length=20)
    history: list[QA] = []
    question: InterviewQuestion
    # Text mode: the candidate's typed answer. Voice mode (later): audio is
    # transcribed by the STT chain first; the transcript is what gets judged.
    answer_text: str = Field(max_length=4000)
    want_next: bool = True


class InterviewTurnResponse(BaseModel):
    transcript: str
    evaluation: TurnEvaluation
    next_question: InterviewQuestion | None
    usage: list[Usage]
