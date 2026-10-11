# Neon Postgres is a managed external service — Terraform manages the project
# via the Neon API provider. The pooled (DATABASE_URL) and direct
# (DIRECT_DATABASE_URL) connection strings are outputs consumed by ECS via
# Secrets Manager.
#
# Switch to RDS: replace this module with an aws_db_instance + aws_db_proxy.
# The app needs no code changes — same two-URL pattern (pooled vs direct).
#
# Provider >= 0.6: creating a neon_project also creates its default branch,
# read-write endpoint, role and database. This module therefore does NOT declare
# a second branch/endpoint (a separate `neon_branch "main"` collides with the
# default one); it only adds the application role and database on the default
# branch and sizes the project's compute through the project's own arguments.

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

  autoscaling_limit_min_cu = var.min_compute_units
  autoscaling_limit_max_cu = var.max_compute_units
  # 0 = never suspend (production keeps compute warm); staging scales to zero.
  suspend_timeout_seconds = var.environment == "production" ? 0 : 300
}

resource "neon_role" "app" {
  project_id = neon_project.main.id
  branch_id  = neon_project.main.default_branch_id
  name       = var.database_user
}

resource "neon_database" "main" {
  project_id = neon_project.main.id
  branch_id  = neon_project.main.default_branch_id
  name       = var.database_name
  owner_name = neon_role.app.name
}
