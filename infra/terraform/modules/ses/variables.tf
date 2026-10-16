variable "project" {
  type    = string
  default = "hatch"
}

variable "environment" {
  type = string
}

variable "domain" {
  description = "Sending domain to verify (e.g. hatch.co.in). Mail is sent from addresses at this domain."
  type        = string
}

variable "mail_from_subdomain" {
  description = "Custom MAIL FROM subdomain label (e.g. bounce -> bounce.<domain>), so SPF aligns without touching the root domain's SPF/MX. Empty = SES default (amazonses.com)"
  type        = string
  default     = ""
}

variable "create_identity" {
  description = "false = reuse the domain identity another environment in this account already created (only the SMTP user is made here)"
  type        = bool
  default     = true
}
