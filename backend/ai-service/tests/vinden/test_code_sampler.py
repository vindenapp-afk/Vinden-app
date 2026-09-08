"""Code-sampler tests --- pure build_code_sample/selection logic over in-memory
tarballs (no network anywhere)."""
import io
import tarfile

from app.vinden.code_sampler import (
    FILE_EXCERPT_CHARS,
    MAX_SAMPLED_FILES,
    _score_path,
    build_code_sample,
    skill_terms,
)


def _tarball(files: dict[str, bytes], root: str = "repo-main") -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for path, data in files.items():
            info = tarfile.TarInfo(name=f"{root}/{path}")
            info.size = len(data)
            tf.addfile(info, io.BytesIO(data))
    return buf.getvalue()


# ---- skill_terms ----


def test_skill_terms_stems_and_drops_stopwords():
    terms = skill_terms(["Backend engineering", "Caching"])
    assert "backend" in terms
    assert "caching" in terms
    assert "cach" in terms  # matches "cache"/"cached"
    assert "engineering" not in terms


def test_skill_terms_ignores_short_and_non_strings():
    assert skill_terms(["go", None, 42]) == set()  # type: ignore[list-item]


# ---- _score_path ----


def test_score_path_skips_vendored_locks_and_unknown():
    assert _score_path("node_modules/lodash/index.js", set()) < 0
    assert _score_path("package-lock.json", set()) < 0
    assert _score_path("assets/logo.png", set()) < 0


def test_score_path_prefers_manifests_entries_and_skill_matches():
    terms = skill_terms(["caching"])
    assert _score_path("package.json", terms) > _score_path("src/utils/misc.js", terms)
    assert _score_path("src/cache/redis-cache.js", terms) > _score_path("src/utils/misc.js", terms)
    assert _score_path("src/index.js", terms) > _score_path("src/utils/misc.js", terms)


# ---- build_code_sample ----


def _sample_files() -> dict[str, bytes]:
    return {
        "package.json": b'{"name": "demo", "dependencies": {"redis": "^4"}}',
        "src/index.js": b"const app = require('./server');\napp.listen(3000);",
        "src/cache.js": b"const redis = require('redis');\nfunction setCache(k, v) { redis.set(k, v); }",
        "node_modules/redis/index.js": b"vendored",
        "logo.png": b"\x89PNG\x00\x00binary",
        "yarn.lock": b"lockfile noise",
    }


def test_build_code_sample_selects_relevant_files_and_greps():
    section, files = build_code_sample(_tarball(_sample_files()), ["Caching"])
    assert "package.json" in files
    assert "src/cache.js" in files
    assert "node_modules/redis/index.js" not in files
    assert "yarn.lock" not in files
    assert "logo.png" not in files

    assert section.startswith("CODE SAMPLE (repository snapshot at HEAD):")
    assert "FILE TREE (partial):" in section
    assert "--- FILE: src/cache.js ---" in section
    # Skill grep surfaces "cache" lines for the claimed "Caching".
    assert "SKILL MENTION MATCHES" in section
    assert "Caching:" in section
    assert "redis.set(k, v)" in section


def test_build_code_sample_no_claims_still_samples_without_grep():
    section, files = build_code_sample(_tarball(_sample_files()), [])
    assert "src/index.js" in files
    assert "SKILL MENTION MATCHES" not in section


def test_build_code_sample_caps_file_count_and_excerpt_len():
    many = {f"src/mod{i}/index.js": b"x = 1;\n" * 10 for i in range(MAX_SAMPLED_FILES + 15)}
    many["big.js"] = b"a" * (FILE_EXCERPT_CHARS + 5000)
    section, files = build_code_sample(_tarball(many), [])
    assert len(files) <= MAX_SAMPLED_FILES
    if "big.js" in files:
        start = section.index("--- FILE: big.js ---")
        excerpt = section[start:].split("--- FILE:", 2)[1]
        assert len(excerpt) < FILE_EXCERPT_CHARS + 200


def test_build_code_sample_empty_tar_returns_nothing():
    assert build_code_sample(_tarball({}), ["caching"]) == ("", [])
