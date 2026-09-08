output "cache_endpoint" {
  value = aws_elasticache_replication_group.cache.primary_endpoint_address
}

output "queue_endpoint" {
  value = aws_elasticache_replication_group.queue.primary_endpoint_address
}

output "cache_url" {
  value = "rediss://${aws_elasticache_replication_group.cache.primary_endpoint_address}:6379"
}

output "queue_url" {
  value = "rediss://${aws_elasticache_replication_group.queue.primary_endpoint_address}:6379"
}
