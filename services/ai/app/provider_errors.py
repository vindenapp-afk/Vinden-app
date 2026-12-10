"""LLM provider error taxonomy.

Every route that calls the model can fail inside the provider SDK. Before this
module those exceptions escaped as HTTP 500, so the Nest worker retried a
rejected API key three times and then told the user to fix their work. Here
each provider failure is classified once and answered with a stable,
machine-readable body that the caller can act on:

    reason                 http  retryable  meaning
    llm_auth_failed        503   no         key rejected (401/403): configuration
    llm_model_unavailable  503   no         model missing or retired: configuration
    llm_request_rejected   503   no         provider refused the request shape (other 4xx)
    llm_rate_limited       429   yes        provider 429; Retry-After is passed on
    llm_timeout            503   yes        provider did not answer in time
    llm_unavailable        503   yes        connection failure or provider 5xx
    llm_invalid_output     502   once       model answer was not usable JSON

`provider_config` is true for the two configuration reasons: those runs can
only succeed after an operator fixes the key or the model ids, and they are
the only ones the Nest recovery command requeues.

Retries are owned by the caller (BullMQ in Nest), so the SDK clients are built
with zero retries (config.llm_max_retries). Logs carry the reason, the
provider status code and the exception type, never the provider's message or
body, which may echo request content.
"""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from email.utils import parsedate_to_datetime

from .config import STRICT_MODEL_ENVS, settings

log = logging.getLogger("hatch.llm.errors")

PROVIDER_CONFIG_REASONS = frozenset({"llm_auth_failed", "llm_model_unavailable"})

# A provider-sent Retry-After above this is clamped: the caller's job budget
# is minutes, not hours, and a later attempt can always be scheduled again.
MAX_RETRY_AFTER_S = 120.0

_MODEL_CODES = frozenset({"model_not_found", "model_decommissioned", "model_not_active", "invalid_model"})
_INVALID_OUTPUT_CODES = frozenset({"json_validate_failed", "output_parse_failed"})

_BEDROCK_AUTH = frozenset({
    "AccessDeniedException", "UnrecognizedClientException", "ExpiredTokenException",
    "InvalidSignatureException", "IncompleteSignature", "MissingAuthenticationToken",
})
_BEDROCK_THROTTLE = frozenset({"ThrottlingException", "TooManyRequestsException", "ServiceQuotaExceededException"})
_BEDROCK_TRANSIENT = frozenset({
    "ModelTimeoutException", "ServiceUnavailableException", "InternalServerException",
    "ModelNotReadyException", "ModelErrorException",
})


@dataclass(frozen=True)
class ProviderFailure:
    reason: str
    retryable: bool
    http_status: int
    provider_status: int | None = None
    retry_after_s: float | None = None
    error_type: str = ""

    @property
    def provider_config(self) -> bool:
        return self.reason in PROVIDER_CONFIG_REASONS

    def body(self) -> dict:
        return {
            "reason": self.reason,
            "retryable": self.retryable,
            "provider_config": self.provider_config,
            "provider_status": self.provider_status,
            "retry_after_s": self.retry_after_s,
        }

    def headers(self) -> dict[str, str]:
        if self.retry_after_s is None:
            return {}
        return {"Retry-After": str(max(1, int(round(self.retry_after_s))))}


def _failure(reason: str, err: BaseException, status: int | None = None, retry_after: float | None = None) -> ProviderFailure:
    retryable = reason in ("llm_rate_limited", "llm_timeout", "llm_unavailable", "llm_invalid_output")
    http = 429 if reason == "llm_rate_limited" else 502 if reason == "llm_invalid_output" else 503
    return ProviderFailure(reason, retryable, http, status, retry_after, type(err).__name__)


def parse_retry_after(value: str | None, now: float | None = None) -> float | None:
    """Seconds from a Retry-After header (delta-seconds or HTTP date), clamped."""
    if not value:
        return None
    value = value.strip()
    try:
        secs = float(value)
    except ValueError:
        try:
            secs = parsedate_to_datetime(value).timestamp() - (now if now is not None else time.time())
        except (TypeError, ValueError, IndexError, OverflowError):
            return None
    if secs != secs:  # NaN
        return None
    return min(max(secs, 0.0), MAX_RETRY_AFTER_S)


def _error_code(err: BaseException) -> str | None:
    """The provider's machine code, wherever this SDK version put it."""
    code = getattr(err, "code", None)
    if isinstance(code, str):
        return code
    body = getattr(err, "body", None)
    if isinstance(body, dict):
        inner = body.get("error", body)
        if isinstance(inner, dict) and isinstance(inner.get("code"), str):
            return inner["code"]
    return None


def _classify_groq(err: BaseException) -> ProviderFailure | None:
    import groq

    if isinstance(err, groq.APITimeoutError):  # subclass of APIConnectionError: check first
        return _failure("llm_timeout", err)
    if isinstance(err, groq.APIConnectionError):
        return _failure("llm_unavailable", err)
    if isinstance(err, groq.APIResponseValidationError):
        return _failure("llm_invalid_output", err, getattr(err, "status_code", None))
    if not isinstance(err, groq.APIStatusError):
        return None
    status = err.status_code
    code = _error_code(err)
    if status in (401, 403):
        return _failure("llm_auth_failed", err, status)
    if status == 404 or code in _MODEL_CODES:
        return _failure("llm_model_unavailable", err, status)
    if status == 429:
        headers = getattr(getattr(err, "response", None), "headers", None) or {}
        return _failure("llm_rate_limited", err, status, parse_retry_after(headers.get("retry-after")))
    if code in _INVALID_OUTPUT_CODES:
        return _failure("llm_invalid_output", err, status)
    if status in (408, 409) or status >= 500:
        return _failure("llm_unavailable", err, status)
    return _failure("llm_request_rejected", err, status)


def _classify_bedrock(err: BaseException) -> ProviderFailure | None:
    names = {c.__name__ for c in type(err).__mro__}
    if names & {"EndpointConnectionError", "ConnectionClosedError", "ConnectTimeoutError"}:
        return _failure("llm_unavailable", err)
    if names & {"ReadTimeoutError"}:
        return _failure("llm_timeout", err)
    response = getattr(err, "response", None)
    if "ClientError" not in names or not isinstance(response, dict):
        return None
    code = (response.get("Error") or {}).get("Code") or ""
    meta = response.get("ResponseMetadata") or {}
    status = meta.get("HTTPStatusCode")
    message = str((response.get("Error") or {}).get("Message") or "").lower()
    if code in _BEDROCK_AUTH:
        return _failure("llm_auth_failed", err, status)
    if code == "ResourceNotFoundException" or (code == "ValidationException" and "model" in message and ("identifier" in message or "not found" in message or "access" in message)):
        return _failure("llm_model_unavailable", err, status)
    if code in _BEDROCK_THROTTLE:
        headers = meta.get("HTTPHeaders") or {}
        return _failure("llm_rate_limited", err, status, parse_retry_after(headers.get("retry-after")))
    if code in _BEDROCK_TRANSIENT or (isinstance(status, int) and status >= 500):
        return _failure("llm_unavailable", err, status)
    return _failure("llm_request_rejected", err, status)


def classify(err: BaseException) -> ProviderFailure | None:
    """The taxonomy entry for a provider SDK exception; None if it is not one."""
    return _classify_groq(err) or _classify_bedrock(err)


def log_failure(f: ProviderFailure, path: str) -> None:
    strict = settings.app_env in STRICT_MODEL_ENVS
    level = logging.ERROR if (f.provider_config and strict) else logging.WARNING
    log.log(
        level,
        "llm_provider_error reason=%s retryable=%s provider_config=%s provider_status=%s "
        "retry_after_s=%s error_type=%s provider=%s path=%s",
        f.reason, f.retryable, f.provider_config, f.provider_status,
        f.retry_after_s, f.error_type, settings.llm_provider, path,
    )
