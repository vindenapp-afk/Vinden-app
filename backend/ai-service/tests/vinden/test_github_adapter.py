"""Adapter tests. Clone tests run against tiny LOCAL fixture repos created with
`git init` in tmp dirs (file:// URLs) --- no network anywhere."""
import subprocess
from pathlib import Path

import pytest

from app.config import settings
from app.vinden.github_adapter import (
    InvalidRepoUrl,
    clone_commit_data,
    parse_repo_url,
)


# ---- URL parsing ----


@pytest.mark.parametrize(
    "url,expected",
    [
        ("https://github.com/octocat/hello-world", ("octocat", "hello-world")),
        ("https://github.com/octocat/hello-world.git", ("octocat", "hello-world")),
        ("https://github.com/octocat/hello-world/", ("octocat", "hello-world")),
        ("https://www.github.com/octocat/hello.world", ("octocat", "hello.world")),
        ("http://github.com/a/b?tab=readme", ("a", "b")),
    ],
)
def test_parse_repo_url_valid(url, expected):
    assert parse_repo_url(url) == expected


@pytest.mark.parametrize(
    "url",
    [
        "https://gitlab.com/owner/repo",
        "https://github.com/owner",
        "https://github.com/owner/repo/tree/main/src",
        "not a url",
        "https://github.com.evil.com/owner/repo",
        "",
    ],
)
def test_parse_repo_url_invalid(url):
    with pytest.raises(InvalidRepoUrl):
        parse_repo_url(url)


# ---- Clone fixtures ----


def _git(cwd: Path, *args: str, env_extra: dict | None = None) -> None:
    import os

    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    if env_extra:
        env.update(env_extra)
    subprocess.run(
        ["git", *args], cwd=str(cwd), check=True, capture_output=True, env=env
    )


def _make_repo(tmp_path: Path, commits: list[tuple[str, str, str, str]]) -> str:
    """Create a local repo with (author_name, author_email, date_iso, message)
    commits. Returns a file:// clone URL."""
    repo = tmp_path / "fixture-repo"
    repo.mkdir()
    _git(repo, "init", "-b", "main")
    _git(repo, "config", "user.name", "placeholder")
    _git(repo, "config", "user.email", "placeholder@example.com")
    for i, (name, email, date, message) in enumerate(commits):
        (repo / f"file{i}.txt").write_text(f"content {i}\n")
        _git(repo, "add", ".")
        _git(
            repo,
            "commit",
            "-m",
            message,
            f"--author={name} <{email}>",
            env_extra={
                "GIT_AUTHOR_DATE": date,
                "GIT_COMMITTER_DATE": date,
            },
        )
    return repo.as_uri()


def test_clone_reads_authors_log_and_manifests(tmp_path):
    url = _make_repo(
        tmp_path,
        [
            ("Harsh", "h@example.com", "2026-01-05T10:00:00+00:00", "feat: initial"),
            ("Harsh", "h@example.com", "2026-02-10T11:00:00+00:00", "fix: auth bug"),
            ("Other Dev", "o@example.com", "2026-03-01T12:00:00+00:00", "docs: readme"),
        ],
    )
    # Add a manifest file in a follow-up commit.
    repo = tmp_path / "fixture-repo"
    (repo / "package.json").write_text("{}")
    _git(repo, "add", ".")
    _git(
        repo,
        "commit",
        "-m",
        "chore: add manifest",
        "--author=Harsh <h@example.com>",
        env_extra={
            "GIT_AUTHOR_DATE": "2026-03-02T12:00:00+00:00",
            "GIT_COMMITTER_DATE": "2026-03-02T12:00:00+00:00",
        },
    )

    result = clone_commit_data(url)
    assert result is not None
    authors, commit_log, manifests = result

    assert len(commit_log) == 4
    by_email = {a.email: a for a in authors}
    assert by_email["h@example.com"].commits == 3
    assert by_email["o@example.com"].commits == 1
    # Most-common ordering.
    assert authors[0].email == "h@example.com"
    assert "package.json" in manifests
    # Messages ride along for the process/timeline heuristics.
    messages = {c.message for c in commit_log}
    assert "fix: auth bug" in messages


def test_clone_clustered_burst_dates_survive(tmp_path):
    """A same-hour commit burst (Appendix B imported/squashed repo) --- the
    sidecar just reports dates faithfully; Nest flags the cluster."""
    base = "2026-04-01T09:{m:02d}:00+00:00"
    commits = [
        ("Harsh", "h@example.com", base.format(m=m), "wip") for m in range(0, 12)
    ]
    url = _make_repo(tmp_path, commits)
    result = clone_commit_data(url)
    assert result is not None
    _authors, commit_log, _manifests = result
    assert len(commit_log) == 12
    dates = [c.date for c in commit_log]
    assert all(d.startswith("2026-04-01T09:") for d in dates)


def test_clone_nonexistent_url_returns_none(tmp_path):
    result = clone_commit_data((tmp_path / "does-not-exist").as_uri())
    assert result is None


def test_clone_size_cap_falls_back(tmp_path, monkeypatch):
    url = _make_repo(
        tmp_path, [("A", "a@example.com", "2026-01-01T00:00:00+00:00", "init")]
    )
    monkeypatch.setattr(settings, "clone_max_mb", 0)
    assert clone_commit_data(url) is None


def test_empty_repo_yields_empty_data(tmp_path):
    repo = tmp_path / "empty-repo"
    repo.mkdir()
    _git(repo, "init", "-b", "main")
    result = clone_commit_data(repo.as_uri())
    # git log fails on a repo with no commits -> metadata-only fallback.
    assert result is None
