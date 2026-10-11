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

  backend "s3" {
    bucket = "hatch-terraform-state"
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
  description = "ACM certificate ARN for the API ALB (ap-south-1)"
  type        = string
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
