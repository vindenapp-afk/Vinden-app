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

module "neon" {
  source            = "../../modules/neon"
  environment       = "staging"
  min_compute_units = 0.25
  max_compute_units = 1
}

module "elasticache" {
  source                  = "../../modules/elasticache"
  environment             = "staging"
  private_subnet_ids      = module.vpc.private_subnet_ids
  redis_security_group_id = module.vpc.redis_security_group_id
}

module "s3" {
  source      = "../../modules/s3"
  environment = "staging"
}

module "ecs" {
  source                = "../../modules/ecs"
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

  # Distinct from production's hatch.local: private DNS namespaces are per-VPC,
  # but a distinct name keeps the two obvious in the Cloud Map console.
  service_discovery_namespace = "hatch-staging.local"

  api_desired_count    = 1
  api_max_count        = 2
  worker_desired_count = 1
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
