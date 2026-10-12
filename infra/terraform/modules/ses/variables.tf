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
