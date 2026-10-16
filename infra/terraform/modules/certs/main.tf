# ACM certificates for the environment's own subdomains, validated through DNS
# records published by hand (DNS for vindenapp.com stays at GoDaddy):
#   api  — the ALB (this region); CloudFront reaches the API origin by this name
#   web  — the web/API CloudFront distribution (must live in us-east-1)
#   cdn  — optional: the uploads (media) CloudFront distribution (us-east-1)
#
# Two-phase apply:
#   1. wait_for_validation = false: certificates are requested; publish the
#      CNAMEs from `validation_records`.
#   2. once ACM shows ISSUED, wait_for_validation = true: the ARNs are emitted
#      and the listeners/distribution can use them.

terraform {
  required_providers {
    aws = {
      source                = "hashicorp/aws"
      version               = "~> 5.0"
      configuration_aliases = [aws.us_east_1]
    }
  }
}

resource "aws_acm_certificate" "api" {
  domain_name       = var.api_domain
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_acm_certificate" "web" {
  provider          = aws.us_east_1
  domain_name       = var.web_domain
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_acm_certificate_validation" "api" {
  count                   = var.wait_for_validation ? 1 : 0
  certificate_arn         = aws_acm_certificate.api.arn
  validation_record_fqdns = [for o in aws_acm_certificate.api.domain_validation_options : o.resource_record_name]
}

resource "aws_acm_certificate_validation" "web" {
  count                   = var.wait_for_validation ? 1 : 0
  provider                = aws.us_east_1
  certificate_arn         = aws_acm_certificate.web.arn
  validation_record_fqdns = [for o in aws_acm_certificate.web.domain_validation_options : o.resource_record_name]
}

resource "aws_acm_certificate" "cdn" {
  count             = var.cdn_domain != "" ? 1 : 0
  provider          = aws.us_east_1
  domain_name       = var.cdn_domain
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_acm_certificate_validation" "cdn" {
  count                   = var.wait_for_validation && var.cdn_domain != "" ? 1 : 0
  provider                = aws.us_east_1
  certificate_arn         = aws_acm_certificate.cdn[0].arn
  validation_record_fqdns = [for o in aws_acm_certificate.cdn[0].domain_validation_options : o.resource_record_name]
}
