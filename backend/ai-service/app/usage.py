"""LLM usage telemetry.

One structured log line per completion so token spend can be measured from real
traffic instead of estimated: calls per user action, prompt/completion tokens
and latency per model. Contains no prompt or document text.

Token fields:
- completion_tokens: everything the provider billed as output, INCLUDING any
  hidden reasoning (reasoning models such as gpt-oss spend most of it there).
- reasoning_tokens: the reasoning share of completion_tokens, when the provider
  reports it (Groq: usage.completion_tokens_details.reasoning_tokens). None means
  "not reported" (Bedrock, the fake provider, non-reasoning models), not zero.
- answer_tokens: completion_tokens - reasoning_tokens, the visible answer; None
  whenever reasoning_tokens is None.

Never logged: the reasoning text itself (message.reasoning). It can quote the
document, so only its token count leaves the process.
"""
import logging
import time

logger = logging.getLogger("hatch.llm.usage")


def _field(obj, name):
    if obj is None:
        return None
    if isinstance(obj, dict):
        return obj.get(name)
    return getattr(obj, name, None)


def _int_or_none(v):
    return v if isinstance(v, int) and not isinstance(v, bool) else None


def reasoning_tokens(usage) -> int | None:
    """Reasoning tokens from a provider usage object or dict, else None."""
    return _int_or_none(_field(_field(usage, "completion_tokens_details"), "reasoning_tokens"))


def log_usage(operation: str, model: str, completion, started_at: float, attempt: int = 1) -> None:
    usage = getattr(completion, "usage", None)
    completion_tokens = _field(usage, "completion_tokens")
    reasoning = reasoning_tokens(usage)
    answer = (
        completion_tokens - reasoning
        if reasoning is not None and _int_or_none(completion_tokens) is not None
        else None
    )
    logger.info(
        "llm_usage operation=%s model=%s attempt=%d prompt_tokens=%s completion_tokens=%s "
        "reasoning_tokens=%s answer_tokens=%s total_tokens=%s latency_ms=%d finish_reason=%s",
        operation,
        model,
        attempt,
        _field(usage, "prompt_tokens"),
        completion_tokens,
        reasoning,
        answer,
        _field(usage, "total_tokens"),
        int((time.monotonic() - started_at) * 1000),
        getattr(getattr(completion, "choices", [None])[0], "finish_reason", None),
    )
