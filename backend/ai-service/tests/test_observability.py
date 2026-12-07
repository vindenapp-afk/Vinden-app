"""Observability: hatch.* logging levels and the llm_usage telemetry line.

Run inside the image:
  docker run --rm -v "$PWD/backend/ai-service:/app" -w /app hatch-ai:dev python -m pytest -q
"""
import io
import logging
import time
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.config import Settings, settings
from app.logging_setup import HATCH_LOGGER, configure_logging
from app.usage import log_usage


@pytest.fixture
def hatch_log():
    """Point the hatch handler at a buffer for one test, then restore stdout."""
    buf = io.StringIO()

    def use(level="INFO"):
        configure_logging(level, stream=buf)
        return buf

    yield use
    configure_logging(settings.log_level)


def completion(usage=None, content='{"ok": true}', reasoning=None, finish="stop"):
    msg = SimpleNamespace(content=content, reasoning=reasoning)
    return SimpleNamespace(usage=usage, choices=[SimpleNamespace(finish_reason=finish, message=msg)])


# ---- F2: logging levels ----------------------------------------------------

def test_log_level_defaults_to_info():
    assert Settings(_env_file=None, app_env="test").log_level == "INFO"


def test_log_level_is_read_from_env_and_normalised(monkeypatch):
    monkeypatch.setenv("LOG_LEVEL", " warning ")
    assert Settings(_env_file=None, app_env="test").log_level == "WARNING"


def test_unknown_log_level_is_refused():
    with pytest.raises(ValidationError):
        Settings(_env_file=None, app_env="test", log_level="LOUD")


def test_service_import_configures_hatch_at_info():
    import app.main  # noqa: F401  (configures logging on import)

    assert logging.getLogger("hatch.llm.usage").getEffectiveLevel() == logging.INFO
    handlers = [h for h in logging.getLogger(HATCH_LOGGER).handlers if getattr(h, "_hatch_handler", False)]
    assert len(handlers) == 1 and isinstance(handlers[0], logging.StreamHandler)


def test_configure_logging_is_idempotent():
    configure_logging("INFO")
    configure_logging("INFO")
    handlers = [h for h in logging.getLogger(HATCH_LOGGER).handlers if getattr(h, "_hatch_handler", False)]
    assert len(handlers) == 1


def test_llm_usage_line_reaches_the_handler_at_info(hatch_log):
    buf = hatch_log("INFO")
    usage = SimpleNamespace(prompt_tokens=10, completion_tokens=20, total_tokens=30)
    log_usage("classify", "m-fast", completion(usage), time.monotonic())
    line = buf.getvalue()
    assert "INFO hatch.llm.usage llm_usage operation=classify model=m-fast attempt=1" in line
    assert "prompt_tokens=10 completion_tokens=20" in line and "total_tokens=30" in line


def test_log_level_warning_silences_usage(hatch_log):
    buf = hatch_log("WARNING")
    log_usage("classify", "m", completion(SimpleNamespace(prompt_tokens=1)), time.monotonic())
    assert buf.getvalue() == ""


# ---- F7: reasoning tokens --------------------------------------------------

REASONING_TEXT = "Hidden chain about Wren Tester and the secret marker 7f3a"


def test_reasoning_tokens_are_logged_apart_from_completion_tokens(hatch_log):
    buf = hatch_log()
    usage = SimpleNamespace(
        prompt_tokens=112, completion_tokens=70, total_tokens=182,
        completion_tokens_details=SimpleNamespace(reasoning_tokens=55),
    )
    log_usage("analyze_pdf", "m-analysis", completion(usage, reasoning=REASONING_TEXT), time.monotonic())
    line = buf.getvalue()
    assert "completion_tokens=70 reasoning_tokens=55 answer_tokens=15 total_tokens=182" in line
    assert REASONING_TEXT not in line and "Wren Tester" not in line and "7f3a" not in line


def test_reasoning_tokens_from_dict_shaped_usage(hatch_log):
    buf = hatch_log()
    usage = {"prompt_tokens": 5, "completion_tokens": 9, "total_tokens": 14,
             "completion_tokens_details": {"reasoning_tokens": 4}}
    log_usage("classify", "m", completion(usage), time.monotonic())
    assert "completion_tokens=9 reasoning_tokens=4 answer_tokens=5" in buf.getvalue()


@pytest.mark.parametrize("usage", [
    SimpleNamespace(prompt_tokens=7, completion_tokens=3, total_tokens=10),  # Bedrock / non-reasoning
    SimpleNamespace(prompt_tokens=0, completion_tokens=0, total_tokens=0),  # fake provider
    SimpleNamespace(prompt_tokens=7, completion_tokens=3, total_tokens=10, completion_tokens_details=None),
    None,  # provider returned no usage at all
])
def test_missing_reasoning_field_is_reported_as_none(hatch_log, usage):
    buf = hatch_log()
    log_usage("classify", "m", completion(usage), time.monotonic())
    assert "reasoning_tokens=None answer_tokens=None" in buf.getvalue()


def test_real_call_path_logs_counts_but_never_reasoning_or_document(hatch_log):
    """The app's own JSON-mode call with a reasoning-model-shaped answer."""
    from app.vinden import llm as V

    document = "Abstract\nConfidential marker 9q2z inside the document body."
    usage = SimpleNamespace(prompt_tokens=300, completion_tokens=120, total_tokens=420,
                            completion_tokens_details=SimpleNamespace(reasoning_tokens=100))

    class Client:
        def __init__(self):
            self.chat = self.completions = self

        def create(self, **kw):
            return completion(usage, content='{"category": "Research Report", "confidence": 0.9}',
                              reasoning=REASONING_TEXT + " quoting: " + document)

    buf = hatch_log()
    assert V.classify(document, client=Client()).category == "Research Report"
    line = buf.getvalue()
    assert "operation=classify" in line and "reasoning_tokens=100 answer_tokens=20" in line
    for leaked in (REASONING_TEXT, "9q2z", "Abstract", document):
        assert leaked not in line
