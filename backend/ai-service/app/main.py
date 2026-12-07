"""Unified AI service sidecar (FastAPI). Stateless and DB-less: merges
resume-parse and vinden verification into a single container. Trusts only
requests bearing a matching X-Service-Token (constant-time compare)."""
import asyncio
import hmac
import json
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse

from .config import settings
from .logging_setup import configure_logging
from . import model_check, provider_errors

# Before anything logs: without it INFO lines under hatch.* never reach stdout.
configure_logging(settings.log_level)

# Resume imports (module-level for monkeypatch-ability in tests).
from .resume.extractor import NoExtractableText as ResumeNoExtractableText, UnsupportedFormat as ResumeUnsupportedFormat, extract_text
from .resume.keywords import LlmInvalidOutput as ResumeLlmInvalidOutput, extract_resume
from .resume.schemas import ParseRequest, ParseResponse

# Vinden imports (module-level for monkeypatch-ability in tests).
from .vinden.code_sampler import fetch_code_sample
from .vinden.github_adapter import (
    SHA_RE,
    CommitNotFound,
    GithubRateLimited,
    GithubTokenRejected,
    InvalidRepoUrl,
    RepoNotAccessible,
    build_source,
    clone_commit_data,
    fetch_public_metadata,
    parse_repo_url,
)
from .vinden.llm import (
    LlmInvalidOutput as VindenLlmInvalidOutput,
    analyze_github,
    analyze_pdf,
    classify,
    score_skills,
)
from .vinden.gdrive_adapter import (
    InvalidGdriveUrl,
    export_pdf_url,
    fetch_drive_metadata,
    parse_gdrive_url,
)
from .vinden.medium_adapter import (
    InvalidMediumUrl,
    MediumNoText,
    MediumNotAccessible,
    fetch_medium_post,
    parse_medium_url,
)
from .vinden.dribbble_adapter import (
    DribbbleNoText,
    DribbbleProfileNotAccessible,
    InvalidDribbbleProfileUrl,
    InvalidDribbbleUrl,
    fetch_dribbble,
    parse_profile_url,
    parse_shot_url,
    resolve_short_url,
)
from .embed.pinecone_client import (
    active_model as active_embed_model,
    EmbeddingNotConfigured,
    EmbeddingUnavailable,
    embed_texts,
    is_configured as embeddings_configured,
)
from .embed.schemas import EmbedRequest, EmbedResponse
from .vinden.pdf_adapter import NoExtractableText as VindenNoExtractableText, UnsupportedFormat as VindenUnsupportedFormat, extract_pdf
from .vinden.pptx_adapter import extract_pptx
from .vinden.schemas import (
    Classification,
    DribbbleVerifyRequest,
    DribbbleVerifyResponse,
    GdriveVerifyRequest,
    GdriveVerifyResponse,
    GithubVerifyRequest,
    GithubVerifyResponse,
    MediumVerifyRequest,
    MediumVerifyResponse,
    ModelsUsed,
    PdfTextSignals,
    PdfVerifyRequest,
    PdfVerifyResponse,
)



@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ask Groq whether the configured models exist, in the background: a slow
    # or unreachable model list must never delay or block startup.
    model_check.refresh_in_background()
    yield


app = FastAPI(title="hatch-ai-service", lifespan=lifespan)

DOWNLOAD_TIMEOUT_S = 30
README_DIGEST_CHARS = 3000
PDF_CLASSIFY_CHARS = 4000


def _check_token(token: str | None) -> None:
    expected = settings.service_token
    if not token or not hmac.compare_digest(token, expected):
        raise HTTPException(status_code=401, detail="invalid_service_token")


@app.get("/health")
def health() -> dict:
    # Liveness for compose/ECS --- never returns secrets. Always HTTP 200 so a
    # model problem never restarts the container or blocks dependants; the
    # body says "degraded" (with the reason) when configured models are
    # unusable. An "unknown" model check is not degraded (see model_check).
    models_check = model_check.snapshot()
    return {
        "status": "degraded" if models_check["status"] == "degraded" else "ok",
        # "fake" means answers are simulated (local/E2E only, see app/fake_llm.py).
        "llm_provider": settings.llm_provider,
        "app_env": settings.app_env,
        "models": {
            "resume": settings.groq_model,
            "fast": settings.groq_model_fast,
            "analysis": settings.groq_model_analysis,
            # Reported so a deploy can see at a glance whether job matching has
            # a semantic layer or is running lexical-only.
            "embed": active_embed_model() if embeddings_configured() else None,
        },
        "model_check": models_check,
    }


# ---- Embeddings route (job matching) ----


@app.post("/v1/embed", response_model=EmbedResponse)
async def embed(
    body: EmbedRequest,
    x_service_token: str | None = Header(default=None),
) -> EmbedResponse:
    _check_token(x_service_token)

    if body.input_type not in ("passage", "query"):
        raise HTTPException(status_code=422, detail={"reason": "invalid_input_type"})

    try:
        vectors = await embed_texts(body.texts, input_type=body.input_type)
    except EmbeddingNotConfigured:
        # 503, not 500: the caller degrades to lexical matching rather than
        # retrying forever against a key that will never appear.
        raise HTTPException(status_code=503, detail={"reason": "embeddings_not_configured"})
    except EmbeddingUnavailable as exc:
        raise HTTPException(status_code=502, detail={"reason": "embeddings_unavailable", "message": str(exc)})

    return EmbedResponse(
        model=active_embed_model(),
        dimension=settings.embed_dimension,
        vectors=vectors,
    )


# ---- Resume route ----


@app.post("/v1/resume/parse", response_model=ParseResponse)
async def parse_resume(
    body: ParseRequest,
    x_service_token: str | None = Header(default=None),
) -> ParseResponse:
    _check_token(x_service_token)

    data = await _download(str(body.file_url))

    try:
        text = extract_text(data, body.content_type)
    except ResumeUnsupportedFormat:
        raise HTTPException(status_code=422, detail={"reason": "unsupported_format"})
    except ResumeNoExtractableText:
        raise HTTPException(status_code=422, detail={"reason": "no_extractable_text"})

    text = text[: settings.max_text_chars]

    try:
        keywords, profile = extract_resume(text)
    except ResumeLlmInvalidOutput:
        raise HTTPException(status_code=502, detail={"reason": "llm_invalid_output"})

    return ParseResponse(keywords=keywords, profile=profile, model=settings.groq_model)


# ---- Vinden GitHub route ----


@app.post("/v1/verify/github", response_model=GithubVerifyResponse)
async def verify_github(
    body: GithubVerifyRequest,
    x_service_token: str | None = Header(default=None),
) -> GithubVerifyResponse:
    _check_token(x_service_token)

    try:
        owner, repo = parse_repo_url(body.repo_url)
    except InvalidRepoUrl:
        raise HTTPException(status_code=422, detail={"reason": "invalid_repo_url"})
    # One-time submission: read exactly the locked commit with the author's token.
    ref = body.ref
    if ref is not None and not SHA_RE.match(ref):
        raise HTTPException(status_code=422, detail={"reason": "invalid_ref"})
    token = body.access_token.get_secret_value() if body.access_token else None

    try:
        repo_json, languages, owner_info, readme_text = await fetch_public_metadata(
            owner, repo, token=token, ref=ref
        )
    except GithubTokenRejected:
        raise HTTPException(status_code=422, detail={"reason": "github_token_rejected"})
    except CommitNotFound:
        raise HTTPException(status_code=422, detail={"reason": "commit_not_found"})
    except RepoNotAccessible:
        raise HTTPException(status_code=422, detail={"reason": "repo_not_accessible"})
    except GithubRateLimited:
        # 429 passthrough --- Nest's BullMQ backoff retries handle it.
        raise HTTPException(status_code=429, detail={"reason": "github_rate_limited"})
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail={"reason": "github_unreachable"})

    # Anonymous shallow clone (blocking subprocess -> thread). None => metadata-only
    # fallback with clone_ok=False (Appendix B "repo too large" row).
    clone_url = repo_json.get("clone_url") or f"https://github.com/{owner}/{repo}.git"
    clone_result = await asyncio.to_thread(clone_commit_data, clone_url, token, ref)

    source = build_source(
        repo_json, languages, owner_info, bool(readme_text), clone_result, commit_sha=ref
    )

    # Actual code sample (tarball snapshot) --- lets conceptual claims like
    # "backend engineering" or "caching" be judged from the codebase itself.
    # Best-effort: failure => empty section, metadata-only analysis proceeds.
    code_section, code_files = await fetch_code_sample(
        owner, repo, ref or source.default_branch, body.claimed_skills, token=token
    )

    digest = _github_digest(owner, repo, repo_json, readme_text, source)
    evidence = f"{digest}\n\n{code_section}" if code_section else digest
    try:
        classification = await asyncio.to_thread(classify, digest)
        complexity, technologies = await asyncio.to_thread(analyze_github, evidence)
        # Score claimed ∪ detected (claims first, so they survive the cap):
        # detected-but-unclaimed skills carry real scores when Nest auto-adds them.
        skill_scores = await asyncio.to_thread(
            score_skills, evidence, body.claimed_skills + technologies
        )
    except VindenLlmInvalidOutput:
        raise HTTPException(status_code=502, detail={"reason": "llm_invalid_output"})

    return GithubVerifyResponse(
        source=source,
        classification=classification,
        complexity=complexity,
        detected_technologies=technologies,
        skill_scores=skill_scores,
        code_files_sampled=code_files,
        models=ModelsUsed(fast=settings.groq_model_fast, analysis=settings.groq_model_analysis),
    )


# ---- Vinden document routes (PDF / PPTX / Google Docs+Slides) ----


async def _analyze_document(text: str, claimed_skills: list[str]) -> tuple[Classification, dict, list]:
    """Shared LLM pipeline for every document-shaped source: classify +
    structural analysis + per-skill scoring over claimed ∪ detected topics."""
    try:
        classification = await asyncio.to_thread(
            classify, f"DOCUMENT TEXT:\n---\n{text[:PDF_CLASSIFY_CHARS]}\n---"
        )
        analysis = await asyncio.to_thread(analyze_pdf, text)
        # Same claimed ∪ detected union as the GitHub route (claims first).
        skill_scores = await asyncio.to_thread(
            score_skills,
            f"DOCUMENT TEXT:\n---\n{text}\n---",
            claimed_skills + analysis["topics"],
        )
    except VindenLlmInvalidOutput:
        raise HTTPException(status_code=502, detail={"reason": "llm_invalid_output"})
    return classification, analysis, skill_scores


def _text_signals(text: str, analysis: dict) -> PdfTextSignals:
    return PdfTextSignals(
        char_count=len(text),
        has_abstract=analysis["has_abstract"],
        has_references=analysis["has_references"],
        has_methodology=analysis["has_methodology"],
        has_conclusion=analysis["has_conclusion"],
    )


@app.post("/v1/verify/pdf", response_model=PdfVerifyResponse)
async def verify_pdf(
    body: PdfVerifyRequest,
    x_service_token: str | None = Header(default=None),
) -> PdfVerifyResponse:
    _check_token(x_service_token)

    data = await _download(str(body.file_url))

    try:
        meta, text = extract_pdf(data, body.content_type)
    except VindenUnsupportedFormat:
        raise HTTPException(status_code=422, detail={"reason": "unsupported_format"})
    except VindenNoExtractableText:
        raise HTTPException(status_code=422, detail={"reason": "no_extractable_text"})

    text = text[: settings.max_text_chars]
    classification, analysis, skill_scores = await _analyze_document(text, body.claimed_skills)

    return PdfVerifyResponse(
        meta=meta,
        text_signals=_text_signals(text, analysis),
        extracted_authors=analysis["authors"],
        classification=classification,
        complexity=analysis["complexity"],
        detected_topics=analysis["topics"],
        skill_scores=skill_scores,
        models=ModelsUsed(fast=settings.groq_model_fast, analysis=settings.groq_model_analysis),
    )


@app.post("/v1/verify/pptx", response_model=PdfVerifyResponse)
async def verify_pptx(
    body: PdfVerifyRequest,
    x_service_token: str | None = Header(default=None),
) -> PdfVerifyResponse:
    """PPTX uploads --- same wire shape as PDF (page_count = slide count), so
    Nest's PDF ownership matching + scoring apply unchanged."""
    _check_token(x_service_token)

    data = await _download(str(body.file_url))

    try:
        meta, text = extract_pptx(data, body.content_type)
    except VindenUnsupportedFormat:
        raise HTTPException(status_code=422, detail={"reason": "unsupported_format"})
    except VindenNoExtractableText:
        raise HTTPException(status_code=422, detail={"reason": "no_extractable_text"})

    text = text[: settings.max_text_chars]
    classification, analysis, skill_scores = await _analyze_document(text, body.claimed_skills)

    return PdfVerifyResponse(
        meta=meta,
        text_signals=_text_signals(text, analysis),
        extracted_authors=analysis["authors"],
        classification=classification,
        complexity=analysis["complexity"],
        detected_topics=analysis["topics"],
        skill_scores=skill_scores,
        models=ModelsUsed(fast=settings.groq_model_fast, analysis=settings.groq_model_analysis),
    )


@app.post("/v1/verify/gdrive", response_model=GdriveVerifyResponse)
async def verify_gdrive(
    body: GdriveVerifyRequest,
    x_service_token: str | None = Header(default=None),
) -> GdriveVerifyResponse:
    """Google Docs/Slides by public URL. Ownership = Drive owner metadata via
    the platform API key (best-effort); content = anonymous PDF export ridden
    through the same document pipeline."""
    _check_token(x_service_token)

    try:
        kind, file_id = parse_gdrive_url(body.url)
    except InvalidGdriveUrl:
        raise HTTPException(status_code=422, detail={"reason": "invalid_gdrive_url"})

    drive = await fetch_drive_metadata(file_id)
    data = await _download(export_pdf_url(kind, file_id))
    # Google serves an HTML interstitial (not a PDF) for non-public files.
    if not data.startswith(b"%PDF"):
        raise HTTPException(status_code=422, detail={"reason": "file_not_accessible"})

    try:
        meta, text = extract_pdf(data, "application/pdf")
    except VindenUnsupportedFormat:
        raise HTTPException(status_code=422, detail={"reason": "unsupported_format"})
    except VindenNoExtractableText:
        raise HTTPException(status_code=422, detail={"reason": "no_extractable_text"})

    # The exported PDF's dates/title reflect EXPORT time --- replace them with
    # the document's real Drive metadata whenever the API key gave us it.
    if drive:
        meta.created = drive.created_time or meta.created
        meta.modified = drive.modified_time or meta.modified
        meta.title = drive.name or meta.title

    text = text[: settings.max_text_chars]
    classification, analysis, skill_scores = await _analyze_document(text, body.claimed_skills)

    return GdriveVerifyResponse(
        kind=kind,
        meta=meta,
        text_signals=_text_signals(text, analysis),
        extracted_authors=analysis["authors"],
        classification=classification,
        complexity=analysis["complexity"],
        detected_topics=analysis["topics"],
        skill_scores=skill_scores,
        drive=drive,
        models=ModelsUsed(fast=settings.groq_model_fast, analysis=settings.groq_model_analysis),
    )


@app.post("/v1/verify/medium", response_model=MediumVerifyResponse)
async def verify_medium(
    body: MediumVerifyRequest,
    x_service_token: str | None = Header(default=None),
) -> MediumVerifyResponse:
    """Medium article by public URL. Ownership evidence = byline + author
    handle + the article's own outbound links (Nest matches all three);
    content = the post body through the shared document pipeline.

    The adapter's three-channel chain absorbs Medium's datacenter-IP blocking,
    so a 429 on the JSON endpoint degrades to HTML and then RSS instead of
    failing the whole verification."""
    _check_token(x_service_token)

    try:
        parsed = parse_medium_url(body.url)
    except InvalidMediumUrl:
        raise HTTPException(status_code=422, detail={"reason": "invalid_medium_url"})

    try:
        meta, text = await fetch_medium_post(parsed)
    except MediumNotAccessible:
        raise HTTPException(status_code=422, detail={"reason": "medium_post_not_accessible"})
    except MediumNoText:
        raise HTTPException(status_code=422, detail={"reason": "medium_no_extractable_text"})

    text = text[: settings.max_text_chars]
    classification, analysis, skill_scores = await _analyze_document(text, body.claimed_skills)

    return MediumVerifyResponse(
        medium=meta,
        text_signals=_text_signals(text, analysis),
        extracted_authors=analysis["authors"],
        classification=classification,
        complexity=analysis["complexity"],
        detected_topics=_merge_topics(analysis["topics"], meta.tags),
        skill_scores=skill_scores,
        models=ModelsUsed(fast=settings.groq_model_fast, analysis=settings.groq_model_analysis),
    )


@app.post("/v1/verify/dribbble", response_model=DribbbleVerifyResponse)
async def verify_dribbble(
    body: DribbbleVerifyRequest,
    x_service_token: str | None = Header(default=None),
) -> DribbbleVerifyResponse:
    """Dribbble shot by public URL, verified through the OWNER'S PROFILE.

    `dribbble.com/shots/*` is behind an AWS WAF JS challenge that no
    server-side client can pass (see `dribbble_adapter` for the live evidence),
    so the profile grid is the channel. Finding the claimed shot in the claimed
    designer's own grid is stronger ownership evidence than the byline Research
    §C2 assumed --- a byline can be read off anybody's shot.

    Only the profile being unreadable is terminal; the shot page is attempted
    opportunistically and its absence never fails the run.
    """
    _check_token(x_service_token)

    try:
        shot = parse_shot_url(await resolve_short_url(body.shot_url))
    except InvalidDribbbleUrl:
        raise HTTPException(status_code=422, detail={"reason": "invalid_dribbble_url"})

    try:
        profile = parse_profile_url(body.profile_url)
    except InvalidDribbbleProfileUrl:
        raise HTTPException(
            status_code=422, detail={"reason": "invalid_dribbble_profile_url"}
        )

    try:
        profile_meta, shot_meta, text = await fetch_dribbble(shot, profile)
    except DribbbleProfileNotAccessible:
        raise HTTPException(
            status_code=422, detail={"reason": "dribbble_profile_not_accessible"}
        )
    except DribbbleNoText:
        raise HTTPException(
            status_code=422, detail={"reason": "dribbble_no_extractable_text"}
        )

    text = text[: settings.max_text_chars]
    classification, analysis, skill_scores = await _analyze_document(text, body.claimed_skills)

    return DribbbleVerifyResponse(
        shot=shot_meta,
        profile=profile_meta,
        text_signals=_text_signals(text, analysis),
        extracted_authors=analysis["authors"],
        classification=classification,
        complexity=analysis["complexity"],
        # A shot's tags are the designer's own labelling of the work and are
        # often the only topic evidence a visual piece carries (§E).
        detected_topics=_merge_topics(analysis["topics"], shot_meta.tags),
        skill_scores=skill_scores,
        models=ModelsUsed(fast=settings.groq_model_fast, analysis=settings.groq_model_analysis),
    )


def _merge_topics(detected: list[str], tags: list[str]) -> list[str]:
    """Medium's author-chosen tags are first-class topic evidence (Research §E),
    so they join the LLM's detected topics rather than being dropped."""
    seen = {t.lower() for t in detected}
    merged = list(detected)
    for t in tags:
        if t.lower() not in seen:
            seen.add(t.lower())
            merged.append(t)
    return merged


# ---- Shared helpers ----


def _github_digest(owner: str, repo: str, repo_json: dict, readme_text: str, source) -> str:
    """Compact digest for both LLM calls --- capped so cost stays bounded."""
    recent_messages = [c.message for c in source.commit_log[:30]]
    parts = {
        "repo": f"{owner}/{repo}",
        "description": (repo_json.get("description") or "")[:500],
        "languages": source.languages,
        "manifests": source.manifests,
        "stars": source.stars,
        "is_fork": source.is_fork,
        "archived": source.archived,
        "created_at": source.created_at,
        "pushed_at": source.pushed_at,
        "homepage": source.homepage,
        "license": source.license,
        "commit_count_sampled": source.commit_count_sampled,
        "distinct_commit_authors": len(source.commit_authors),
        "recent_commit_messages": recent_messages,
        "readme_excerpt": readme_text[:README_DIGEST_CHARS],
    }
    return "REPOSITORY DIGEST:\n" + json.dumps(parts, ensure_ascii=False)


async def _download(url: str) -> bytes:
    max_bytes = settings.max_file_mb * 1024 * 1024
    try:
        # follow_redirects: Google Docs exports 307 to googleusercontent.com.
        async with httpx.AsyncClient(timeout=DOWNLOAD_TIMEOUT_S, follow_redirects=True) as client:
            async with client.stream("GET", url) as resp:
                if resp.status_code != 200:
                    raise HTTPException(
                        status_code=422, detail={"reason": "download_failed"}
                    )
                chunks = bytearray()
                async for chunk in resp.aiter_bytes():
                    chunks.extend(chunk)
                    if len(chunks) > max_bytes:
                        raise HTTPException(
                            status_code=422, detail={"reason": "file_too_large"}
                        )
                return bytes(chunks)
    except httpx.HTTPError:
        raise HTTPException(status_code=422, detail={"reason": "download_failed"})


def _provider_error_response(request: Request, exc: Exception) -> JSONResponse:
    """A provider SDK failure as a classified, retry-aware answer instead of a
    bare 500 (see app/provider_errors.py for the table)."""
    failure = provider_errors.classify(exc)
    if failure is None:
        raise exc
    provider_errors.log_failure(failure, request.url.path)
    return JSONResponse(status_code=failure.http_status, content=failure.body(), headers=failure.headers())


def _register_provider_error_handlers() -> None:
    import groq

    app.add_exception_handler(groq.APIError, _provider_error_response)
    try:
        from botocore.exceptions import BotoCoreError, ClientError
    except ImportError:  # pragma: no cover - boto3 ships in the image
        return
    app.add_exception_handler(ClientError, _provider_error_response)
    app.add_exception_handler(BotoCoreError, _provider_error_response)


_register_provider_error_handlers()


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail
    if isinstance(detail, dict):
        return JSONResponse(status_code=exc.status_code, content=detail)
    return JSONResponse(status_code=exc.status_code, content={"reason": detail})
