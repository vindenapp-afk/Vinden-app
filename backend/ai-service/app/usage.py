"""LLM usage telemetry.

One structured log line per completion so token spend can be measured from real
traffic instead of estimated: calls per user action, prompt/completion tokens
and latency per model. Contains no prompt or document text.
"""
import logging
import time

logger = logging.getLogger("hatch.llm.usage")


def log_usage(operation: str, model: str, completion, started_at: float, attempt: int = 1) -> None:
    usage = getattr(completion, "usage", None)
    logger.info(
        "llm_usage operation=%s model=%s attempt=%d prompt_tokens=%s completion_tokens=%s "
        "total_tokens=%s latency_ms=%d finish_reason=%s",
        operation,
        model,
        attempt,
        getattr(usage, "prompt_tokens", None),
        getattr(usage, "completion_tokens", None),
        getattr(usage, "total_tokens", None),
        int((time.monotonic() - started_at) * 1000),
        getattr(getattr(completion, "choices", [None])[0], "finish_reason", None),
    )
