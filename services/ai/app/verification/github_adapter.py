"""GitHub source adapter (WS1).

Two modes:
- Legacy (no token): ANONYMOUS access to public URLs. Repo/owner metadata comes
  from ~3 unauthenticated api.github.com GETs (60 req/h anonymous cap); commit
  authors/dates/messages come from an anonymous shallow `git clone`.
- Submission (token + ref): the author's GitHub App user token reads the repo
  (private ones too) at exactly the locked commit. The token travels only in
  request headers and in git's environment (never argv, never a URL), is not
  stored, and never appears in logs or errors.
"""
import base64
import os
import re
import shutil
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

import httpx

from ..config import settings
from .schemas import CommitAccount, CommitAuthor, CommitLogEntry, GithubSource, OwnerInfo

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


class GithubTokenRejected(Exception):
    """The author's token was rejected (401): revoked, expired or app uninstalled."""


class CommitNotFound(Exception):
    """The locked commit is not in the repository (force-pushed away or wrong repo)."""


SHA_RE = re.compile(r"^[0-9a-f]{40}$")


def _api_headers(token: str | None) -> dict[str, str]:
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "hatch-ai-service"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
        headers["X-GitHub-Api-Version"] = "2022-11-28"
    return headers


def _git_auth_env(token: str | None) -> dict[str, str]:
    """git config through the environment (git >= 2.31), so the token is never
    on a command line. Scoped to https://github.com/ only."""
    if not token:
        return {}
    basic = base64.b64encode(f"x-access-token:{token}".encode()).decode()
    return {
        "GIT_CONFIG_COUNT": "1",
        "GIT_CONFIG_KEY_0": "http.https://github.com/.extraheader",
        "GIT_CONFIG_VALUE_0": f"AUTHORIZATION: basic {basic}",
    }


def parse_repo_url(url: str) -> tuple[str, str]:
    m = _REPO_URL_RE.match(url.strip())
    if not m:
        raise InvalidRepoUrl()
    return m.group(1), m.group(2)


def _raise_for_github(resp: httpx.Response) -> None:
    if resp.status_code == 401:
        raise GithubTokenRejected()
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


async def fetch_public_metadata(
    owner: str, repo: str, token: str | None = None, ref: str | None = None
) -> tuple[dict, dict[str, int], OwnerInfo, str]:
    """GETs of repo JSON, languages, owner and README. Returns (repo_json,
    languages, owner_info, readme_text) --- readme truncated to MAX_TEXT_CHARS.
    With a token the calls are authenticated; with a ref the commit must exist
    and the README is read at that commit."""
    async with httpx.AsyncClient(timeout=settings.http_timeout_s, headers=_api_headers(token)) as client:
        repo_resp = await client.get(f"{API_BASE}/repos/{owner}/{repo}")
        _raise_for_github(repo_resp)
        if repo_resp.status_code != 200:
            raise RepoNotAccessible()
        repo_json = repo_resp.json()

        if ref:
            commit_resp = await client.get(f"{API_BASE}/repos/{owner}/{repo}/commits/{ref}")
            if commit_resp.status_code in (404, 422):
                raise CommitNotFound()
            _raise_for_github(commit_resp)
            if commit_resp.status_code != 200:
                raise RepoNotAccessible()

        languages: dict[str, int] = {}
        lang_resp = await client.get(f"{API_BASE}/repos/{owner}/{repo}/languages")
        if lang_resp.status_code == 200 and isinstance(lang_resp.json(), dict):
            languages = {k: int(v) for k, v in lang_resp.json().items()}

        owner_login = (repo_json.get("owner") or {}).get("login")
        owner_info = OwnerInfo(login=owner_login)
        user_resp = await client.get(f"{API_BASE}/users/{owner}")
        if user_resp.status_code == 200:
            u = user_resp.json()
            owner_info = OwnerInfo(
                display_name=u.get("name"), public_email=u.get("email"), login=owner_login
            )

        default_branch = repo_json.get("default_branch") or "main"
        readme_text = ""
        try:
            if token:
                # Contents API: works for private repos and at a given commit.
                readme_resp = await client.get(
                    f"{API_BASE}/repos/{owner}/{repo}/readme",
                    params={"ref": ref} if ref else None,
                    headers={"Accept": "application/vnd.github.raw"},
                )
            else:
                readme_resp = await client.get(
                    f"{RAW_BASE}/{owner}/{repo}/{default_branch}/README.md",
                    follow_redirects=True,
                )
            if readme_resp.status_code == 200:
                readme_text = readme_resp.text[: settings.max_text_chars]
        except httpx.HTTPError:
            pass

    return repo_json, languages, owner_info, readme_text


COMMIT_ACCOUNTS_PAGE = 100


async def fetch_commit_accounts(
    owner: str, repo: str, rev: str, token: str | None = None
) -> tuple[list[CommitAccount], int]:
    """GitHub accounts linked to the latest commits up to `rev` (one page of
    the commits API), with the page size. GitHub links a commit to an account
    by a verified email, so the commit writer cannot forge it. Best-effort:
    any failure gives ([], 0) and the ownership account check stays unmatched."""
    try:
        async with httpx.AsyncClient(
            timeout=settings.http_timeout_s, headers=_api_headers(token)
        ) as client:
            resp = await client.get(
                f"{API_BASE}/repos/{owner}/{repo}/commits",
                params={"sha": rev, "per_page": COMMIT_ACCOUNTS_PAGE},
            )
        if resp.status_code != 200 or not isinstance(resp.json(), list):
            return [], 0
        commits = resp.json()
    except (httpx.HTTPError, ValueError):
        return [], 0
    counts: Counter[str] = Counter()
    for c in commits:
        author = c.get("author") if isinstance(c, dict) else None
        login = author.get("login") if isinstance(author, dict) else None
        if isinstance(login, str) and login:
            counts[login] += 1
    accounts = [CommitAccount(login=login, commits=n) for login, n in counts.most_common()]
    return accounts, len(commits)


def clone_commit_data(
    clone_url: str, token: str | None = None, ref: str | None = None
) -> tuple[list[CommitAuthor], list[CommitLogEntry], list[str]] | None:
    """Shallow bare clone -> (authors, commit_log, manifests).
    Without a ref: the default branch head (legacy). With a ref: only history
    up to that commit, so later pushes never change the evidence.
    Returns None on any breach of the time/size caps or git failure --- the
    caller falls back to metadata-only verification (Appendix B)."""
    tmp = tempfile.mkdtemp(prefix="vinden-clone-")
    dest = str(Path(tmp) / "repo.git")
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", **_git_auth_env(token)}
    rev = "HEAD"
    try:
        if ref:
            # GitHub serves a fetch of a reachable commit by SHA.
            steps = [
                ["git", "init", "--bare", "--quiet", dest],
                [
                    "git", "--git-dir", dest, "fetch", "--quiet",
                    f"--depth={settings.clone_depth}", "--filter=blob:none",
                    clone_url, ref,
                ],
            ]
            rev = ref
        else:
            steps = [[
                "git", "clone", "--bare", f"--depth={settings.clone_depth}",
                "--filter=blob:none", clone_url, dest,
            ]]
        for cmd in steps:
            proc = subprocess.run(
                cmd, capture_output=True, timeout=settings.clone_timeout_s, env=env
            )
            if proc.returncode != 0:
                return None

        # Size cap: a bare blob-less clone of anything sane is tiny; breach -> bail.
        if _dir_size_mb(dest) > settings.clone_max_mb:
            return None

        log = subprocess.run(
            ["git", "--git-dir", dest, "log", "--format=%an%x09%ae%x09%aI%x09%s", rev],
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
            ["git", "--git-dir", dest, "ls-tree", "-r", "--name-only", rev],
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
    commit_sha: str | None = None,
    commit_accounts: tuple[list[CommitAccount], int] = ([], 0),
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
        commit_accounts=commit_accounts[0],
        commit_accounts_sampled=commit_accounts[1],
        clone_ok=clone_result is not None,
        commit_sha=commit_sha,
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
