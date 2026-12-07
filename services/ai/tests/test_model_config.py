"""Model configuration safety: explicit models outside dev/test, and the
configured-model availability check behind /health. Groq is always mocked.
"""
import io
import logging
import time
from types import SimpleNamespace

import groq
import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import model_check
from app.config import Settings, settings
from app.logging_setup import configure_logging

MODELS = dict(groq_model="m-resume", groq_model_fast="m-fast", groq_model_analysis="m-analysis")
FAKE_KEY = "gsk_unit_test_secret_value_do_not_log"
REQ = httpx.Request("GET", "https://api.groq.com/openai/v1/models")


# ---- startup policy --------------------------------------------------------

@pytest.mark.parametrize("env", ["staging", "production"])
def test_strict_envs_refuse_to_start_without_explicit_models(env):
    with pytest.raises(ValidationError) as e:
        Settings(_env_file=None, app_env=env)
    msg = str(e.value)
    assert "GROQ_MODEL, GROQ_MODEL_FAST, GROQ_MODEL_ANALYSIS" in msg and "refusing to start" in msg


def test_unset_app_env_is_production_and_strict(monkeypatch):
    monkeypatch.delenv("APP_ENV", raising=False)
    with pytest.raises(ValidationError, match="APP_ENV=production requires"):
        Settings(_env_file=None)


def test_one_missing_model_is_named(monkeypatch):
    with pytest.raises(ValidationError) as e:
        Settings(_env_file=None, app_env="production", groq_model="a", groq_model_fast="b")
    assert "requires GROQ_MODEL_ANALYSIS to be set" in str(e.value)


def test_blank_model_counts_as_missing():
    with pytest.raises(ValidationError, match="GROQ_MODEL_FAST"):
        Settings(_env_file=None, app_env="production", groq_model="a", groq_model_fast="  ", groq_model_analysis="c")


@pytest.mark.parametrize("env", ["staging", "production"])
def test_strict_envs_start_with_models_from_env(monkeypatch, env):
    monkeypatch.setenv("APP_ENV", env)
    monkeypatch.setenv("GROQ_MODEL", "m-resume")
    monkeypatch.setenv("GROQ_MODEL_FAST", "m-fast")
    monkeypatch.setenv("GROQ_MODEL_ANALYSIS", "m-analysis")
    s = Settings(_env_file=None)
    assert (s.app_env, s.groq_model, s.groq_model_fast, s.groq_model_analysis) == (env, "m-resume", "m-fast", "m-analysis")


@pytest.mark.parametrize("env", ["development", "test"])
def test_dev_and_test_may_use_repository_defaults(env):
    s = Settings(_env_file=None, app_env=env)
    assert s.groq_model and s.groq_model_fast and s.groq_model_analysis


def test_strict_model_rule_is_groq_only():
    # Bedrock carries its own model ids; the GROQ_MODEL* rule does not apply to it.
    s = Settings(_env_file=None, app_env="production", llm_provider="bedrock")
    assert s.groq_model == s.bedrock_model


def test_fake_is_still_refused_in_staging():
    with pytest.raises(ValidationError, match="only allowed with APP_ENV"):
        Settings(_env_file=None, app_env="staging", llm_provider="fake")


# ---- availability check ----------------------------------------------------

@pytest.fixture
def groq_env(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "groq")
    monkeypatch.setattr(settings, "groq_api_key", FAKE_KEY)
    for k, v in MODELS.items():
        monkeypatch.setattr(settings, k, v)
    yield
    model_check._state = {"status": "pending", "reason": "reset", "models": {}, "checked_at": None}


def lists(*ids):
    return lambda: SimpleNamespace(models=SimpleNamespace(list=lambda: SimpleNamespace(data=[SimpleNamespace(id=i) for i in ids])))


def raises(err):
    def factory():
        def boom():
            raise err
        return SimpleNamespace(models=SimpleNamespace(list=boom))
    return factory


def test_all_models_present_is_ok(groq_env):
    r = model_check.check(lists("m-resume", "m-fast", "m-analysis", "other"))
    assert r["status"] == "ok" and r["reason"] is None
    assert r["models"] == {"resume": "available", "fast": "available", "analysis": "available"}


def test_missing_model_is_degraded_with_reason(groq_env):
    r = model_check.check(lists("m-resume", "m-fast"))
    assert r["status"] == "degraded"
    assert r["reason"] == "configured model(s) not available to this API key: m-analysis"
    assert r["models"]["analysis"] == "unavailable" and r["models"]["fast"] == "available"


@pytest.mark.parametrize("err", [
    groq.AuthenticationError("Invalid API Key", response=httpx.Response(401, request=REQ), body=None),
    groq.PermissionDeniedError("forbidden", response=httpx.Response(403, request=REQ), body=None),
])
def test_rejected_key_is_degraded(groq_env, err):
    r = model_check.check(raises(err))
    assert r["status"] == "degraded" and "rejected the API key" in r["reason"]
    assert set(r["models"].values()) == {"unknown"}


@pytest.mark.parametrize("err", [
    groq.APIConnectionError(request=REQ),
    groq.APITimeoutError(request=REQ),
    groq.RateLimitError("slow down", response=httpx.Response(429, request=REQ), body=None),
    groq.InternalServerError("boom", response=httpx.Response(503, request=REQ), body=None),
])
def test_unreachable_model_list_is_unknown_not_invalid(groq_env, err):
    r = model_check.check(raises(err))
    assert r["status"] == "unknown" and "availability unknown" in r["reason"]


def test_non_groq_providers_are_skipped_without_a_call(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "fake")
    called = []
    r = model_check.check(lambda: called.append(1))
    assert r["status"] == "skipped" and called == []


def test_unknown_is_retried_sooner_than_ok(groq_env, monkeypatch):
    monkeypatch.setattr(settings, "model_check_retry_s", 60)
    monkeypatch.setattr(settings, "model_check_ttl_s", 600)
    now = time.time()
    assert model_check._stale({"status": "unknown", "checked_at": now - 61}, now)
    assert not model_check._stale({"status": "ok", "checked_at": now - 61}, now)
    assert model_check._stale({"status": "ok", "checked_at": now - 601}, now)
    assert model_check._stale({"status": "pending", "checked_at": None}, now)
    assert not model_check._stale({"status": "skipped", "checked_at": None}, now)


@pytest.mark.parametrize("env,level", [("production", "ERROR"), ("staging", "ERROR"), ("development", "WARNING")])
def test_degraded_is_an_error_when_deployed_and_a_warning_locally(groq_env, monkeypatch, env, level):
    monkeypatch.setattr(settings, "app_env", env)
    buf = io.StringIO()
    configure_logging("INFO", stream=buf)
    try:
        model_check.check(lists("m-resume"))
    finally:
        configure_logging(settings.log_level)
    assert f"{level} hatch.llm.models llm_models status=degraded app_env={env}" in buf.getvalue()


def test_check_logs_never_contain_the_api_key(groq_env):
    buf = io.StringIO()
    configure_logging("DEBUG", stream=buf)
    try:
        model_check.check(raises(groq.AuthenticationError(
            f"Invalid API Key {FAKE_KEY}", response=httpx.Response(401, request=REQ), body={"key": FAKE_KEY})))
        model_check.check(raises(groq.APIConnectionError(message=f"conn {FAKE_KEY}", request=REQ)))
        model_check.check(lists("m-resume"))
    finally:
        configure_logging(settings.log_level)
    out = buf.getvalue()
    assert out and FAKE_KEY not in out
    assert all(FAKE_KEY not in str(v) for v in model_check._state.values())


# ---- /health ---------------------------------------------------------------

def health():
    from app.main import app

    return TestClient(app).get("/health")


def test_health_reports_degraded_with_reason(groq_env):
    model_check.check(lists("m-resume", "m-fast"))
    r = health()
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "degraded"
    assert body["model_check"]["status"] == "degraded"
    assert "m-analysis" in body["model_check"]["reason"]
    assert FAKE_KEY not in r.text


def test_health_stays_ok_when_availability_is_unknown(groq_env):
    model_check.check(raises(groq.APIConnectionError(request=REQ)))
    body = health().json()
    assert body["status"] == "ok" and body["model_check"]["status"] == "unknown"


def test_health_ok_when_models_exist(groq_env):
    model_check.check(lists("m-resume", "m-fast", "m-analysis"))
    body = health().json()
    assert body["status"] == "ok" and body["model_check"]["status"] == "ok"
    assert body["models"]["analysis"] == "m-analysis"


def test_stale_health_refreshes_in_the_background_without_blocking(groq_env, monkeypatch):
    started = []
    monkeypatch.setattr(model_check, "refresh_in_background", lambda: started.append(1) or True)
    model_check._state = {"status": "pending", "reason": "x", "models": {}, "checked_at": None}
    t = time.perf_counter()
    body = health().json()
    assert time.perf_counter() - t < 2
    assert body["model_check"]["status"] == "pending" and started == [1]


def test_startup_errors_never_echo_secret_inputs(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", FAKE_KEY)
    monkeypatch.setenv("SERVICE_TOKEN", "svc_token_secret_value")
    for kwargs in (dict(app_env="production"), dict(app_env="production", llm_provider="fake")):
        with pytest.raises(ValidationError) as e:
            Settings(_env_file=None, **kwargs)
        text = str(e.value) + repr(e.value)
        assert FAKE_KEY not in text and "svc_token_secret_value" not in text
        assert "refusing to start" in text
