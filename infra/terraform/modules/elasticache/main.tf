resource "aws_elasticache_subnet_group" "main" {
  name       = "${var.project}-${var.environment}"
  subnet_ids = var.private_subnet_ids
}

resource "aws_elasticache_replication_group" "cache" {
  replication_group_id = "${var.project}-${var.environment}-cache"
  description          = "Hatch cache Redis (LRU) - rate-limiting, idempotency, presence, pubsub"
  node_type            = var.cache_node_type
  num_cache_clusters   = var.cache_num_nodes
  port                 = 6379
  engine_version       = "7.1"
  parameter_group_name = aws_elasticache_parameter_group.cache.name
  subnet_group_name    = aws_elasticache_subnet_group.main.name
  security_group_ids   = [var.redis_security_group_id]

  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  automatic_failover_enabled = var.cache_num_nodes > 1
  apply_immediately          = var.cache_apply_immediately
  notification_topic_arn     = var.notification_topic_arn != "" ? var.notification_topic_arn : null

  tags = {
    Environment = var.environment
    Role        = "cache"
    ManagedBy   = "terraform"
  }
}

resource "aws_elasticache_parameter_group" "cache" {
  name   = "${var.project}-${var.environment}-cache"
  family = "redis7"

  parameter {
    name  = "maxmemory-policy"
    value = "allkeys-lru"
  }
}

resource "aws_elasticache_replication_group" "queue" {
  replication_group_id = "${var.project}-${var.environment}-queue"
  description          = "Hatch queue Redis (noeviction) - BullMQ requires noeviction"
  node_type            = var.queue_node_type
  num_cache_clusters   = var.queue_num_nodes
  port                 = 6379
  engine_version       = "7.1"
  parameter_group_name = aws_elasticache_parameter_group.queue.name
  subnet_group_name    = aws_elasticache_subnet_group.main.name
  security_group_ids   = [var.redis_security_group_id]

  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  automatic_failover_enabled = var.queue_num_nodes > 1
  multi_az_enabled           = var.queue_num_nodes > 1
  apply_immediately          = var.queue_apply_immediately
  notification_topic_arn     = var.notification_topic_arn != "" ? var.notification_topic_arn : null

  # ElastiCache does not offer AOF. A daily snapshot is the only restore point;
  # BullMQ jobs enqueued after the last snapshot (or in flight at a failover)
  # can be lost. The SQL outbox covers events not yet delivered; see
  # docs/deployment/aws.md "Queue durability" for the decision this implies.
  snapshot_retention_limit = 1
  snapshot_window          = "20:00-21:00"

  tags = {
    Environment = var.environment
    Role        = "queue"
    ManagedBy   = "terraform"
  }
}

resource "aws_elasticache_parameter_group" "queue" {
  name   = "${var.project}-${var.environment}-queue"
  family = "redis7"

  parameter {
    name  = "maxmemory-policy"
    value = "noeviction"
  }
}
