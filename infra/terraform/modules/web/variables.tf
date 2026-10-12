variable "project" {
  type    = string
  default = "hatch"
}

variable "environment" {
  type = string
}

variable "api_origin_domain" {
  description = "DNS name that resolves to the API ALB AND is covered by its ACM certificate (e.g. api.hatch.co.in). CloudFront connects to it over HTTPS and verifies the certificate against this name, so the raw *.elb.amazonaws.com name will not work."
  type        = string
}

variable "api_origin_https" {
  description = "true: CloudFront reaches the ALB over HTTPS (needs api_origin_domain covered by its certificate). false: HTTP, for an ALB without a certificate (staging only)"
  type        = bool
  default     = true
}

variable "web_domain" {
  description = "Custom domain for the web app (e.g. app.hatch.co.in). Empty = default *.cloudfront.net"
  type        = string
  default     = ""
}

variable "web_certificate_arn" {
  description = "ACM certificate ARN for web_domain. MUST be in us-east-1 (CloudFront requirement). Empty = default CloudFront certificate"
  type        = string
  default     = ""
}

variable "web_acl_arn" {
  description = "Optional WAFv2 web ACL (scope CLOUDFRONT, us-east-1) to attach to the distribution"
  type        = string
  default     = ""
}

variable "price_class" {
  type    = string
  default = "PriceClass_200"
}

variable "origin_verify_secret" {
  description = "Optional shared secret sent to the ALB as X-Origin-Verify so the ALB can reject traffic that did not come through CloudFront (add the matching listener rule). Empty = header not sent"
  type        = string
  default     = ""
  sensitive   = true
}
