# Static web client (Vite SPA) on S3 behind CloudFront, same-origin with the API.
#
#   /            -> S3 (private bucket, Origin Access Control)
#   /api/*       -> ALB (HTTPS)        no caching, all viewer headers except Host
#   /socket.io/* -> ALB (HTTPS, WS)    no caching, WebSocket upgrade passes through
#
# Same-origin means the browser never makes a cross-origin request, so no CORS
# configuration is needed and the bundle contains no API URL: the same build runs
# in every environment.

locals {
  name = "${var.project}-${var.environment}-web"
  # AWS managed policies (stable ids documented by AWS).
  caching_disabled        = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad" # CachingDisabled
  caching_optimized       = "658327ea-f89d-4fab-a63d-7e88639e58f6" # CachingOptimized
  all_viewer_except_host  = "b689b0a8-53d0-40ab-baf2-68738e2966ac" # AllViewerExceptHostHeader
  security_headers_policy = "67f7725c-6f97-4210-82d7-5512b31e9d03" # SecurityHeadersPolicy
}

resource "aws_s3_bucket" "web" {
  bucket = local.name

  tags = {
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

resource "aws_s3_bucket_versioning" "web" {
  bucket = aws_s3_bucket.web.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "web" {
  bucket = aws_s3_bucket.web.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "web" {
  bucket = aws_s3_bucket.web.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Versioning is on for rollback ("restore the previous deploy"); old versions
# of the fingerprinted assets are otherwise pure cost.
resource "aws_s3_bucket_lifecycle_configuration" "web" {
  bucket = aws_s3_bucket.web.id

  rule {
    id     = "expire-old-versions"
    status = "Enabled"

    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 30
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

resource "aws_cloudfront_origin_access_control" "web" {
  name                              = local.name
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# SPA fallback, scoped to the S3 behaviour ONLY. A distribution-wide
# custom_error_response (403/404 -> /index.html) would also rewrite API 404s
# coming from the ALB into HTML 200s and break every client's error handling.
resource "aws_cloudfront_function" "spa_rewrite" {
  name    = "${local.name}-spa-rewrite"
  runtime = "cloudfront-js-2.0"
  comment = "Serve index.html for client-side routes (URIs with no file extension)"
  publish = true

  # Strip CRs: a Windows checkout (core.autocrlf=true) would otherwise publish
  # CRLF code and plans from different checkouts would disagree.
  code = replace(<<-EOT
    function handler(event) {
      var request = event.request;
      var uri = request.uri;
      // /assets/app.abc123.js, /favicon.ico ... are real objects; /profile/jane is a route.
      if (uri.indexOf('.') === -1 || uri.endsWith('/')) {
        request.uri = '/index.html';
      }
      return request;
    }
  EOT
  , "\r", "")
}

resource "aws_cloudfront_distribution" "web" {
  enabled             = true
  is_ipv6_enabled     = true
  http_version        = "http2and3"
  default_root_object = "index.html"
  aliases             = var.web_domain != "" ? [var.web_domain] : []
  price_class         = var.price_class
  web_acl_id          = var.web_acl_arn != "" ? var.web_acl_arn : null
  comment             = "${local.name} (SPA + API passthrough)"

  origin {
    domain_name              = aws_s3_bucket.web.bucket_regional_domain_name
    origin_id                = "s3-web"
    origin_access_control_id = aws_cloudfront_origin_access_control.web.id
  }

  origin {
    domain_name = var.api_origin_domain
    origin_id   = "alb-api"

    custom_origin_config {
      http_port                = 80
      https_port               = 443
      origin_protocol_policy   = var.api_origin_https ? "https-only" : "http-only"
      origin_ssl_protocols     = ["TLSv1.2"]
      origin_read_timeout      = 60 # WebSocket heartbeats are 30 s; stays well inside
      origin_keepalive_timeout = 60
    }

    dynamic "custom_header" {
      # nonsensitive(): only the *presence* of the secret is used, and for_each
      # cannot take a sensitive value.
      for_each = nonsensitive(var.origin_verify_secret != "") ? [1] : []
      content {
        name  = "X-Origin-Verify"
        value = var.origin_verify_secret
      }
    }
  }

  default_cache_behavior {
    target_origin_id           = "s3-web"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = local.caching_optimized
    response_headers_policy_id = local.security_headers_policy

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_rewrite.arn
    }
  }

  ordered_cache_behavior {
    path_pattern             = "/api/*"
    target_origin_id         = "alb-api"
    viewer_protocol_policy   = "https-only"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    compress                 = true
    cache_policy_id          = local.caching_disabled
    origin_request_policy_id = local.all_viewer_except_host
  }

  ordered_cache_behavior {
    path_pattern             = "/socket.io/*"
    target_origin_id         = "alb-api"
    viewer_protocol_policy   = "https-only"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    compress                 = false
    cache_policy_id          = local.caching_disabled
    origin_request_policy_id = local.all_viewer_except_host
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = var.web_certificate_arn == ""
    acm_certificate_arn            = var.web_certificate_arn != "" ? var.web_certificate_arn : null
    ssl_support_method             = var.web_certificate_arn != "" ? "sni-only" : null
    # The default *.cloudfront.net certificate always gets CloudFront's fixed
    # TLSv1 policy (it stores TLSv1 whatever is sent), so only a custom
    # certificate can carry TLSv1.2_2021.
    minimum_protocol_version = var.web_certificate_arn == "" ? "TLSv1" : "TLSv1.2_2021"
  }

  tags = {
    Environment = var.environment
  }
}

resource "aws_s3_bucket_policy" "web" {
  bucket = aws_s3_bucket.web.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "AllowCloudFrontOAC"
      Effect    = "Allow"
      Principal = { Service = "cloudfront.amazonaws.com" }
      Action    = "s3:GetObject"
      Resource  = "${aws_s3_bucket.web.arn}/*"
      Condition = {
        StringEquals = {
          "AWS:SourceArn" = aws_cloudfront_distribution.web.arn
        }
      }
    }]
  })
}
