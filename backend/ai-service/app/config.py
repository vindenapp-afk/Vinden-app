"""AI service config (pydantic-settings). Merges resume-parse + vinden
verification. The Groq key lives ONLY here, never in Nest."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    groq_api_key: str = ""
    service_token: str = "dev-ai-service-token"
    # Resume keywords (single model).
    groq_model: str = "llama-3.1-8b-instant"
    # Vinden verification (two models: fast for classification, analysis for complexity).
    groq_model_fast: str = "llama-3.1-8b-instant"
    groq_model_analysis: str = "llama-3.3-70b-versatile"
    # Hard ceiling on completion length. Every prompt asks for a small JSON object
    # (<= 20 skill scores / <= 15-item lists ~ well under 1k tokens); without a cap a
    # hostile document can steer the model into a long, slow, billable completion.
    llm_max_output_tokens: int = 2048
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


settings = Settings()
