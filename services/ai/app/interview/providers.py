"""Speech adapters with an ordered fallback chain.

Only fake providers exist today (no keys yet). Each provider reports usage in
its billing unit; Nest owns the prices. A real provider is added by
implementing the same two-method shape and listing it in the chain config.
"""
import logging
import math
import re
from typing import Callable, Protocol, TypeVar

logger = logging.getLogger("hatch.interview.providers")

WORDS_PER_SECOND = 2.5  # typical speech rate, for text-mode duration estimates


class ProviderUnavailable(Exception):
    """A provider failed in a way the next provider in the chain may not."""


class SttProvider(Protocol):
    name: str

    def transcribe(self, text_or_audio: str) -> tuple[str, float]:
        """-> (transcript, seconds of audio billed)"""
        ...


class TtsProvider(Protocol):
    name: str

    def synthesize(self, text: str) -> tuple[bytes | None, float]:
        """-> (audio or None, characters billed)"""
        ...


class FakeStt:
    """Text mode: the typed answer is the transcript; billed as if spoken."""

    name = "fake-stt"

    def transcribe(self, text_or_audio: str) -> tuple[str, float]:
        words = len(re.findall(r"\S+", text_or_audio))
        return text_or_audio.strip(), max(1.0, math.ceil(words / WORDS_PER_SECOND))


class FakeTts:
    """No audio is produced; billed by characters like a real TTS."""

    name = "fake-tts"

    def synthesize(self, text: str) -> tuple[bytes | None, float]:
        return None, float(len(text))


STT_PROVIDERS: dict[str, SttProvider] = {"fake-stt": FakeStt()}
TTS_PROVIDERS: dict[str, TtsProvider] = {"fake-tts": FakeTts()}

P = TypeVar("P")
R = TypeVar("R")


def with_fallback(names: list[str], registry: dict[str, P], call: Callable[[P], R]) -> tuple[str, R]:
    """Try providers in order; the first success wins. Unknown names are
    skipped. Raises ProviderUnavailable when every provider failed."""
    last: Exception | None = None
    for name in names:
        provider = registry.get(name)
        if provider is None:
            logger.warning("interview provider %s not available; skipping", name)
            continue
        try:
            return name, call(provider)
        except ProviderUnavailable as e:
            logger.warning("interview provider %s failed; trying the next one", name)
            last = e
    raise ProviderUnavailable(f"all providers failed ({len(names)} tried)") from last
