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
    key    = "production/terraform.tfstate"
    region = "ap-south-1"
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "hatch"
      Environment = "production"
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
      Environment = "production"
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

variable "db_instance_class" {
  description = "RDS instance class. db.t4g.small is the launch floor; raise on sustained CPU/connection alarms."
  type        = string
  default     = "db.t4g.small"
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


variable "api_image_digest" {
  description = "Digest of the published production API image (sha256:...)"
  type        = string
}

variable "ai_image_digest" {
  description = "Digest of the published production AI image (sha256:...)"
  type        = string
}

variable "media_domain" {
  description = "Uploads CDN name (media URLs; CLOUDFRONT_DOMAIN in the app secret)"
  type        = string
  default     = "media.vindenapp.com"
}

# ── Domain (DNS at GoDaddy) ──────────────────────────────────────────────────
# First apply in a new account: certificates only, then publish `dns_records`:
#   plan production -target=module.certs -var custom_domain_enabled=false
# Once ACM shows ISSUED, plan/apply everything (custom_domain_enabled = true).
variable "app_domain" {
  description = "Public name of the web app + API (CloudFront)"
  type        = string
  default     = "app.vindenapp.com"
}

variable "api_domain" {
  description = "ALB name CloudFront uses as the API origin (TLS); clients never call it"
  type        = string
  default     = "api.vindenapp.com"
}

variable "custom_domain_enabled" {
  description = "false only for the first, certificates-only targeted apply"
  type        = bool
  default     = true
}

variable "db_deletion_protection" {
  description = "RDS deletion protection (and a final snapshot on delete). Leave true. Set false only to tear production down: with it false there is no final snapshot"
  type        = bool
  default     = true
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

variable "alarm_email" {
  description = "Email subscribed to the CloudWatch alarm topic (empty = topic only)"
  type        = string
  default     = ""
}

variable "worker_desired_count" {
  description = "Minimum worker tasks (autoscaling scales out from here)"
  type        = number
  default     = 2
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

# Production must terminate HTTPS at the ALB and serve its own domain.
resource "terraform_data" "require_https" {
  lifecycle {
    precondition {
      condition     = var.custom_domain_enabled && module.certs.api_certificate_arn != ""
      error_message = "Production needs validated certificates: apply -target=module.certs first, publish dns_records, then apply with custom_domain_enabled = true."
    }
  }
}

resource "random_password" "origin_verify" {
  length  = 48
  special = false
}

module "waf" {
  source             = "../../modules/waf"
  environment        = "production"
  common_rules_block = var.waf_common_rules_block

  providers = {
    aws = aws.us_east_1
  }
}

module "vpc" {
  source      = "../../modules/vpc"
  environment = "production"
}

# Production shares the AWS account with staging, so its account-wide names
# (ECR repositories, ECS cluster, task-definition families, services) carry
# their own prefix; staging keeps the original hatch-* names.
locals {
  name_prefix = "hatch-prod"
}

module "ecr" {
  source      = "../../modules/ecr"
  environment = "production"
  name_prefix = local.name_prefix
}

module "secrets" {
  source      = "../../modules/secrets-manager"
  environment = "production"
}

# PostgreSQL on RDS: Multi-AZ, deletion protection with a final snapshot, 14-day PITR.
module "rds" {
  source                   = "../../modules/rds"
  environment              = "production"
  private_subnet_ids       = module.vpc.private_subnet_ids
  db_security_group_id     = module.vpc.db_security_group_id
  instance_class           = var.db_instance_class
  multi_az                 = true
  deletion_protection      = var.db_deletion_protection
  backup_retention_days    = 14
  allocated_storage_gb     = 50
  max_allocated_storage_gb = 500
}

# The vindenapp.com identity (DKIM, MAIL FROM) is created and owned by staging
# in this account; production only gets its own SMTP user for it.
module "ses" {
  count           = var.ses_domain != "" ? 1 : 0
  source          = "../../modules/ses"
  environment     = "production"
  domain          = var.ses_domain
  create_identity = false
}

module "elasticache" {
  source                  = "../../modules/elasticache"
  environment             = "production"
  private_subnet_ids      = module.vpc.private_subnet_ids
  redis_security_group_id = module.vpc.redis_security_group_id
  # Both groups used about 1% of a t4g.small (24 Oct measurements: CPU 0.3-0.5%,
  # memory 1-2%), so micro is plenty. Two nodes each are kept for failover.
  cache_node_type         = "cache.t4g.micro"
  cache_num_nodes         = 2
  cache_apply_immediately = true
  queue_node_type         = "cache.t4g.micro"
  queue_num_nodes         = 2
  queue_apply_immediately = true

  # Failover / node-replacement events land on the alarm topic (see aws.md "Queue durability").
  notification_topic_arn = module.alarms.topic_arn
}

module "s3" {
  source              = "../../modules/s3"
  environment         = "production"
  cdn_domain          = var.media_domain
  cdn_certificate_arn = module.certs.cdn_certificate_arn

  # Browsers PUT uploads straight to the bucket at a presigned URL, cross-origin
  # from the web app, so the bucket's CORS rule must list the app origin.
  cors_origins = ["https://${var.app_domain}"]
}

module "ecs" {
  source                = "../../modules/ecs"
  llm_provider          = var.llm_provider
  embed_provider        = var.embed_provider
  environment           = "production"
  name_prefix           = local.name_prefix
  cluster_name          = local.name_prefix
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
  acm_certificate_arn   = module.certs.api_certificate_arn
  https_enabled         = true

  origin_verify_secret   = random_password.origin_verify.result
  origin_verify_enforced = var.origin_verify_enforced

  api_cpu           = 512
  api_memory        = 1024
  api_desired_count = 2
  api_max_count     = 6
  worker_cpu        = 512
  worker_memory     = 1024
  ai_cpu            = 512
  ai_memory         = 1024
  ai_desired_count  = 1

  worker_desired_count = var.worker_desired_count
}

output "alb_dns_name" {
  value = module.ecs.alb_dns_name
}

# Put this in the Secrets Manager JSON as AI_SERVICE_URL before the first
# deploy — the production boot guard rejects a localhost value.
output "ai_service_url" {
  value = module.ecs.ai_service_url
}

output "cloudfront_domain" {
  value = module.s3.cloudfront_domain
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

# Static web client: S3 + CloudFront, same-origin with the API (/api/* and
# /socket.io/* are routed to the ALB), so the SPA bundle needs no API URL.
module "web" {
  source               = "../../modules/web"
  environment          = "production"
  api_origin_domain    = var.api_domain
  api_origin_https     = module.ecs.https_enabled
  web_domain           = var.app_domain
  web_certificate_arn  = module.certs.web_certificate_arn
  web_acl_arn          = module.waf.web_acl_arn
  origin_verify_secret = random_password.origin_verify.result
}

# CloudWatch alarms (ALB, ECS, queue backlog, Redis) -> one SNS topic.
module "alarms" {
  source                      = "../../modules/alarms"
  environment                 = "production"
  alb_arn_suffix              = module.ecs.alb_arn_suffix
  api_target_group_arn_suffix = module.ecs.api_target_group_arn_suffix
  cluster_name                = module.ecs.cluster_name
  api_service_name            = module.ecs.api_service_name
  worker_service_name         = module.ecs.worker_service_name
  ai_service_name             = module.ecs.ai_service_name
  cache_node_id               = "hatch-production-cache-001"
  queue_node_id               = "hatch-production-queue-001"
  db_instance_id              = module.rds.instance_id
  db_connections_threshold    = 160 # db.t4g.small max_connections is ~200
  notification_email          = var.alarm_email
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

# CI/CD on AWS (modules/cicd). A v* tag releases; pull-request CI runs in the
# staging account only.
module "cicd" {
  source              = "../../modules/cicd"
  environment         = "production"
  github_repository   = "vindenapp-afk/Vinden-app"
  deploy_branch       = "main"
  deploy_tag_patterns = ["v*"]
  require_approval    = true

  cluster_name           = module.ecs.cluster_name
  migrate_task_family    = module.ecs.migrate_task_family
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
  api_base_url           = "https://${var.app_domain}"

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

# Every record to publish at GoDaddy (DNS for vindenapp.com stays there).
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

variable "google_web_client_id" {
  description = "Google OAuth web client id baked into the web build (public). The backend's GOOGLE_CLIENT_ID secret lists it too"
  type        = string
  default     = ""
}
