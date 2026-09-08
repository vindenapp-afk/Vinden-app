# Neon Postgres is a managed external service — Terraform manages the project
# and branch via the Neon API provider. The pooled (DATABASE_URL) and direct
# (DIRECT_DATABASE_URL) connection strings are outputs consumed by ECS via
# Secrets Manager.
#
# Switch to RDS: replace this module with an aws_db_instance + aws_db_proxy.
# The app needs no code changes — same two-URL pattern (pooled vs direct).

terraform {
  required_providers {
    neon = {
      source  = "kislerdm/neon"
      version = "~> 0.6"
    }
  }
}

resource "neon_project" "main" {
  name      = "${var.project}-${var.environment}"
  region_id = var.neon_region

  default_endpoint_settings {
    autoscaling_limit_min_cu = var.min_compute_units
    autoscaling_limit_max_cu = var.max_compute_units
    suspend_timeout_seconds  = var.environment == "production" ? 0 : 300
  }
}

resource "neon_branch" "main" {
  project_id = neon_project.main.id
  name       = "main"
}

resource "neon_database" "main" {
  project_id = neon_project.main.id
  branch_id  = neon_branch.main.id
  name       = var.database_name
  owner_name = neon_role.app.name
}

resource "neon_role" "app" {
  project_id = neon_project.main.id
  branch_id  = neon_branch.main.id
  name       = var.database_user
}

resource "neon_endpoint" "main" {
  project_id = neon_project.main.id
  branch_id  = neon_branch.main.id
  type       = "read_write"

  autoscaling_limit_min_cu = var.min_compute_units
  autoscaling_limit_max_cu = var.max_compute_units
}
