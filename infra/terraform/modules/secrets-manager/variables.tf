variable "project" {
  type    = string
  default = "hatch"
}

variable "environment" {
  type = string
}

variable "initial_secrets" {
  description = "Initial JSON secrets (ignored after first apply — managed out-of-band)"
  type        = map(string)
  sensitive   = true
  default = {
    DATABASE_URL        = "placeholder"
    DIRECT_DATABASE_URL = "placeholder"
    REDIS_CACHE_URL     = "placeholder"
    REDIS_QUEUE_URL     = "placeholder"
    S3_BUCKET           = "placeholder"
    S3_REGION           = "ap-south-1"
    CLOUDFRONT_DOMAIN   = "placeholder"
    # Shorter than the 32-char minimum on purpose: an unset secret must fail the
    # config guard at boot, never run with a guessable signing key.
    JWT_SECRET       = "placeholder"
    AI_SERVICE_URL   = "placeholder"
    AI_SERVICE_TOKEN = "placeholder"
    SMTP_URL         = "placeholder"
    MAIL_FROM        = "Hatch <no-reply@example.com>"
    # "log" = notifications are not delivered; set "fcm" + the JSON for real push.
    PUSH_DRIVER              = "log"
    FCM_SERVICE_ACCOUNT_JSON = ""
    CORS_ORIGINS             = ""
    GOOGLE_CLIENT_ID         = ""

    # ---- hatch-ai container (Python side) ----
    # The key must EXIST in this JSON even when unset: ECS resolves every
    # `valueFrom` at task start and fails the task if one is missing, so an
    # absent optional key is a crashloop, not a degraded feature.
    #
    # SERVICE_TOKEN must equal AI_SERVICE_TOKEN above — same shared secret,
    # different name on each side of the call.
    GROQ_API_KEY  = "placeholder"
    SERVICE_TOKEN = "placeholder"
    # Optional: empty is valid. GOOGLE_API_KEY empty ⇒ Google Docs/Slides
    # ownership degrades to byline-only. PINECONE_API_KEY empty ⇒ /v1/embed
    # 503s and job matching falls back to lexical-only.
    GOOGLE_API_KEY   = ""
    PINECONE_API_KEY = ""
  }
}
