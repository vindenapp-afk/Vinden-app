output "instance_id" {
  description = "RDS instance identifier (CloudWatch DBInstanceIdentifier dimension)"
  value       = aws_db_instance.main.identifier
}

output "address" {
  description = "Instance DNS name"
  value       = aws_db_instance.main.address
}

output "database_host" {
  description = "Same as address; kept for symmetry with the old module's output name"
  value       = aws_db_instance.main.address
}

output "pooled_url" {
  description = "DATABASE_URL — runtime pool, capped per process (no PgBouncer in front)"
  value       = "postgres://${aws_db_instance.main.username}:${random_password.master.result}@${aws_db_instance.main.address}:5432/${aws_db_instance.main.db_name}?sslmode=require&connection_limit=${var.prisma_connection_limit}&pool_timeout=20"
  sensitive   = true
}

output "direct_url" {
  description = "DIRECT_DATABASE_URL — migrations"
  value       = "postgres://${aws_db_instance.main.username}:${random_password.master.result}@${aws_db_instance.main.address}:5432/${aws_db_instance.main.db_name}?sslmode=require"
  sensitive   = true
}
