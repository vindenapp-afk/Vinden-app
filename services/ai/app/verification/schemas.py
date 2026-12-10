"""Request/response models for the verification endpoints. The response
shapes are the sidecar's contract with Nest's VerificationWorker --- raw public
evidence only; Nest owns ownership matching and all scoring."""
from pydantic import BaseModel, SecretStr


# ---- GitHub ----


class GithubVerifyRequest(BaseModel):
    repo_url: str
    # The work's user-claimed skill tags (work_skills). When present, each is
    # scored 0..100 against the evidence (per-skill scoring).
    claimed_skills: list[str] = []
    # One-time submission: the locked commit (40-hex SHA) and the author's
    # GitHub App user token, so private repositories can be read and the
    # evidence is exactly that commit. Both are validated in the route (not by
    # pydantic) so a validation error can never echo the token back. The token
    # is used for this request only: never stored, never logged.
    ref: str | None = None
    access_token: SecretStr | None = None


class OwnerInfo(BaseModel):
    display_name: str | None = None
    public_email: str | None = None
    # The repository owner's GitHub login (user or organization).
    login: str | None = None


class CommitAuthor(BaseModel):
    name: str
    email: str
    commits: int


class CommitAccount(BaseModel):
    """A GitHub account GitHub itself linked to sampled commits (by a verified
    email on that account). Unlike commit author names and emails, this cannot
    be set by whoever writes the commit."""

    login: str
    commits: int


class CommitLogEntry(BaseModel):
    """Per-sampled-commit date + first-line message --- what lets Nest
    score process/timeline with zero extra fetches."""

    date: str
    message: str


class GithubSource(BaseModel):
    exists: bool = True
    is_fork: bool
    archived: bool
    created_at: str | None = None
    pushed_at: str | None = None
    stars: int = 0
    homepage: str | None = None
    license: str | None = None
    default_branch: str = "main"
    owner: OwnerInfo
    readme_present: bool = False
    manifests: list[str] = []
    languages: dict[str, int] = {}
    commit_count_sampled: int = 0
    commit_authors: list[CommitAuthor] = []
    commit_log: list[CommitLogEntry] = []
    # GitHub accounts linked to the sampled commits (commits API), and how many
    # commits that sample held, linked or not.
    commit_accounts: list[CommitAccount] = []
    commit_accounts_sampled: int = 0
    # False -> clone breached caps; metadata-only fallback (Appendix B).
    clone_ok: bool = True
    # The commit the evidence was read at (one-time submissions); None for the
    # legacy anonymous path, which reads the default branch head.
    commit_sha: str | None = None


class Classification(BaseModel):
    category: str
    confidence: float


class Complexity(BaseModel):
    level: str  # basic | intermediate | advanced
    reasons: list[str] = []


class SkillScore(BaseModel):
    """How strongly the evidence supports one user-claimed skill (0..100)."""

    skill: str
    score: int


class ModelsUsed(BaseModel):
    fast: str
    analysis: str


class GithubVerifyResponse(BaseModel):
    source: GithubSource
    classification: Classification
    complexity: Complexity
    detected_technologies: list[str] = []
    skill_scores: list[SkillScore] = []
    # Repo files whose contents were fed to the analysis/scoring prompts
    # (code-sample transparency; empty when the tarball fetch was skipped).
    code_files_sampled: list[str] = []
    models: ModelsUsed


# ---- PDF ----


class PdfMeta(BaseModel):
    author: str | None = None
    title: str | None = None
    created: str | None = None
    modified: str | None = None
    page_count: int = 0


class PdfTextSignals(BaseModel):
    char_count: int = 0
    has_abstract: bool = False
    has_references: bool = False
    has_methodology: bool = False
    has_conclusion: bool = False


class PdfVerifyResponse(BaseModel):
    meta: PdfMeta
    text_signals: PdfTextSignals
    extracted_authors: list[str] = []
    classification: Classification
    complexity: Complexity
    detected_topics: list[str] = []
    skill_scores: list[SkillScore] = []
    models: ModelsUsed


# ---- Google Docs / Slides ----


class GdriveVerifyRequest(BaseModel):
    url: str  # docs.google.com/document|presentation/d/<id>/...
    claimed_skills: list[str] = []


class DriveMeta(BaseModel):
    """Drive API `files.get` result (platform API key, public files only).
    The strongest gdrive ownership evidence --- the actual file owner."""

    name: str | None = None
    created_time: str | None = None
    modified_time: str | None = None
    owner_display_name: str | None = None
    owner_email: str | None = None


class GdriveVerifyResponse(BaseModel):
    """PdfVerifyResponse-compatible (content rides the exported PDF through
    the same pipeline) + the Drive metadata layer on top."""

    kind: str  # document | presentation
    meta: PdfMeta
    text_signals: PdfTextSignals
    extracted_authors: list[str] = []
    classification: Classification
    complexity: Complexity
    detected_topics: list[str] = []
    skill_scores: list[SkillScore] = []
    drive: DriveMeta | None = None
    models: ModelsUsed


# ---- Medium ----


class MediumVerifyRequest(BaseModel):
    url: str  # medium.com/@handle/slug | handle.medium.com/slug | medium.com/pub/slug
    claimed_skills: list[str] = []


class MediumMeta(BaseModel):
    """Raw public post metadata. Which fields are populated depends on which
    channel survived Medium's anti-bot defenses --- `channel` says which, so a
    thin report is explainable rather than mysterious."""

    post_id: str | None = None
    title: str | None = None
    subtitle: str | None = None
    author_name: str | None = None
    author_handle: str | None = None
    author_url: str | None = None
    publication: str | None = None
    created_at: str | None = None
    updated_at: str | None = None
    tags: list[str] = []
    reading_time_minutes: float | None = None
    claps: int | None = None
    # Member-only story: body truncates to ~500 words. Vinden never tries to
    # get past this --- it just scores the thin evidence honestly.
    is_paywalled: bool = False
    word_count: int = 0
    # Anchors found in the article body --- Nest matches these against the other
    # URLs on the same work (the cross-source corroboration arm).
    outbound_links: list[str] = []
    channel: str = "json"  # json | html | rss


class MediumVerifyResponse(BaseModel):
    """PdfVerifyResponse-compatible (article text rides the same document LLM
    pipeline) + the Medium metadata layer on top --- the gdrive precedent."""

    medium: MediumMeta
    text_signals: PdfTextSignals
    extracted_authors: list[str] = []
    classification: Classification
    complexity: Complexity
    detected_topics: list[str] = []
    skill_scores: list[SkillScore] = []
    models: ModelsUsed


# ---- Dribbble ----


class DribbbleVerifyRequest(BaseModel):
    """Both URLs are required. The shot page is WAF-challenged (see
    `dribbble_adapter`), so the profile is what actually gets read --- and
    finding the shot in that profile's grid is what proves it is the user's."""

    shot_url: str  # dribbble.com/shots/{id}-{slug} | drbl.in/{token}
    profile_url: str  # dribbble.com/{username} | bare username
    claimed_skills: list[str] = []


class DribbbleShot(BaseModel):
    """The claimed shot. `listed_on_profile` is the load-bearing field: it is
    the difference between "this shot exists" and "this shot is theirs"."""

    id: str
    slug: str | None = None
    url: str
    title: str | None = None
    description: str | None = None
    tags: list[str] = []
    published_at: str | None = None
    listed_on_profile: bool = False
    # profile   -> read from the owner's shot grid (the normal case)
    # shot_page -> the WAF let us read the shot page itself (richer)
    channel: str = "profile"


class DribbbleProfile(BaseModel):
    """The claimed profile. `reached_end` distinguishes "we scanned their whole
    portfolio and the shot is not in it" (a real ownership denial) from "we ran
    out of page budget" (inconclusive) --- the two must never score alike."""

    username: str | None = None
    display_name: str | None = None
    profile_url: str
    bio: str | None = None
    twitter_handle: str | None = None
    shots_seen: int = 0
    pages_scanned: int = 0
    reached_end: bool = False


class DribbbleVerifyResponse(BaseModel):
    """PdfVerifyResponse-compatible (the shot's text rides the same document
    LLM pipeline) + the Dribbble layers on top."""

    shot: DribbbleShot
    profile: DribbbleProfile
    text_signals: PdfTextSignals
    extracted_authors: list[str] = []
    classification: Classification
    complexity: Complexity
    detected_topics: list[str] = []
    skill_scores: list[SkillScore] = []
    models: ModelsUsed
