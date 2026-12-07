"""Configured-model availability for the Groq provider.

/health used to say "ok" while every verification failed with 404
model_not_found, because nothing ever asked Groq whether the configured models
exist for this API key. This module asks (`models.list`, short timeout, no SDK
retries), caches the answer and exposes it to /health:

  ok        every configured model is in the key's model list
  degraded  a configured model is missing, or Groq rejected the key (401/403)
  unknown   the model list could not be fetched (timeout, network, 429, 5xx).
            Availability is not known, so the configuration is NOT treated as
            invalid; the check is retried after model_check_retry_s.
  skipped   provider is fake or bedrock (no Groq models to check)
  pending   no check has finished yet

The check never blocks startup or a request: it runs in a background thread
at startup and again when the cached result is stale. It never raises, and it
logs only model ids, statuses and exception types: no API key, no provider
error body.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Callable

from .config import STRICT_MODEL_ENVS, settings

logger = logging.getLogger("hatch.llm.models")

_lock = threading.Lock()
_refreshing = False
_state: dict = {"status": "pending", "reason": "model check has not completed yet", "models": {}, "checked_at": None}


def configured_models() -> dict[str, str]:
    return {
        "resume": settings.groq_model,
        "fast": settings.groq_model_fast,
        "analysis": settings.groq_model_analysis,
    }


def _default_client():
    from . import llm_provider

    return llm_provider.make_client().with_options(
        timeout=settings.model_check_timeout_s, max_retries=0
    )


def _is_auth_error(err: Exception) -> bool:
    return getattr(err, "status_code", None) in (401, 403)


def _log(result: dict) -> None:
    status, reason = result["status"], result.get("reason")
    if status == "degraded":
        # A deployed service with unusable models is an outage; locally it is a nudge.
        level = logging.ERROR if settings.app_env in STRICT_MODEL_ENVS else logging.WARNING
        logger.log(level, "llm_models status=degraded app_env=%s reason=%s", settings.app_env, reason)
    elif status == "unknown":
        logger.warning("llm_models status=unknown app_env=%s reason=%s", settings.app_env, reason)
    else:
        logger.info("llm_models status=%s app_env=%s models=%s", status, settings.app_env, result.get("models"))


def check(client_factory: Callable | None = None) -> dict:
    """Run one check now, cache and return the result. Never raises."""
    global _state
    if settings.llm_provider != "groq":
        result = {
            "status": "skipped",
            "reason": f"model check covers the groq provider only (provider={settings.llm_provider})",
            "models": {},
        }
    else:
        wanted = configured_models()
        try:
            client = (client_factory or _default_client)()
            available = {m.id for m in client.models.list().data}
        except Exception as err:  # noqa: BLE001  (classified below, never re-raised)
            kind = type(err).__name__
            code = getattr(err, "status_code", None)
            if _is_auth_error(err):
                result = {
                    "status": "degraded",
                    "reason": f"Groq rejected the API key when listing models ({kind} {code})",
                    "models": {role: "unknown" for role in wanted},
                }
            else:
                result = {
                    "status": "unknown",
                    "reason": f"Groq model list unreachable ({kind}{f' {code}' if code else ''}); availability unknown",
                    "models": {role: "unknown" for role in wanted},
                }
        else:
            models = {role: ("available" if m in available else "unavailable") for role, m in wanted.items()}
            missing = sorted({m for m in wanted.values() if m not in available})
            result = {
                "status": "degraded" if missing else "ok",
                "reason": (
                    f"configured model(s) not available to this API key: {', '.join(missing)}"
                    if missing
                    else None
                ),
                "models": models,
            }
    result["checked_at"] = time.time()
    with _lock:
        _state = result
    _log(result)
    return result


def _stale(state: dict, now: float) -> bool:
    if state["status"] == "skipped":
        return False
    if state["checked_at"] is None:
        return True
    ttl = settings.model_check_retry_s if state["status"] == "unknown" else settings.model_check_ttl_s
    return now - state["checked_at"] >= ttl


def refresh_in_background() -> bool:
    """Start one background check unless one is already running."""
    global _refreshing
    with _lock:
        if _refreshing:
            return False
        _refreshing = True

    def run():
        global _refreshing
        try:
            check()
        finally:
            with _lock:
                _refreshing = False

    threading.Thread(target=run, name="model-check", daemon=True).start()
    return True


def snapshot() -> dict:
    """Cached result for /health; kicks a background refresh when stale."""
    with _lock:
        state = dict(_state)
    if _stale(state, time.time()):
        refresh_in_background()
    return state
