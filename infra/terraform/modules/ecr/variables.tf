variable "project" {
  description = "Project name used in resource naming"
  type        = string
  default     = "hatch"
}

variable "environment" {
  description = "Environment name"
  type        = string
}

# Account-wide names (ECR repositories, task-definition families, ECS services)
# get this prefix. Empty = var.project, the names staging has always used. A
# second environment in the same account sets its own (production: "hatch-prod").
variable "name_prefix" {
  description = "Prefix for account-wide names; empty = project"
  type        = string
  default     = ""
}
