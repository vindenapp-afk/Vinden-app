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
  type = string
}

variable "secret_keys" {
  description = "Map of secret key names that exist in the Secrets Manager JSON"
  type        = map(string)
  default = {
    DATABASE_URL          = ""
    DIRECT_DATABASE_URL   = ""
    REDIS_CACHE_URL       = ""
    REDIS_QUEUE_URL       = ""
    S3_BUCKET             = ""
    S3_REGION             = ""
    CLOUDFRONT_DOMAIN     = ""
    CLERK_SECRET_KEY      = ""
    CLERK_PUBLISHABLE_KEY = ""
    CLERK_WEBHOOK_SECRET  = ""
    AI_SERVICE_URL        = ""
    AI_SERVICE_TOKEN      = ""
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
  type    = number
  default = 1
}
