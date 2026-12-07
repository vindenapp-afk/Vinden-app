"""Provider error taxonomy (app/provider_errors.py): every Groq / Bedrock
failure category maps to a stable reason, HTTP status and retry hint, the SDK
makes exactly one attempt, and nothing secret or document-derived is logged.
Groq is mocked at the HTTP layer with respx, so the real SDK raises the real
exception classes.
"""
import io
import json
from email.utils import format_datetime
from datetime import datetime, timedelta, timezone

import groq
import httpx
import pytest
import respx
from botocore.exceptions import ClientError, EndpointConnectionError, ReadTimeoutError
from fastapi.testclient import TestClient

from app import llm_provider, provider_errors
from app.main import app  # noqa: F401  imported first: it configures logging at import
from app.config import settings
from app.logging_setup import configure_logging

from tests.test_fake_provider import SECRET_LINE, STRONG_TEXT, make_pdf

FAKE_KEY = "gsk_unit_test_secret_value_do_not_log"
CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
REQ = httpx.Request("POST", CHAT_URL)


def status_error(cls, status, body=None, headers=None):
    return cls("provider says " + FAKE_KEY, response=httpx.Response(status, request=REQ, headers=headers or {}), body=body)


# ---- classification table ----------------------------------------------------

@pytest.mark.parametrize("err,reason,http,retryable,config", [
    (status_error(groq.AuthenticationError, 401), "llm_auth_failed", 503, False, True),
    (status_error(groq.PermissionDeniedError, 403), "llm_auth_failed", 503, False, True),
    (status_error(groq.NotFoundError, 404, {"message": "x", "type": "invalid_request_error", "code": "model_not_found"}),
     "llm_model_unavailable", 503, False, True),
    (status_error(groq.BadRequestError, 400, {"message": "x", "code": "model_decommissioned"}), "llm_model_unavailable", 503, False, True),
    (status_error(groq.BadRequestError, 400, {"error": {"message": "x", "code": "model_not_found"}}), "llm_model_unavailable", 503, False, True),
    (status_error(groq.RateLimitError, 429), "llm_rate_limited", 429, True, False),
    (groq.APITimeoutError(request=REQ), "llm_timeout", 503, True, False),
    (groq.APIConnectionError(request=REQ), "llm_unavailable", 503, True, False),
    (status_error(groq.InternalServerError, 500), "llm_unavailable", 503, True, False),
    (status_error(groq.InternalServerError, 503), "llm_unavailable", 503, True, False),
    (status_error(groq.APIStatusError, 408), "llm_unavailable", 503, True, False),
    (status_error(groq.BadRequestError, 400, {"message": "x", "code": "json_validate_failed"}), "llm_invalid_output", 502, True, False),
    (status_error(groq.BadRequestError, 400, {"message": "x", "code": "context_length_exceeded"}), "llm_request_rejected", 503, False, False),
    (status_error(groq.UnprocessableEntityError, 422), "llm_request_rejected", 503, False, False),
])
def test_groq_errors_map_to_the_taxonomy(err, reason, http, retryable, config):
    f = provider_errors.classify(err)
    assert (f.reason, f.http_status, f.retryable, f.provider_config) == (reason, http, retryable, config)
    assert f.body()["reason"] == reason and f.body()["provider_config"] is config
    assert FAKE_KEY not in json.dumps(f.body())


def test_response_validation_error_is_invalid_output():
    err = groq.APIResponseValidationError(response=httpx.Response(200, request=REQ), body=None)
    assert provider_errors.classify(err).reason == "llm_invalid_output"


@pytest.mark.parametrize("header,expected", [
    ({"retry-after": "7"}, 7.0),
    ({"retry-after": "2.5"}, 2.5),
    ({"retry-after": "100000"}, provider_errors.MAX_RETRY_AFTER_S),
    ({"retry-after": "soon"}, None),
    ({}, None),
])
def test_rate_limit_carries_retry_after(header, expected):
    f = provider_errors.classify(status_error(groq.RateLimitError, 429, headers=header))
    assert f.reason == "llm_rate_limited" and f.retry_after_s == expected
    assert f.headers() == ({} if expected is None else {"Retry-After": str(max(1, round(expected)))})


def test_retry_after_http_date():
    now = datetime(2026, 11, 8, 10, 0, 0, tzinfo=timezone.utc)
    value = format_datetime(now + timedelta(seconds=30), usegmt=True)
    assert provider_errors.parse_retry_after(value, now=now.timestamp()) == 30.0
    assert provider_errors.parse_retry_after(format_datetime(now - timedelta(seconds=5), usegmt=True), now=now.timestamp()) == 0.0


def bedrock_error(code, status, message="x", headers=None):
    return ClientError(
        {"Error": {"Code": code, "Message": message},
         "ResponseMetadata": {"HTTPStatusCode": status, "HTTPHeaders": headers or {}}},
        "Converse",
    )


@pytest.mark.parametrize("err,reason", [
    (bedrock_error("AccessDeniedException", 403), "llm_auth_failed"),
    (bedrock_error("UnrecognizedClientException", 403), "llm_auth_failed"),
    (bedrock_error("ResourceNotFoundException", 404), "llm_model_unavailable"),
    (bedrock_error("ValidationException", 400, "The provided model identifier is invalid."), "llm_model_unavailable"),
    (bedrock_error("ValidationException", 400, "Malformed input request"), "llm_request_rejected"),
    (bedrock_error("ThrottlingException", 429, headers={"retry-after": "3"}), "llm_rate_limited"),
    (bedrock_error("ModelTimeoutException", 408), "llm_unavailable"),
    (bedrock_error("ServiceUnavailableException", 503), "llm_unavailable"),
    (EndpointConnectionError(endpoint_url="https://bedrock-runtime.invalid"), "llm_unavailable"),
    (ReadTimeoutError(endpoint_url="https://bedrock-runtime.invalid"), "llm_timeout"),
])
def test_bedrock_errors_map_to_the_taxonomy(err, reason):
    f = provider_errors.classify(err)
    assert f.reason == reason
    if reason == "llm_rate_limited":
        assert f.retry_after_s == 3.0


def test_unrelated_exceptions_are_not_classified():
    assert provider_errors.classify(ValueError("x")) is None
    assert provider_errors.classify(KeyError("x")) is None


# ---- SDK retry ownership -----------------------------------------------------

def test_groq_client_makes_one_attempt_with_a_bounded_timeout(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "groq")
    monkeypatch.setattr(settings, "groq_api_key", FAKE_KEY)
    client = llm_provider.make_client()
    assert client.max_retries == 0 == settings.llm_max_retries
    assert client.timeout == settings.llm_timeout_s


def test_bedrock_client_makes_one_attempt(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "bedrock")
    runtime = llm_provider.BedrockChatClient()._get_runtime()
    retries = runtime.meta.config.retries  # botocore normalises the key
    assert retries.get("total_max_attempts", retries.get("max_attempts")) == 1
    assert runtime.meta.config.read_timeout == settings.llm_timeout_s


def test_timeout_budget_fits_the_nest_sidecar_timeout():
    # Worst document route: classify, analyze, score_skills, each with one
    # corrective re-ask = 6 sequential calls. Nest aborts the call at 120 s.
    assert 6 * settings.llm_timeout_s * (settings.llm_max_retries + 1) <= 120


# ---- routes: the real SDK, Groq mocked at HTTP --------------------------------

# The Google Docs route runs the same document pipeline the retired PDF route
# did; without a Google API key it reads only the (mocked) PDF export.
DOC_URL = "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/edit"
PDF_URL = "https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/export?format=pdf"


@pytest.fixture
def groq_env(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "groq")
    monkeypatch.setattr(settings, "groq_api_key", FAKE_KEY)
    monkeypatch.setattr(settings, "app_env", "production")


def verify_pdf():
    from app.main import app

    return TestClient(app, raise_server_exceptions=False).post(
        "/v1/verify/gdrive",
        headers={"X-Service-Token": settings.service_token},
        json={"url": DOC_URL, "claimed_skills": ["PostgreSQL"]},
    )


def groq_answer(status, body=None, headers=None):
    return httpx.Response(status, json=body or {"error": {"message": f"echo {FAKE_KEY} {SECRET_LINE}", "type": "x"}}, headers=headers or {})


@pytest.mark.parametrize("status,body,headers,reason,http,retryable", [
    (401, {"error": {"message": f"Invalid API Key {FAKE_KEY}", "type": "invalid_request_error", "code": "invalid_api_key"}}, None,
     "llm_auth_failed", 503, False),
    (403, None, None, "llm_auth_failed", 503, False),
    (404, {"error": {"message": "The model does not exist", "type": "invalid_request_error", "code": "model_not_found"}}, None,
     "llm_model_unavailable", 503, False),
    (429, None, {"retry-after": "9"}, "llm_rate_limited", 429, True),
    (500, None, None, "llm_unavailable", 503, True),
    (503, None, None, "llm_unavailable", 503, True),
    (400, {"error": {"message": "bad json", "type": "invalid_request_error", "code": "json_validate_failed"}}, None,
     "llm_invalid_output", 502, True),
])
@respx.mock
def test_verify_pdf_answers_each_category_after_exactly_one_provider_call(groq_env, status, body, headers, reason, http, retryable):
    respx.get(PDF_URL).mock(return_value=httpx.Response(200, content=make_pdf(STRONG_TEXT, author="Wren Tester")))
    chat = respx.post(CHAT_URL).mock(return_value=groq_answer(status, body, headers))
    buf = io.StringIO()
    configure_logging("DEBUG", stream=buf)
    try:
        res = verify_pdf()
    finally:
        configure_logging(settings.log_level)
    assert res.status_code == http, res.text
    out = res.json()
    assert out["reason"] == reason and out["retryable"] is retryable
    assert chat.call_count == 1  # no SDK retries: BullMQ owns them
    if reason == "llm_rate_limited":
        assert res.headers["retry-after"] == "9" and out["retry_after_s"] == 9.0
    logs = buf.getvalue()
    assert f"llm_provider_error reason={reason}" in logs
    for secret in (FAKE_KEY, SECRET_LINE, "Wren Tester", "Invalid API Key", "bad json"):
        assert secret not in res.text and secret not in logs


@respx.mock
def test_connection_failure_is_retryable_unavailable(groq_env):
    respx.get(PDF_URL).mock(return_value=httpx.Response(200, content=make_pdf(STRONG_TEXT)))
    chat = respx.post(CHAT_URL).mock(side_effect=httpx.ConnectError("refused"))
    res = verify_pdf()
    assert res.status_code == 503 and res.json()["reason"] == "llm_unavailable" and chat.call_count == 1


@respx.mock
def test_timeout_is_retryable_timeout(groq_env):
    respx.get(PDF_URL).mock(return_value=httpx.Response(200, content=make_pdf(STRONG_TEXT)))
    chat = respx.post(CHAT_URL).mock(side_effect=httpx.ReadTimeout("slow"))
    res = verify_pdf()
    assert res.status_code == 503 and res.json()["reason"] == "llm_timeout" and chat.call_count == 1


@pytest.mark.parametrize("env,level", [("production", "ERROR"), ("staging", "ERROR"), ("development", "WARNING")])
def test_configuration_errors_log_as_error_when_deployed(env, level, monkeypatch):
    monkeypatch.setattr(settings, "app_env", env)
    buf = io.StringIO()
    configure_logging("INFO", stream=buf)
    try:
        provider_errors.log_failure(provider_errors.classify(status_error(groq.AuthenticationError, 401)), "/v1/verify/pdf")
        provider_errors.log_failure(provider_errors.classify(status_error(groq.RateLimitError, 429)), "/v1/verify/pdf")
    finally:
        configure_logging(settings.log_level)
    lines = buf.getvalue().splitlines()
    assert f"{level} hatch.llm.errors llm_provider_error reason=llm_auth_failed" in lines[0]
    assert "WARNING hatch.llm.errors llm_provider_error reason=llm_rate_limited" in lines[1]


@respx.mock
def test_resume_route_uses_the_same_taxonomy(groq_env):
    from app.main import app

    respx.get("http://files.local/cv.pdf").mock(return_value=httpx.Response(200, content=make_pdf(STRONG_TEXT)))
    chat = respx.post(CHAT_URL).mock(return_value=groq_answer(401))
    res = TestClient(app, raise_server_exceptions=False).post(
        "/v1/resume/parse",
        headers={"X-Service-Token": settings.service_token},
        json={"file_url": "http://files.local/cv.pdf", "content_type": "application/pdf"},
    )
    assert res.status_code == 503 and res.json()["reason"] == "llm_auth_failed" and chat.call_count == 1
