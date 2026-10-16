variable "project" {
  description = "Project name used in resource naming"
  type        = string
  default     = "hatch"
}

variable "environment" {
  description = "Environment name (staging, production)"
  type        = string
}

variable "vpc_cidr" {
  description = "CIDR block for the VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "flow_log_retention_days" {
  type    = number
  default = 30
}
