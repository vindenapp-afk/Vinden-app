variable "project" {
  type    = string
  default = "hatch"
}

variable "environment" {
  type = string
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "redis_security_group_id" {
  type = string
}

variable "cache_node_type" {
  type    = string
  default = "cache.t4g.micro"
}

variable "cache_num_nodes" {
  type    = number
  default = 1
}

variable "queue_node_type" {
  type    = string
  default = "cache.t4g.micro"
}

variable "queue_num_nodes" {
  type    = number
  default = 1
}

variable "notification_topic_arn" {
  description = "SNS topic that receives ElastiCache events (failover, node replacement). A queue failover is the moment jobs may have been lost: run backend/scripts/replay-outbox.ts for the window. Empty = no notifications"
  type        = string
  default     = ""
}

variable "cache_apply_immediately" {
  description = "Apply a cache node-type change now instead of in the next maintenance window. The cache is disposable, so this is safe"
  type        = bool
  default     = false
}

variable "queue_apply_immediately" {
  description = "Apply a queue node-type change now instead of in the next maintenance window. A resize fails the primary over once: BullMQ jobs in flight can be lost, so run backend/scripts/replay-outbox.ts for that window (aws.md, Queue durability)"
  type        = bool
  default     = false
}
