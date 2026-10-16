variable "project" {
  type    = string
  default = "hatch"
}

variable "environment" {
  type = string
}

variable "rate_limit_per_5_min" {
  description = "Requests per client IP per 5 minutes before blocking (whole site, incl. assets and API)"
  type        = number
  default     = 2000
}

variable "common_rules_block" {
  description = "Enforce the AWS Common rule set (false = count only, to review its hits first)"
  type        = bool
  default     = false
}

variable "log_retention_days" {
  type    = number
  default = 30
}
