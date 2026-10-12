terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    neon = {
      source  = "kislerdm/neon"
      version = "~> 0.6"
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

provider "neon" {
  api_key = var.neon_api_key
}

variable "aws_region" {
  default = "ap-south-1"
}

variable "neon_api_key" {
  type      = string
  sensitive = true
}

variable "acm_certificate_arn" {
  description = "ACM certificate ARN for the API ALB (ap-south-1). Required in production"
  type        = string

  validation {
    condition     = length(var.acm_certificate_arn) > 0
    error_message = "Production must terminate HTTPS at the ALB: set acm_certificate_arn."
  }
}

variable "api_image_digest" {
  description = "Digest of the published production API image (sha256:...)"
  type        = string
}

variable "ai_image_digest" {
  description = "Digest of the published production AI image (sha256:...)"
  type        = string
}

variable "cdn_domain" {
  description = "Custom CDN domain (e.g. cdn.hatch.co.in)"
  type        = string
  default     = ""
}

variable "cdn_certificate_arn" {
  description = "ACM certificate ARN for CloudFront (must be us-east-1)"
  type        = string
  default     = ""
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
  default     = 2
}

module "vpc" {
  source      = "../../modules/vpc"
  environment = "production"
}

module "ecr" {
  source      = "../../modules/ecr"
  environment = "production"
}

module "secrets" {
  source      = "../../modules/secrets-manager"
  environment = "production"
}

module "neon" {
  source            = "../../modules/neon"
  environment       = "production"
  min_compute_units = 0.5
  max_compute_units = 4
}

module "elasticache" {
  source                  = "../../modules/elasticache"
  environment             = "production"
  private_subnet_ids      = module.vpc.private_subnet_ids
  redis_security_group_id = module.vpc.redis_security_group_id
  cache_node_type         = "cache.t4g.small"
  cache_num_nodes         = 2
  queue_node_type         = "cache.t4g.small"
  queue_num_nodes         = 2

  # Failover / node-replacement events land on the alarm topic (see aws.md "Queue durability").
  notification_topic_arn = module.alarms.topic_arn
}

module "s3" {
  source              = "../../modules/s3"
  environment         = "production"
  cdn_domain          = var.cdn_domain
  cdn_certificate_arn = var.cdn_certificate_arn
}

module "ecs" {
  source                = "../../modules/ecs"
  environment           = "production"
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

output "neon_database_host" {
  value = module.neon.database_host
}

# Static web client: S3 + CloudFront, same-origin with the API (/api/* and
# /socket.io/* are routed to the ALB), so the SPA bundle needs no API URL.
module "web" {
  source              = "../../modules/web"
  environment         = "production"
  api_origin_domain   = var.api_origin_domain != "" ? var.api_origin_domain : module.ecs.alb_dns_name
  api_origin_https    = module.ecs.https_enabled
  web_domain          = var.web_domain
  web_certificate_arn = var.web_certificate_arn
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
  notification_email          = var.alarm_email
}

output "web_bucket" {
  description = "Repository variable WEB_BUCKET for the CD workflow"
  value       = module.web.bucket_name
}

output "web_distribution_id" {
  description = "Repository variable CLOUDFRONT_DISTRIBUTION_ID for the CD workflow"
  value       = module.web.distribution_id
}

output "web_domain_name" {
  description = "Point the web_domain DNS record at this CloudFront domain"
  value       = module.web.domain_name
}

output "alarm_topic_arn" {
  value = module.alarms.topic_arn
}
