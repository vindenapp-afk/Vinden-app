terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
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

variable "aws_region" {
  default = "ap-south-1"
}

variable "ses_domain" {
  description = "Sending domain to verify in SES (e.g. hatch.co.in). Empty = no SES resources; set SMTP_URL by hand."
  type        = string
  default     = ""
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
  description = "ACM certificate ARN for the API ALB"
  type        = string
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
  count       = var.ses_domain != "" ? 1 : 0
  source      = "../../modules/ses"
  environment = "staging"
  domain      = var.ses_domain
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
  source      = "../../modules/s3"
  environment = "staging"

  # Browsers PUT uploads straight to the bucket at a presigned URL
  # (packages/api client.putBinary), cross-origin from the web app, so the
  # bucket's CORS rule must list the origin the SPA is served from: the web
  # CloudFront domain, plus web_domain once one is configured.
  cors_origins = compact([
    "https://${module.web.domain_name}",
    var.web_domain != "" ? "https://${var.web_domain}" : "",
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
  acm_certificate_arn   = var.acm_certificate_arn

  bootstrap_admin_enabled = var.bootstrap_admin_enabled

  # Distinct from production's hatch.local: private DNS namespaces are per-VPC,
  # but a distinct name keeps the two obvious in the Cloud Map console.
  service_discovery_namespace = "hatch-staging.local"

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
  source              = "../../modules/web"
  environment         = "staging"
  api_origin_domain   = var.api_origin_domain != "" ? var.api_origin_domain : module.ecs.alb_dns_name
  api_origin_https    = module.ecs.https_enabled
  web_domain          = var.web_domain
  web_certificate_arn = var.web_certificate_arn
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
  api_base_url           = "https://${var.web_domain != "" ? var.web_domain : module.web.domain_name}"
}

output "cicd_github_connection_status" {
  description = "PENDING until the GitHub handshake is completed in the console"
  value       = module.cicd.github_connection_status
}

output "cicd_pipeline_name" {
  value = module.cicd.pipeline_name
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
