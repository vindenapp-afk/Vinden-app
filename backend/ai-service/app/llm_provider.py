"""LLM client factory: Groq (default) or Amazon Bedrock.

The vinden and resume modules were written against the Groq SDK surface
(`client.chat.completions.create(...)` returning `choices[0].message.content`
and `usage`). The Bedrock adapter below presents exactly that surface on top of
the Converse API, so switching provider is `LLM_PROVIDER=bedrock` and no call
site changes. Bedrock auth is the task's IAM role: no API key exists to leak.

Model ids come from `bedrock_model*` (see config); availability differs per
region, so confirm them in the Bedrock console for AWS_REGION before flipping.
"""
from __future__ import annotations

import re
from types import SimpleNamespace
from typing import Any

from .config import settings

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


def _json_only(text: str) -> str:
    """Llama-family models sometimes wrap JSON in prose or code fences."""
    text = _FENCE.sub("", (text or "").strip())
    start, end = text.find("{"), text.rfind("}")
    return text[start : end + 1] if start != -1 and end > start else text


class _Completions:
    def __init__(self, runtime_factory) -> None:
        self._runtime_factory = runtime_factory

    def create(
        self,
        *,
        model: str,
        messages: list[dict[str, str]],
        temperature: float = 0,
        max_tokens: int = 1024,
        response_format: dict[str, Any] | None = None,
        **_ignored: Any,
    ):
        system: list[dict[str, str]] = []
        turns: list[dict[str, Any]] = []
        for m in messages:
            if m["role"] == "system":
                system.append({"text": m["content"]})
            else:
                turns.append({"role": m["role"], "content": [{"text": m["content"]}]})
        if response_format and response_format.get("type") == "json_object":
            system.append({"text": "Respond with a single valid JSON object and nothing else."})

        out = self._runtime_factory().converse(
            modelId=model,
            system=system,
            messages=turns,
            inferenceConfig={"temperature": temperature, "maxTokens": max_tokens},
        )
        parts = out["output"]["message"]["content"]
        text = "".join(p.get("text", "") for p in parts)
        usage = out.get("usage", {})
        return SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(content=_json_only(text)),
                    finish_reason=out.get("stopReason"),
                )
            ],
            usage=SimpleNamespace(
                prompt_tokens=usage.get("inputTokens"),
                completion_tokens=usage.get("outputTokens"),
                total_tokens=usage.get("totalTokens"),
            ),
        )


class BedrockChatClient:
    """Groq-shaped facade over bedrock-runtime Converse."""

    def __init__(self) -> None:
        self._runtime = None
        self.chat = SimpleNamespace(completions=_Completions(self._get_runtime))

    def _get_runtime(self):
        if self._runtime is None:
            import boto3
            from botocore.config import Config

            self._runtime = boto3.client(
                "bedrock-runtime",
                region_name=settings.bedrock_region or settings.aws_region,
                config=Config(
                    read_timeout=settings.llm_timeout_s,
                    # total_max_attempts counts the first call (botocore's
                    # max_attempts would not): retries are BullMQ's.
                    retries={"total_max_attempts": settings.llm_max_retries + 1, "mode": "standard"},
                ),
            )
        return self._runtime


def make_client():
    """The provider client for the configured `llm_provider`.

    Exactly one provider per process, chosen at startup. There is no fallback:
    a Groq or Bedrock failure surfaces as an error, never as fake output.
    """
    if settings.llm_provider == "fake":
        # config.Settings already refuses this outside development/test at
        # startup; check again here so a mutated settings object cannot slip by.
        from .config import FAKE_ALLOWED_ENVS
        from .fake_llm import FakeChatClient

        if settings.app_env not in FAKE_ALLOWED_ENVS:
            raise RuntimeError("LLM_PROVIDER=fake refused: APP_ENV is not development or test")

        return FakeChatClient()
    if settings.llm_provider == "bedrock":
        return BedrockChatClient()
    from groq import Groq

    # No SDK retries (BullMQ in Nest owns them, see config.llm_max_retries);
    # failures are classified by app/provider_errors.py.
    return Groq(
        api_key=settings.groq_api_key,
        max_retries=settings.llm_max_retries,
        timeout=settings.llm_timeout_s,
    )
