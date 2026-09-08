output "project_id" {
  value = neon_project.main.id
}

output "database_host" {
  value = neon_endpoint.main.host
}

output "pooled_url" {
  description = "Pooled connection string (DATABASE_URL)"
  value       = "postgres://${neon_role.app.name}:${neon_role.app.password}@${neon_endpoint.main.host}/${neon_database.main.name}?sslmode=require&pgbouncer=true"
  sensitive   = true
}

output "direct_url" {
  description = "Direct connection string (DIRECT_DATABASE_URL) — for migrations"
  value       = "postgres://${neon_role.app.name}:${neon_role.app.password}@${neon_endpoint.main.host}/${neon_database.main.name}?sslmode=require"
  sensitive   = true
}
