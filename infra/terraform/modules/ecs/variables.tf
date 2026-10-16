variable "project" {
  type    = string
  default = "hatch"
}

variable "environment" {
  type = string
}

variable "aws_region" {
  type    = string
  default = "ap-south-1"
}

variable "cluster_name" {
  type    = string
  default = "hatch"
}

variable "vpc_id" {
  type = string
}

variable "public_subnet_ids" {
  type = list(string)
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "app_security_group_id" {
  type = string
}

variable "alb_security_group_id" {
  type = string
}

variable "ecr_api_url" {
  type = string
}

variable "ecr_ai_url" {
  type = string
}

variable "api_image_digest" {
  description = "Published API image digest used by API, worker, and migration tasks"
  type        = string

  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.api_image_digest))
    error_message = "api_image_digest must be a sha256 image digest."
  }
}

variable "ai_image_digest" {
  description = "Published AI image digest"
  type        = string

  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.ai_image_digest))
    error_message = "ai_image_digest must be a sha256 image digest."
  }
}

variable "service_discovery_namespace" {
  description = "Private DNS namespace for internal service-to-service calls (AI_SERVICE_URL resolves here)"
  type        = string
  default     = "hatch.local"
}

variable "secrets_arn" {
  type = string
}

variable "s3_bucket_arn" {
  type = string
}

variable "acm_certificate_arn" {
  description = "ACM certificate (same region) for the ALB HTTPS listener. Empty = HTTP-only ALB (staging without a domain: CloudFront still terminates HTTPS for users and reaches the ALB over HTTP inside AWS). Production environments require it."
  type        = string
  default     = ""
}

variable "secret_keys" {
  description = "Keys that must exist in the Secrets Manager JSON; each is injected as an env var into api/worker/migrate. ECS fails the task at start if a key is missing, so optional values are present with an empty string."
  type        = map(string)
  default = {
    # data plane
    DATABASE_URL        = ""
    DIRECT_DATABASE_URL = ""
    REDIS_CACHE_URL     = ""
    REDIS_QUEUE_URL     = ""
    # storage / CDN
    S3_BUCKET         = ""
    S3_REGION         = ""
    CLOUDFRONT_DOMAIN = ""
    # auth: >= 32 random chars; the production config guard refuses the dev default
    JWT_SECRET = ""
    # private AI sidecar
    AI_SERVICE_URL   = ""
    AI_SERVICE_TOKEN = ""
    # mail (OTP / reset): production refuses a localhost SMTP_URL
    SMTP_URL  = ""
    MAIL_FROM = ""
    # push: PUSH_DRIVER=log is a silent no-op; set fcm + the service account JSON
    PUSH_DRIVER              = ""
    FCM_SERVICE_ACCOUNT_JSON = ""
    # optional (empty is valid): browser CORS allowlist, Google Sign-In audience
    CORS_ORIGINS     = ""
    GOOGLE_CLIENT_ID = ""
  }

  # These reach worker and migrate too; the admin login keys go to api only.
  validation {
    condition     = length([for k in keys(var.secret_keys) : k if startswith(k, "ADMIN_")]) == 0
    error_message = "ADMIN_* keys must not be in secret_keys (shared with worker and migrate); use bootstrap_admin_enabled (api only)."
  }
}

# hatch-ai reads its own env names (pydantic-settings lowercases them):
# SERVICE_TOKEN here == AI_SERVICE_TOKEN on the Nest side. Empty GOOGLE_API_KEY
# degrades Google Docs/Slides to byline-only; empty PINECONE_API_KEY makes
# /v1/embed 503 and job matching fall back to lexical — both are non-fatal.
variable "ai_secret_keys" {
  description = "Secret key names in the Secrets Manager JSON that the ai-service container needs"
  type        = map(string)
  default = {
    GROQ_API_KEY     = ""
    SERVICE_TOKEN    = ""
    GOOGLE_API_KEY   = ""
    PINECONE_API_KEY = ""
  }
}

variable "ai_cpu" {
  type    = number
  default = 512
}

variable "ai_memory" {
  type    = number
  default = 1024
}

variable "ai_desired_count" {
  type    = number
  default = 1
}

variable "api_cpu" {
  type    = number
  default = 512
}

variable "api_memory" {
  type    = number
  default = 1024
}

variable "worker_cpu" {
  type    = number
  default = 512
}

variable "worker_memory" {
  type    = number
  default = 1024
}

variable "api_desired_count" {
  type    = number
  default = 2
}

variable "api_max_count" {
  type    = number
  default = 6
}

variable "worker_desired_count" {
  description = "Minimum worker tasks. 2 keeps queue consumption alive through a task replacement."
  type        = number
  default     = 2
}

variable "worker_max_count" {
  type    = number
  default = 6
}

variable "worker_backlog_per_task" {
  description = "Target waiting jobs per worker task before scaling out"
  type        = number
  default     = 100
}

# Provider switches for the ai-service. Defaults keep Groq + Pinecone; flipping
# to "bedrock" uses the task role (no API keys). Switching embeddings requires
# re-embedding stored vectors first (different vector space).
variable "llm_provider" {
  description = "groq | bedrock"
  type        = string
  default     = "groq"

  validation {
    condition     = contains(["groq", "bedrock"], var.llm_provider)
    error_message = "llm_provider must be groq or bedrock."
  }
}

variable "embed_provider" {
  description = "pinecone | bedrock"
  type        = string
  default     = "pinecone"

  validation {
    condition     = contains(["pinecone", "bedrock"], var.embed_provider)
    error_message = "embed_provider must be pinecone or bedrock."
  }
}

variable "bedrock_model_patterns" {
  description = "Bedrock foundation-model id patterns the task role may invoke (any region, for cross-region inference)"
  type        = list(string)
  default     = ["meta.llama*", "amazon.titan-embed-text-v2*", "amazon.nova-*"]
}

# Bootstrap-admin login (backend LocalAuthService.tryAdminLogin). Only the api
# task authenticates users, so only it receives ADMIN_EMAIL/ADMIN_PASSWORD_HASH;
# worker, migrate and ai never see the hash. ECS fails a task whose secret JSON
# lacks a referenced key, so write both keys to the secret BEFORE an apply turns
# this on (scripts/aws/staging-admin.mjs).
variable "bootstrap_admin_enabled" {
  description = "Inject ADMIN_EMAIL and ADMIN_PASSWORD_HASH into the api task only (staging QA login)"
  type        = bool
  default     = false

  validation {
    condition     = !(var.bootstrap_admin_enabled && var.environment == "production")
    error_message = "bootstrap_admin_enabled is staging-only; production has no bootstrap admin."
  }
}

variable "origin_verify_secret" {
  description = "Shared secret CloudFront sends as X-Origin-Verify (same value as modules/web). Empty = no origin check"
  type        = string
  default     = ""
  sensitive   = true
}

variable "origin_verify_enforced" {
  description = "Answer 403 to requests without the X-Origin-Verify header. Turn on only after CloudFront already sends it"
  type        = bool
  default     = false
}

variable "alb_log_retention_days" {
  type    = number
  default = 90
}

# Account-wide names (ECR repositories, task-definition families, ECS services)
# get this prefix. Empty = var.project, the names staging has always used. A
# second environment in the same account sets its own (production: "hatch-prod").
variable "name_prefix" {
  description = "Prefix for account-wide names; empty = project"
  type        = string
  default     = ""
}

variable "https_enabled" {
  description = "Terminate HTTPS at the ALB. null = decide from acm_certificate_arn (only works when that ARN is known at plan time)"
  type        = bool
  default     = null
}
