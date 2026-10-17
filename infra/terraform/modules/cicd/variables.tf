variable "environment" {
  type = string
}

variable "github_repository" {
  description = "owner/repo the pipeline builds"
  type        = string
}

variable "deploy_branch" {
  description = "Branch whose pushes deploy (staging). Ignored when deploy_tag_patterns is set."
  type        = string
  default     = "main"
}

variable "deploy_tag_patterns" {
  description = "Git tag globs that deploy (production, e.g. [\"v*\"]). Empty = deploy on pushes to deploy_branch."
  type        = list(string)
  default     = []
}

variable "require_approval" {
  description = "Hold every release for a manual approval between CI and deploy"
  type        = bool
  default     = true
}

variable "enable_pr_ci" {
  description = "Create the pull-request CI project (one account runs PR CI; production does not)"
  type        = bool
  default     = false
}

# The GitHub connection is PENDING until someone completes the handshake in the
# console, and CodeBuild cannot create a webhook on a pending connection. Apply
# once with this off, finish the handshake, then apply again with it on.
variable "pr_webhook_enabled" {
  description = "Create the GitHub webhook that runs CI on pull requests and pushes"
  type        = bool
  default     = false
}

variable "pr_ci_branches" {
  description = "Branches whose pushes also run PR CI (pull requests always do). Default none: the release pipeline runs CI on its own branch"
  type        = list(string)
  default     = []
}

variable "cluster_name" {
  type = string
}

variable "api_service_name" {
  type = string
}

variable "worker_service_name" {
  type = string
}

variable "ai_service_name" {
  type = string
}

variable "migrate_task_family" {
  type    = string
  default = "hatch-migrate"
}

variable "ecr_api_repository_url" {
  type = string
}

variable "ecr_ai_repository_url" {
  type = string
}

variable "private_subnet_ids" {
  description = "Subnets for the one-off migration task"
  type        = list(string)
}

variable "app_security_group_id" {
  description = "Security group for the one-off migration task"
  type        = string
}

variable "web_bucket_name" {
  type = string
}

variable "web_distribution_id" {
  type = string
}

variable "api_base_url" {
  description = "Public origin the post-deploy smoke check calls (…/api/v1/health)"
  type        = string
}

# CodeBuild shares egress IPs, so anonymous Docker Hub pulls (compose stack,
# integration containers) can hit the pull rate limit. A Secrets Manager secret
# with JSON keys {"username": "...", "token": "..."} logs the builds in.
variable "dockerhub_secret_arn" {
  description = "Optional Docker Hub credentials secret for CI builds (empty = anonymous pulls)"
  type        = string
  default     = ""
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "notification_topic_arn" {
  description = "SNS topic for release failed / succeeded / approval needed (its policy must allow codestar-notifications)"
  type        = string
  default     = ""
}

# A bool, not "topic ARN != empty": the ARN is unknown until the topic exists,
# and count cannot depend on an unknown value.
variable "notifications_enabled" {
  type    = bool
  default = false
}

variable "pr_webhook_manual" {
  description = "Register the webhook in CodeBuild only; add it in GitHub by hand from pr_webhook_payload_url / pr_webhook_secret"
  type        = bool
  default     = true
}

variable "google_web_client_id" {
  description = "Google OAuth WEB client id for the web build (public value; empty = no Google button)"
  type        = string
  default     = ""
}
