variable "api_domain" {
  description = "ALB name, e.g. api-staging.vindenapp.com"
  type        = string
}

variable "web_domain" {
  description = "CloudFront name, e.g. app-staging.vindenapp.com"
  type        = string
}

variable "wait_for_validation" {
  description = "Wait for ISSUED and emit the ARNs (turn on after the validation CNAMEs are published)"
  type        = bool
  default     = false
}

variable "cdn_domain" {
  description = "Optional uploads CDN name, e.g. media-staging.vindenapp.com (empty = no certificate)"
  type        = string
  default     = ""
}
