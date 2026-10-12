output "project_id" {
  value = neon_project.main.id
}

output "database_host" {
  description = "Direct (non-pooled) endpoint host"
  value       = neon_project.main.database_host
}

output "pooled_url" {
  description = "Pooled connection string (DATABASE_URL) — PgBouncer in transaction mode, hence pgbouncer=true"
  value       = "postgres://${neon_role.app.name}:${neon_role.app.password}@${neon_project.main.database_host_pooler}/${neon_database.main.name}?sslmode=require&pgbouncer=true"
  sensitive   = true
}

output "direct_url" {
  description = "Direct connection string (DIRECT_DATABASE_URL) — for migrations"
  value       = "postgres://${neon_role.app.name}:${neon_role.app.password}@${neon_project.main.database_host}/${neon_database.main.name}?sslmode=require"
  sensitive   = true
}
