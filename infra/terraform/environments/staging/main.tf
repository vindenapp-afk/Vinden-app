terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # bucket and lock table are supplied at init time (-backend-config), because
  # S3 bucket names are global and backend blocks cannot use variables:
  #   node scripts/aws/tf.mjs init <env>
  backend "s3" {
    key    = "staging/terraform.tfstate"
    region = "ap-south-1"
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "hatch"
      Environment = "staging"
      ManagedBy   = "terraform"
    }
  }
}

# CloudFront certificates and WAF (scope CLOUDFRONT) must live in us-east-1.
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"

  default_tags {
    tags = {
      Project     = "hatch"
      Environment = "staging"
      ManagedBy   = "terraform"
    }
  }
}

variable "aws_region" {
  default = "ap-south-1"
}

variable "ses_domain" {
  description = "Sending domain to verify in SES. Empty = no SES resources; set SMTP_URL by hand."
  type        = string
  default     = "vindenapp.com"
}

variable "llm_provider" {
  description = "ai-service LLM provider: groq (API key) or bedrock (task role). Confirm Bedrock model availability in the region first."
  type        = string
  default     = "groq"
}

variable "embed_provider" {
  description = "ai-service embeddings provider: pinecone or bedrock. Switching requires re-embedding stored vectors."
  type        = string
  default     = "pinecone"
}

variable "acm_certificate_arn" {
  description = "ACM certificate ARN for the API ALB (ignored when custom_domain_enabled; the certs module supplies it)"
  type        = string
  default     = ""
}

variable "api_image_digest" {
  description = "Digest of the published staging API image (sha256:...)"
  type        = string
}

variable "ai_image_digest" {
  description = "Digest of the published staging AI image (sha256:...)"
  type        = string
}

variable "api_origin_domain" {
  description = "DNS name of the API ALB covered by its ACM certificate (e.g. api.hatch.co.in). Empty = use the ALB DNS name (only valid without a certificate, i.e. HTTP-only staging)"
  type        = string
  default     = ""
}

variable "web_domain" {
  description = "Custom domain for the web app (e.g. app.hatch.co.in). Empty = default cloudfront.net"
  type        = string
  default     = ""
}

variable "web_certificate_arn" {
  description = "ACM certificate ARN for web_domain (must be in us-east-1)"
  type        = string
  default     = ""
}

variable "alarm_email" {
  description = "Email subscribed to the CloudWatch alarm topic (empty = topic only)"
  type        = string
  default     = ""
}

variable "worker_desired_count" {
  description = "Minimum worker tasks (autoscaling scales out from here)"
  type        = number
  default     = 1
}

# Staging has no other way to sign in (email OTP and Google are off), so QA uses
# the bootstrap admin. Provision ADMIN_EMAIL + ADMIN_PASSWORD_HASH in the secret
# with scripts/aws/staging-admin.mjs BEFORE applying with this on: ECS cannot
# start an api task whose secret lacks a referenced key.
variable "bootstrap_admin_enabled" {
  description = "Inject the bootstrap-admin login keys into the api task (api only)"
  type        = bool
  default     = true
}

# ── Custom domain (DNS at GoDaddy) ───────────────────────────────────────────
# Phase A (custom_domain_enabled = false): certificates are requested and
# `dns_records` lists every record to publish. Phase B, once ACM shows ISSUED:
# custom_domain_enabled = true switches the ALB to HTTPS, CloudFront to the
# custom name, and CloudFront -> ALB to HTTPS.
variable "app_domain" {
  description = "Public name of the web app + API (CloudFront)"
  type        = string
  default     = "app-staging.vindenapp.com"
}

variable "api_domain" {
  description = "ALB name CloudFront uses as the API origin (TLS); clients never call it"
  type        = string
  default     = "api-staging.vindenapp.com"
}

variable "media_domain" {
  description = "Uploads CDN name (media URLs; CLOUDFRONT_DOMAIN in the app secret after phase B)"
  type        = string
  default     = "media-staging.vindenapp.com"
}

variable "custom_domain_enabled" {
  description = "Use the validated certificates and custom names (phase B)"
  type        = bool
  default     = false
}

variable "origin_verify_enforced" {
  description = "ALB rejects requests that did not come through CloudFront. Enforced on this environment since Oct 2026; on a brand-new environment apply once with -var origin_verify_enforced=false until the CloudFront header is live, then leave it on"
  type        = bool
  default     = true
}

variable "waf_common_rules_block" {
  description = "Enforce the AWS Common rule set (false = count only while its hits are reviewed)"
  type        = bool
  default     = false
}

locals {
  api_certificate_arn = var.custom_domain_enabled ? module.certs.api_certificate_arn : var.acm_certificate_arn
  api_origin_domain   = var.custom_domain_enabled ? var.api_domain : var.api_origin_domain
  web_domain          = var.custom_domain_enabled ? var.app_domain : var.web_domain
  web_certificate_arn = var.custom_domain_enabled ? module.certs.web_certificate_arn : var.web_certificate_arn
  media_domain        = var.custom_domain_enabled ? var.media_domain : ""
  media_cert_arn      = var.custom_domain_enabled ? module.certs.cdn_certificate_arn : ""
  public_origin       = "https://${local.web_domain != "" ? local.web_domain : module.web.domain_name}"
}

module "certs" {
  source              = "../../modules/certs"
  api_domain          = var.api_domain
  web_domain          = var.app_domain
  cdn_domain          = var.media_domain
  wait_for_validation = var.custom_domain_enabled

  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }
}

# Shared secret CloudFront sends to the ALB (X-Origin-Verify). Lives only in
# state and in the two resources that use it.
resource "random_password" "origin_verify" {
  length  = 48
  special = false
}

module "waf" {
  source             = "../../modules/waf"
  environment        = "staging"
  common_rules_block = var.waf_common_rules_block

  providers = {
    aws = aws.us_east_1
  }
}

module "vpc" {
  source      = "../../modules/vpc"
  environment = "staging"
}

module "ecr" {
  source      = "../../modules/ecr"
  environment = "staging"
}

module "secrets" {
  source      = "../../modules/secrets-manager"
  environment = "staging"
}

# PostgreSQL on RDS. Single-AZ, 7-day PITR, no deletion protection: staging is
# disposable. Stop it between sessions with `node scripts/aws/hibernate.mjs`.
module "rds" {
  source                = "../../modules/rds"
  environment           = "staging"
  private_subnet_ids    = module.vpc.private_subnet_ids
  db_security_group_id  = module.vpc.db_security_group_id
  instance_class        = "db.t4g.micro"
  backup_retention_days = 7
}

module "ses" {
  count               = var.ses_domain != "" ? 1 : 0
  source              = "../../modules/ses"
  environment         = "staging"
  domain              = var.ses_domain
  mail_from_subdomain = "mail-staging"
}

module "elasticache" {
  source                  = "../../modules/elasticache"
  environment             = "staging"
  private_subnet_ids      = module.vpc.private_subnet_ids
  redis_security_group_id = module.vpc.redis_security_group_id

  # Failover / node-replacement events land on the alarm topic (see aws.md "Queue durability").
  notification_topic_arn = module.alarms.topic_arn
}

module "s3" {
  source              = "../../modules/s3"
  environment         = "staging"
  cdn_domain          = local.media_domain
  cdn_certificate_arn = local.media_cert_arn

  # Browsers PUT uploads straight to the bucket at a presigned URL
  # (packages/api client.putBinary), cross-origin from the web app, so the
  # bucket's CORS rule must list the origin the SPA is served from: the web
  # CloudFront domain, plus web_domain once one is configured.
  cors_origins = compact([
    "https://${module.web.domain_name}",
    local.web_domain != "" ? "https://${local.web_domain}" : "",
  ])
}

module "ecs" {
  source                = "../../modules/ecs"
  llm_provider          = var.llm_provider
  embed_provider        = var.embed_provider
  environment           = "staging"
  vpc_id                = module.vpc.vpc_id
  public_subnet_ids     = module.vpc.public_subnet_ids
  private_subnet_ids    = module.vpc.private_subnet_ids
  app_security_group_id = module.vpc.app_security_group_id
  alb_security_group_id = module.vpc.alb_security_group_id
  ecr_api_url           = module.ecr.api_repository_url
  ecr_ai_url            = module.ecr.ai_repository_url
  api_image_digest      = var.api_image_digest
  ai_image_digest       = var.ai_image_digest
  secrets_arn           = module.secrets.secret_arn
  s3_bucket_arn         = module.s3.bucket_arn
  acm_certificate_arn   = local.api_certificate_arn
  https_enabled         = var.custom_domain_enabled || var.acm_certificate_arn != ""

  origin_verify_secret   = random_password.origin_verify.result
  origin_verify_enforced = var.origin_verify_enforced

  bootstrap_admin_enabled = var.bootstrap_admin_enabled

  # Distinct from production's hatch.local: private DNS namespaces are per-VPC,
  # but a distinct name keeps the two obvious in the Cloud Map console.
  service_discovery_namespace = "hatch-staging.local"

  # Staging api and worker ran at 1.5% CPU / 16% memory (24 Oct), so they get the
  # smallest Fargate size. The ai service already did.
  api_cpu              = 256
  api_memory           = 512
  worker_cpu           = 256
  worker_memory        = 512
  api_desired_count    = 1
  api_max_count        = 2
  worker_desired_count = var.worker_desired_count
  worker_max_count     = 2
  ai_cpu               = 256
  ai_memory            = 512
  ai_desired_count     = 1
}

output "alb_dns_name" {
  value = module.ecs.alb_dns_name
}

output "ai_service_url" {
  value = module.ecs.ai_service_url
}

output "cloudfront_domain" {
  value = module.s3.cloudfront_domain
}

# Static web client: S3 + CloudFront, same-origin with the API (/api/* and
# /socket.io/* are routed to the ALB), so the SPA bundle needs no API URL.
module "web" {
  source               = "../../modules/web"
  environment          = "staging"
  api_origin_domain    = local.api_origin_domain != "" ? local.api_origin_domain : module.ecs.alb_dns_name
  api_origin_https     = module.ecs.https_enabled
  web_domain           = local.web_domain
  web_certificate_arn  = local.web_certificate_arn
  web_acl_arn          = module.waf.web_acl_arn
  origin_verify_secret = random_password.origin_verify.result
}

# CloudWatch alarms (ALB, ECS, queue backlog, Redis) -> one SNS topic.
module "alarms" {
  source                      = "../../modules/alarms"
  environment                 = "staging"
  alb_arn_suffix              = module.ecs.alb_arn_suffix
  api_target_group_arn_suffix = module.ecs.api_target_group_arn_suffix
  cluster_name                = module.ecs.cluster_name
  api_service_name            = module.ecs.api_service_name
  worker_service_name         = module.ecs.worker_service_name
  ai_service_name             = module.ecs.ai_service_name
  cache_node_id               = "hatch-staging-cache-001"
  queue_node_id               = "hatch-staging-queue-001"
  db_instance_id              = module.rds.instance_id
  db_connections_threshold    = 60 # db.t4g.micro max_connections is ~80-100
  notification_email          = var.alarm_email
}

# CI/CD on AWS (modules/cicd). This account also runs pull-request CI.
variable "cicd_pr_webhook_enabled" {
  description = "Create the GitHub webhook for pull-request CI (turn on after the connection handshake)"
  type        = bool
  default     = false
}

module "cicd" {
  source             = "../../modules/cicd"
  environment        = "staging"
  github_repository  = "vindenapp-afk/Vinden-app"
  deploy_branch      = "main"
  require_approval   = true
  enable_pr_ci       = true
  pr_webhook_enabled = var.cicd_pr_webhook_enabled

  cluster_name           = module.ecs.cluster_name
  api_service_name       = module.ecs.api_service_name
  worker_service_name    = module.ecs.worker_service_name
  ai_service_name        = module.ecs.ai_service_name
  ecr_api_repository_url = module.ecr.api_repository_url
  ecr_ai_repository_url  = module.ecr.ai_repository_url
  private_subnet_ids     = module.vpc.private_subnet_ids
  app_security_group_id  = module.vpc.app_security_group_id
  web_bucket_name        = module.web.bucket_name
  web_distribution_id    = module.web.distribution_id
  google_web_client_id   = var.google_web_client_id
  api_base_url           = local.public_origin

  notifications_enabled  = true
  notification_topic_arn = module.alarms.topic_arn
}

output "cicd_github_connection_status" {
  description = "PENDING until the GitHub handshake is completed in the console"
  value       = module.cicd.github_connection_status
}

output "cicd_pipeline_name" {
  value = module.cicd.pipeline_name
}

# Add this hook in GitHub (repo Settings > Webhooks): content type
# application/json, events "Pull requests" and "Pushes".
output "cicd_pr_webhook_payload_url" {
  value = module.cicd.pr_webhook_payload_url
}

output "cicd_pr_webhook_secret" {
  value     = module.cicd.pr_webhook_secret
  sensitive = true
}

output "db_endpoint" {
  value = module.rds.address
}

# DATABASE_URL / DIRECT_DATABASE_URL for the Secrets Manager JSON. Sensitive:
# read with `terraform output -raw db_pooled_url` (never paste into chat).
output "db_pooled_url" {
  value     = module.rds.pooled_url
  sensitive = true
}

output "db_direct_url" {
  value     = module.rds.direct_url
  sensitive = true
}

output "ses_verification_txt" {
  value = length(module.ses) > 0 ? module.ses[0].verification_txt : null
}

output "ses_dkim_tokens" {
  value = length(module.ses) > 0 ? module.ses[0].dkim_cname_names : null
}

output "ses_smtp_url" {
  description = "SMTP_URL for the Secrets Manager JSON"
  value       = length(module.ses) > 0 ? module.ses[0].smtp_url : null
  sensitive   = true
}

output "web_bucket" {
  description = "Web bucket the deploy-web build syncs into"
  value       = module.web.bucket_name
}

output "web_distribution_id" {
  description = "Distribution the deploy-web build invalidates"
  value       = module.web.distribution_id
}

output "web_domain_name" {
  description = "Point the web_domain DNS record at this CloudFront domain"
  value       = module.web.domain_name
}

output "alarm_topic_arn" {
  value = module.alarms.topic_arn
}

# Every record to publish at GoDaddy (DNS for vindenapp.com stays there).
# Publish all of them in phase A; the app/api CNAMEs are harmless until phase B.
output "dns_records" {
  value = concat(
    module.certs.validation_records,
    length(module.ses) > 0 ? module.ses[0].dns_records : [],
    [
      { type = "CNAME", name = var.app_domain, value = module.web.domain_name },
      { type = "CNAME", name = var.api_domain, value = module.ecs.alb_dns_name },
      { type = "CNAME", name = var.media_domain, value = module.s3.cloudfront_domain },
    ],
  )
}

output "public_origin" {
  description = "Origin the web app, the mobile app and CORS_ORIGINS use"
  value       = local.public_origin
}

variable "google_web_client_id" {
  description = "Google OAuth web client id baked into the web build (public). The backend's GOOGLE_CLIENT_ID secret lists it too"
  type        = string
  default     = ""
}
