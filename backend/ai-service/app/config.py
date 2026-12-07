"""AI service config (pydantic-settings). Merges resume-parse + vinden
verification. The Groq key lives ONLY here, never in Nest."""
from typing import Literal

from pydantic import field_validator, model_validator

# Model id reported (in /health, responses and stored reports) when the fake
# provider is active, so fake output is never mistaken for a real model's.
FAKE_MODEL_ID = "fake-deterministic-v1"
# Environments where LLM_PROVIDER=fake may start. Anything else, including an
# unset APP_ENV, is treated as production and refuses the fake provider.
FAKE_ALLOWED_ENVS = ("development", "test")
# Environments that must name their Groq models explicitly. Repository defaults
# are a development convenience; a deployed service never falls back to them.
STRICT_MODEL_ENVS = ("staging", "production")
GROQ_MODEL_ENV_VARS = {
    "groq_model": "GROQ_MODEL",
    "groq_model_fast": "GROQ_MODEL_FAST",
    "groq_model_analysis": "GROQ_MODEL_ANALYSIS",
}
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # hide_input_in_errors: a startup ValidationError must never print the
    # input values, which include GROQ_API_KEY and other secrets.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    # Deployment environment. Defaults to production so that a missing value
    # can never unlock test-only behaviour or the repository model defaults.
    app_env: Literal["development", "test", "staging", "production"] = "production"
    # Provider switches. Defaults keep today's behaviour (Groq + Pinecone).
    # `bedrock` uses the task's IAM role: no API key to store or leak.
    # `fake` is a deterministic, offline stand-in for local/E2E runs only
    # (app/fake_llm.py); it is refused unless APP_ENV is development or test.
    llm_provider: Literal["groq", "bedrock", "fake"] = "groq"
    # Level for the service's own `hatch.*` loggers (app/logging_setup.py).
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    embed_provider: Literal["pinecone", "bedrock"] = "pinecone"
    aws_region: str = "ap-south-1"
    bedrock_region: str = ""  # empty => aws_region
    # Confirm availability per region in the Bedrock console before enabling.
    bedrock_model: str = "meta.llama3-70b-instruct-v1:0"  # resume keywords
    bedrock_model_fast: str = "meta.llama3-8b-instruct-v1:0"  # verification classify
    bedrock_model_analysis: str = "meta.llama3-70b-instruct-v1:0"  # verification analysis
    bedrock_embed_model: str = "amazon.titan-embed-text-v2:0"
    # AI interview speech adapters, tried in order (app/interview/providers.py).
    # Only fake providers exist until real STT/TTS keys are chosen.
    interview_stt_providers: list[str] = ["fake-stt"]
    interview_tts_providers: list[str] = ["fake-tts"]

    groq_api_key: str = ""
    service_token: str = "dev-ai-service-token"
    # Resume keywords (single model).
    groq_model: str = "llama-3.1-8b-instant"
    # Vinden verification (two models: fast for classification, analysis for complexity).
    groq_model_fast: str = "llama-3.1-8b-instant"
    groq_model_analysis: str = "llama-3.3-70b-versatile"
    # Startup/health check that the configured Groq models exist for this key
    # (app/model_check.py). TTLs are seconds; the list call has its own timeout.
    model_check_ttl_s: int = 600
    model_check_retry_s: int = 60
    model_check_timeout_s: float = 5.0
    # Hard ceiling on completion length. Every prompt asks for a small JSON object
    # (<= 20 skill scores / <= 15-item lists ~ well under 1k tokens); without a cap a
    # hostile document can steer the model into a long, slow, billable completion.
    llm_max_output_tokens: int = 2048
    # Retry ownership: the Nest worker (BullMQ) retries whole verification and
    # resume jobs, so the provider SDKs make exactly one attempt per call;
    # otherwise SDK retries x BullMQ attempts multiply. Per-call timeout keeps
    # the worst document route (up to 6 sequential calls: three operations,
    # each with one corrective re-ask) inside Nest's 120 s sidecar timeout.
    llm_max_retries: int = 0
    llm_timeout_s: float = 20.0
    resume_max_output_tokens: int = 1024
    port: int = 8000
    max_file_mb: int = 25
    max_text_chars: int = 12000
    # GitHub clone caps (vinden only).
    clone_depth: int = 200
    clone_timeout_s: int = 60
    clone_max_mb: int = 200
    http_timeout_s: int = 30
    # Code-sample tarball cap (compressed) --- larger snapshots skip the sample.
    code_tarball_max_mb: int = 40
    # Hatch-owned Google API key (Drive files.get on public files --- NOT user
    # OAuth). Empty => gdrive ownership degrades to byline-only.
    google_api_key: str = ""
    # Pinecone Inference --- embeddings ONLY (no Pinecone index; vectors are
    # stored in Postgres/pgvector so ranking can join the filtered feed query).
    # Empty => /v1/embed 503s and job matching degrades to lexical-only.
    pinecone_api_key: str = ""
    pinecone_embed_model: str = "llama-text-embed-v2"
    # Must equal the vector(N) column width in the Nest migration. Changing it
    # invalidates every stored vector --- re-embed before flipping this.
    embed_dimension: int = 1024

    @field_validator("log_level", mode="before")
    @classmethod
    def _upper_log_level(cls, v):
        return v.strip().upper() if isinstance(v, str) else v

    @model_validator(mode="after")
    def _active_llm_models(self) -> "Settings":
        # Staging/production must name every Groq model. A default here would
        # be a model nobody chose for that deployment (and may not exist for
        # its key), so a missing value refuses to start instead.
        if self.llm_provider == "groq" and self.app_env in STRICT_MODEL_ENVS:
            missing = [
                env
                for field, env in GROQ_MODEL_ENV_VARS.items()
                if field not in self.model_fields_set or not str(getattr(self, field)).strip()
            ]
            if missing:
                raise ValueError(
                    f"APP_ENV={self.app_env} requires {', '.join(missing)} to be set explicitly; "
                    "repository model defaults are only used in development and test; refusing to start"
                )
        # Call sites and /health read groq_model*; under Bedrock those names
        # carry the active Bedrock model ids so nothing else has to branch.
        if self.llm_provider == "fake":
            if self.app_env not in FAKE_ALLOWED_ENVS:
                raise ValueError(
                    "LLM_PROVIDER=fake is only allowed with APP_ENV=development or "
                    f"APP_ENV=test (got APP_ENV={self.app_env}); refusing to start"
                )
            self.groq_model = FAKE_MODEL_ID
            self.groq_model_fast = FAKE_MODEL_ID
            self.groq_model_analysis = FAKE_MODEL_ID
        if self.llm_provider == "bedrock":
            self.groq_model = self.bedrock_model
            self.groq_model_fast = self.bedrock_model_fast
            self.groq_model_analysis = self.bedrock_model_analysis
        return self


settings = Settings()
