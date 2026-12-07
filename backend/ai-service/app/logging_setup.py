"""Explicit logging for the service's own `hatch.*` loggers.

uvicorn configures only its own loggers, so without this the root logger stays
at WARNING and every INFO line from the app (the `llm_usage` telemetry in
particular) is silently dropped. LOG_LEVEL (default INFO) sets the level; lines
go to stdout so `docker logs` and the container log driver pick them up.

What may be logged is decided at each call site, not here: no document text,
prompts, API keys or model reasoning content anywhere under `hatch.*`.
"""
import logging
import sys

HATCH_LOGGER = "hatch"
_FORMAT = "%(asctime)s %(levelname)s %(name)s %(message)s"


def configure_logging(level: str, stream=None) -> logging.Logger:
    """Set the `hatch` logger level and give it exactly one stdout handler.

    Idempotent: calling it again replaces the handler instead of stacking a
    second one. `stream` is for tests; production always uses stdout.
    """
    logger = logging.getLogger(HATCH_LOGGER)
    logger.setLevel(level)
    for h in [h for h in logger.handlers if getattr(h, "_hatch_handler", False)]:
        logger.removeHandler(h)
    handler = logging.StreamHandler(stream if stream is not None else sys.stdout)
    handler._hatch_handler = True  # type: ignore[attr-defined]
    handler.setFormatter(logging.Formatter(_FORMAT))
    logger.addHandler(handler)
    return logger
