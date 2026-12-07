"""Code sampling for skill-evidence scoring (vinden). Downloads a size-capped
tar.gz snapshot of the repo's default branch from codeload.github.com
(anonymous, NOT api.github.com --- no 60/h rate cap), picks the most
skill-relevant text files, and renders a bounded CODE SAMPLE section that rides
into the analysis + scoring prompts. This is what lets conceptual claims like
"backend engineering" or "caching" be judged from the actual codebase instead
of just the README. Best-effort by design: any failure returns an empty
section and verification proceeds metadata-only."""
import io
import tarfile
from urllib.parse import quote

import httpx

from ..config import settings
from .github_adapter import MANIFEST_NAMES

TARBALL_TIMEOUT_S = 60

# Prompt-size caps --- the section must stay well inside the 70b context.
MAX_SAMPLED_FILES = 20
FILE_EXCERPT_CHARS = 2500
TOTAL_CODE_CHARS = 30000
TREE_LIST_MAX = 200
MEMBER_MAX_BYTES = 200 * 1024  # bigger single files are bundles/vendored blobs
GREP_LINES_PER_SKILL = 8
GREP_LINE_CHARS = 160

SOURCE_EXTS = {
    ".py", ".js", ".ts", ".tsx", ".jsx", ".mjs", ".cjs", ".go", ".rs", ".java",
    ".kt", ".rb", ".php", ".cs", ".cpp", ".cc", ".c", ".h", ".hpp", ".swift",
    ".scala", ".sql", ".sh", ".yml", ".yaml", ".toml", ".json", ".proto",
    ".graphql", ".prisma", ".tf", ".vue", ".svelte", ".dart", ".ex", ".exs",
    ".r", ".jl", ".lua", ".zig",
}
SKIP_DIR_TOKENS = {
    "node_modules", "vendor", "dist", "build", ".git", "__pycache__",
    "coverage", ".next", "target", "out", ".venv", "venv", "third_party",
}
SKIP_BASENAMES = {
    "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "poetry.lock",
    "cargo.lock", "composer.lock", "gemfile.lock", "uv.lock",
}
ENTRY_STEMS = {"main", "index", "app", "server", "cli", "application"}

# Dropped when deriving search terms from a claimed skill --- "backend
# engineering" should match on "backend", not on "engineering".
TERM_STOPWORDS = {
    "engineering", "engineer", "development", "developer", "developing",
    "design", "designing", "programming", "skills", "basics", "using",
    "with", "and", "of", "the", "advanced",
}


def skill_terms(claimed: list[str]) -> set[str]:
    """Search tokens for a claimed-skill list. Suffix-stripped variants are
    included so "caching" also matches "cache"/"cached"."""
    terms: set[str] = set()
    for skill in claimed:
        if not isinstance(skill, str):
            continue
        for word in skill.lower().split():
            word = word.strip(".,;:()[]\"'")
            if len(word) < 3 or word in TERM_STOPWORDS:
                continue
            terms.add(word)
            if word.endswith("ing") and len(word) > 5:
                terms.add(word[:-3])
            elif word.endswith("s") and len(word) > 4:
                terms.add(word[:-1])
    return terms


def _score_path(path: str, terms: set[str]) -> int:
    """Relevance of one repo file for the sample. <0 => never include."""
    p = path.lower()
    segments = p.split("/")
    base = segments[-1]
    if any(seg in SKIP_DIR_TOKENS for seg in segments[:-1]):
        return -1
    if base in SKIP_BASENAMES or ".min." in base:
        return -1

    dot = base.rfind(".")
    ext = base[dot:] if dot > 0 else ""
    stem = base[:dot] if dot > 0 else base

    score = 0
    if base in MANIFEST_NAMES:
        score += 50
    if stem in ENTRY_STEMS:
        score += 30
    if any(t in p for t in terms):
        score += 40
    if ext in SOURCE_EXTS:
        score += 20
    elif score == 0:
        return -1  # not a manifest, no skill match, unknown extension
    # Prefer shallow paths --- top-level structure over deeply nested leaves.
    return score - (len(segments) - 1)


async def fetch_code_sample(
    owner: str, repo: str, branch: str, claimed_skills: list[str], token: str | None = None
) -> tuple[str, list[str]]:
    """(code_section, files_sampled) --- ("" , []) on any failure. `branch` may
    be a commit SHA; with a token the snapshot comes through the API (private
    repos too)."""
    try:
        data = await _download_tarball(owner, repo, branch, token)
        if data is None:
            return "", []
        return build_code_sample(data, claimed_skills)
    except Exception:  # noqa: BLE001 --- enrichment only, never fail the verify
        return "", []


async def _download_tarball(owner: str, repo: str, branch: str, token: str | None = None) -> bytes | None:
    headers = {"User-Agent": "hatch-ai-service"}
    if token:
        # The API answers with a redirect to a short-lived codeload URL; httpx
        # drops the Authorization header when the redirect changes host.
        url = f"https://api.github.com/repos/{quote(owner)}/{quote(repo)}/tarball/{quote(branch)}"
        headers["Authorization"] = f"Bearer {token}"
    else:
        url = f"https://codeload.github.com/{quote(owner)}/{quote(repo)}/tar.gz/{quote(branch)}"
    max_bytes = settings.code_tarball_max_mb * 1024 * 1024
    async with httpx.AsyncClient(timeout=TARBALL_TIMEOUT_S, headers=headers) as client:
        async with client.stream("GET", url, follow_redirects=True) as resp:
            if resp.status_code != 200:
                return None
            chunks = bytearray()
            async for chunk in resp.aiter_bytes():
                chunks.extend(chunk)
                if len(chunks) > max_bytes:
                    return None  # repo snapshot too large --- skip the sample
            return bytes(chunks)


def build_code_sample(tar_bytes: bytes, claimed_skills: list[str]) -> tuple[str, list[str]]:
    """Pure part (unit-testable without network): tarball bytes -> prompt section."""
    tf = tarfile.open(fileobj=io.BytesIO(tar_bytes), mode="r:gz")
    by_path: dict[str, tarfile.TarInfo] = {}
    for member in tf.getmembers():
        # codeload prefixes every member with "<repo>-<branch>/" --- strip it.
        if not member.isfile() or "/" not in member.name:
            continue
        by_path[member.name.split("/", 1)[1]] = member
    if not by_path:
        return "", []

    terms = skill_terms(claimed_skills)
    ranked = sorted(
        ((s, p) for p in by_path if (s := _score_path(p, terms)) >= 0),
        key=lambda t: (-t[0], t[1]),
    )

    files: dict[str, str] = {}
    total = 0
    for _score, path in ranked:
        if len(files) >= MAX_SAMPLED_FILES or total >= TOTAL_CODE_CHARS:
            break
        member = by_path[path]
        if member.size > MEMBER_MAX_BYTES:
            continue
        fh = tf.extractfile(member)
        if fh is None:
            continue
        raw = fh.read()
        if b"\0" in raw[:2048]:
            continue  # binary
        text = raw.decode("utf-8", errors="replace")[:FILE_EXCERPT_CHARS]
        files[path] = text
        total += len(text)

    if not files:
        return "", []

    tree = sorted(by_path)[:TREE_LIST_MAX]
    parts = ["CODE SAMPLE (repository snapshot at HEAD):", "FILE TREE (partial):"]
    parts.extend(f"  {p}" for p in tree)
    for path, text in files.items():
        parts.append(f"--- FILE: {path} ---")
        parts.append(text)

    grep = _skill_grep(files, claimed_skills)
    if grep:
        parts.append("SKILL MENTION MATCHES (claimed skill -> code lines):")
        parts.extend(grep)

    return "\n".join(parts), list(files)


def _skill_grep(files: dict[str, str], claimed_skills: list[str]) -> list[str]:
    """For each claimed skill, up to GREP_LINES_PER_SKILL sampled-file lines
    containing one of its terms --- direct pointers for the scoring model."""
    out: list[str] = []
    for skill in claimed_skills:
        if not isinstance(skill, str) or not skill.strip():
            continue
        terms = skill_terms([skill])
        if not terms:
            continue
        hits: list[str] = []
        for path, text in files.items():
            for line in text.splitlines():
                low = line.lower()
                if any(t in low for t in terms) and line.strip():
                    hits.append(f"  {path}: {line.strip()[:GREP_LINE_CHARS]}")
                    if len(hits) >= GREP_LINES_PER_SKILL:
                        break
            if len(hits) >= GREP_LINES_PER_SKILL:
                break
        if hits:
            out.append(f"{skill}:")
            out.extend(hits)
    return out
