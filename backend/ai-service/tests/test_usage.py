import logging
import time
from types import SimpleNamespace

from app.usage import log_usage


def _completion(prompt=120, completion=45, finish="stop"):
    return SimpleNamespace(
        usage=SimpleNamespace(prompt_tokens=prompt, completion_tokens=completion, total_tokens=prompt + completion),
        choices=[SimpleNamespace(finish_reason=finish)],
    )


def test_usage_line_carries_token_counts_and_no_content(caplog):
    with caplog.at_level(logging.INFO, logger="hatch.llm.usage"):
        log_usage("classify", "llama-3.1-8b-instant", _completion(), time.monotonic() - 0.25, attempt=1)

    line = caplog.records[-1].getMessage()
    assert "operation=classify" in line
    assert "model=llama-3.1-8b-instant" in line
    assert "prompt_tokens=120" in line
    assert "completion_tokens=45" in line
    assert "total_tokens=165" in line
    assert "finish_reason=stop" in line


def test_truncated_completions_are_visible(caplog):
    with caplog.at_level(logging.INFO, logger="hatch.llm.usage"):
        log_usage("score_skills", "m", _completion(finish="length"), time.monotonic())
    assert "finish_reason=length" in caplog.records[-1].getMessage()


def test_missing_usage_does_not_raise(caplog):
    bare = SimpleNamespace(choices=[SimpleNamespace(finish_reason=None)])
    with caplog.at_level(logging.INFO, logger="hatch.llm.usage"):
        log_usage("x", "m", bare, time.monotonic())
    assert "prompt_tokens=None" in caplog.records[-1].getMessage()
