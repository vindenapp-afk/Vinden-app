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
