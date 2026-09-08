"""GitHub source adapter (WS1). Everything here is ANONYMOUS access to public
URLs --- no PAT, no OAuth, no auth header, ever. Repo/owner metadata
comes from ~3 unauthenticated api.github.com GETs (60 req/h anonymous cap is
fine at V1 volume); commit author names/emails/dates/messages come from an
anonymous shallow `git clone` of the public https clone URL --- the only reliable
public source of commit emails, with no API rate cap."""
import os
import re
import shutil
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

import httpx

from ..config import settings
from .schemas import CommitAuthor, CommitLogEntry, GithubSource, OwnerInfo

API_BASE = "https://api.github.com"
RAW_BASE = "https://raw.githubusercontent.com"

# Manifest basenames worth surfacing to the LLM digest + completeness scoring.
MANIFEST_NAMES = {
    "package.json",
    "requirements.txt",
    "pyproject.toml",
    "go.mod",
    "cargo.toml",
    "pom.xml",
    "build.gradle",
    "build.gradle.kts",
    "gemfile",
    "composer.json",
    "dockerfile",
    "docker-compose.yml",
    "makefile",
    "cmakelists.txt",
}

_REPO_URL_RE = re.compile(
    r"^https?://(?:www\.)?github\.com/([A-Za-z0-9][A-Za-z0-9-]{0,38})/([A-Za-z0-9._-]{1,100}?)(?:\.git)?/?(?:[?#].*)?$"
)

MAX_COMMIT_MSG_CHARS = 120


class InvalidRepoUrl(Exception):
    """Not a github.com repository URL."""


class RepoNotAccessible(Exception):
    """404 / 403 (private or gone) from the public API."""


class GithubRateLimited(Exception):
    """Anonymous api.github.com rate limit hit --- caller returns 429 (Nest retries)."""


def parse_repo_url(url: str) -> tuple[str, str]:
    m = _REPO_URL_RE.match(url.strip())
    if not m:
        raise InvalidRepoUrl()
    return m.group(1), m.group(2)


def _raise_for_github(resp: httpx.Response) -> None:
    if resp.status_code in (404, 451):
        raise RepoNotAccessible()
    if resp.status_code == 429:
        raise GithubRateLimited()
    if resp.status_code == 403:
        # Anonymous rate-limit 403s carry X-RateLimit-Remaining: 0; a plain 403
        # is a private/blocked repo.
        if resp.headers.get("x-ratelimit-remaining") == "0":
            raise GithubRateLimited()
        raise RepoNotAccessible()


async def fetch_public_metadata(owner: str, repo: str) -> tuple[dict, dict[str, int], OwnerInfo, str]:
    """Anonymous GETs of public JSON/raw endpoints. Returns (repo_json,
    languages, owner_info, readme_text) --- readme truncated to MAX_TEXT_CHARS."""
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "hatch-ai-service"}
    async with httpx.AsyncClient(timeout=settings.http_timeout_s, headers=headers) as client:
        repo_resp = await client.get(f"{API_BASE}/repos/{owner}/{repo}")
        _raise_for_github(repo_resp)
        if repo_resp.status_code != 200:
            raise RepoNotAccessible()
        repo_json = repo_resp.json()

        languages: dict[str, int] = {}
        lang_resp = await client.get(f"{API_BASE}/repos/{owner}/{repo}/languages")
        if lang_resp.status_code == 200 and isinstance(lang_resp.json(), dict):
            languages = {k: int(v) for k, v in lang_resp.json().items()}

        owner_info = OwnerInfo()
        user_resp = await client.get(f"{API_BASE}/users/{owner}")
        if user_resp.status_code == 200:
            u = user_resp.json()
            owner_info = OwnerInfo(
                display_name=u.get("name"), public_email=u.get("email")
            )

        default_branch = repo_json.get("default_branch") or "main"
        readme_text = ""
        try:
            readme_resp = await client.get(
                f"{RAW_BASE}/{owner}/{repo}/{default_branch}/README.md",
                follow_redirects=True,
            )
            if readme_resp.status_code == 200:
                readme_text = readme_resp.text[: settings.max_text_chars]
        except httpx.HTTPError:
            pass

    return repo_json, languages, owner_info, readme_text


def clone_commit_data(
    clone_url: str,
) -> tuple[list[CommitAuthor], list[CommitLogEntry], list[str]] | None:
    """Anonymous shallow bare clone -> (authors, commit_log, manifests).
    Returns None on any breach of the time/size caps or git failure --- the
    caller falls back to metadata-only verification (Appendix B)."""
    tmp = tempfile.mkdtemp(prefix="vinden-clone-")
    dest = str(Path(tmp) / "repo.git")
    try:
        proc = subprocess.run(
            [
                "git",
                "clone",
                "--bare",
                f"--depth={settings.clone_depth}",
                "--filter=blob:none",
                clone_url,
                dest,
            ],
            capture_output=True,
            timeout=settings.clone_timeout_s,
            env={**os.environ, "GIT_TERMINAL_PROMPT": "0"},
        )
        if proc.returncode != 0:
            return None

        # Size cap: a bare blob-less clone of anything sane is tiny; breach -> bail.
        if _dir_size_mb(dest) > settings.clone_max_mb:
            return None

        log = subprocess.run(
            ["git", "--git-dir", dest, "log", "--format=%an%x09%ae%x09%aI%x09%s"],
            capture_output=True,
            timeout=settings.clone_timeout_s,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if log.returncode != 0:
            return None

        author_counts: Counter[tuple[str, str]] = Counter()
        commit_log: list[CommitLogEntry] = []
        for line in log.stdout.splitlines():
            parts = line.split("\t", 3)
            if len(parts) < 4:
                continue
            name, email, date, message = parts
            author_counts[(name.strip(), email.strip().lower())] += 1
            commit_log.append(
                CommitLogEntry(date=date.strip(), message=message.strip()[:MAX_COMMIT_MSG_CHARS])
            )

        authors = [
            CommitAuthor(name=name, email=email, commits=count)
            for (name, email), count in author_counts.most_common()
        ]

        manifests: list[str] = []
        tree = subprocess.run(
            ["git", "--git-dir", dest, "ls-tree", "-r", "--name-only", "HEAD"],
            capture_output=True,
            timeout=settings.clone_timeout_s,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if tree.returncode == 0:
            seen: set[str] = set()
            for path in tree.stdout.splitlines():
                base = path.rsplit("/", 1)[-1].lower()
                if base in MANIFEST_NAMES and base not in seen:
                    seen.add(base)
                    manifests.append(path.rsplit("/", 1)[-1])
        return authors, commit_log, manifests
    except (subprocess.TimeoutExpired, OSError):
        return None
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def build_source(
    repo_json: dict,
    languages: dict[str, int],
    owner_info: OwnerInfo,
    readme_present: bool,
    clone_result: tuple[list[CommitAuthor], list[CommitLogEntry], list[str]] | None,
) -> GithubSource:
    license_obj = repo_json.get("license") or {}
    authors, commit_log, manifests = clone_result or ([], [], [])
    return GithubSource(
        exists=True,
        is_fork=bool(repo_json.get("fork")),
        archived=bool(repo_json.get("archived")),
        created_at=repo_json.get("created_at"),
        pushed_at=repo_json.get("pushed_at"),
        stars=int(repo_json.get("stargazers_count") or 0),
        homepage=repo_json.get("homepage") or None,
        license=(license_obj.get("spdx_id") or license_obj.get("key")) if isinstance(license_obj, dict) else None,
        default_branch=repo_json.get("default_branch") or "main",
        owner=owner_info,
        readme_present=readme_present,
        manifests=manifests,
        languages=languages,
        commit_count_sampled=len(commit_log),
        commit_authors=authors,
        commit_log=commit_log,
        clone_ok=clone_result is not None,
    )


def _dir_size_mb(path: str) -> float:
    total = 0
    for p in Path(path).rglob("*"):
        try:
            if p.is_file():
                total += p.stat().st_size
        except OSError:
            continue
    return total / (1024 * 1024)
