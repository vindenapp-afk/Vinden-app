variable "project" {
  type    = string
  default = "hatch"
}

variable "environment" {
  type = string
}

variable "neon_region" {
  description = "Neon region (ap-southeast-1 is closest to ap-south-1)"
  type        = string
  default     = "ap-southeast-1"
}

variable "database_name" {
  type    = string
  default = "hatch"
}

variable "database_user" {
  type    = string
  default = "hatch_app"
}

variable "min_compute_units" {
  type    = number
  default = 0.25
}

variable "max_compute_units" {
  type    = number
  default = 2
}
