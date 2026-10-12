variable "project" {
  type    = string
  default = "hatch"
}

variable "environment" {
  type = string
}

variable "alb_arn_suffix" {
  description = "ALB arn_suffix (module.ecs.alb_arn_suffix)"
  type        = string
}

variable "api_target_group_arn_suffix" {
  description = "API target group arn_suffix (module.ecs.api_target_group_arn_suffix)"
  type        = string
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

variable "cache_node_id" {
  description = "ElastiCache node (cache cluster) id of the cache replication group's primary, e.g. hatch-production-cache-001"
  type        = string
}

variable "queue_node_id" {
  description = "ElastiCache node id of the queue replication group's primary, e.g. hatch-production-queue-001"
  type        = string
}

variable "notification_email" {
  description = "Email subscribed to the alarm topic. Empty = topic only (wire PagerDuty/Slack/Chatbot to the topic yourself)"
  type        = string
  default     = ""
}

variable "queue_backlog_threshold" {
  description = "Total waiting jobs (all queues) that, sustained for 10 min, means consumers are behind"
  type        = number
  default     = 1000
}

variable "db_instance_id" {
  description = "RDS DBInstanceIdentifier. Empty = no database alarms."
  type        = string
  default     = ""
}

variable "db_free_storage_bytes_threshold" {
  description = "Alarm when free storage drops below this (default 5 GiB)"
  type        = number
  default     = 5368709120
}

variable "db_connections_threshold" {
  description = "Alarm when DatabaseConnections stays above this (set from the instance class's max_connections)"
  type        = number
  default     = 70
}
