variable "project" {
  type    = string
  default = "hatch"
}

variable "environment" {
  type = string
}

variable "cors_origins" {
  description = "Allowed origins for presigned PUT uploads"
  type        = list(string)
  default     = []
}

variable "cdn_domain" {
  description = "Custom domain for CloudFront (e.g. cdn.hatch.co.in). Empty = use the default .cloudfront.net"
  type        = string
  default     = ""
}

variable "cdn_certificate_arn" {
  description = "ACM certificate ARN for the CDN domain (must be in us-east-1). Empty = default CloudFront cert"
  type        = string
  default     = ""
}
