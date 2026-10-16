# CloudWatch alarms for the paths that page a human. Every alarm targets one SNS
# topic; subscribe email, Chatbot or PagerDuty to it. Thresholds mirror
# infra/observability/alerts.yml so local (Prometheus) and AWS (CloudWatch)
# agree on what "broken" means.

resource "aws_sns_topic" "alarms" {
  name = "${var.project}-${var.environment}-alarms"
}

# The SNS default policy (account owner only) plus CodeStar Notifications, so
# the release pipeline can report failures and pending approvals here too.
data "aws_caller_identity" "current" {}

data "aws_iam_policy_document" "alarms_topic" {
  statement {
    sid = "AccountOwner"
    actions = [
      "SNS:GetTopicAttributes", "SNS:SetTopicAttributes", "SNS:AddPermission",
      "SNS:RemovePermission", "SNS:DeleteTopic", "SNS:Subscribe",
      "SNS:ListSubscriptionsByTopic", "SNS:Publish",
    ]
    resources = [aws_sns_topic.alarms.arn]
    principals {
      type        = "AWS"
      identifiers = ["*"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceOwner"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }

  statement {
    sid       = "CodeStarNotifications"
    actions   = ["SNS:Publish"]
    resources = [aws_sns_topic.alarms.arn]
    principals {
      type        = "Service"
      identifiers = ["codestar-notifications.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_sns_topic_policy" "alarms" {
  arn    = aws_sns_topic.alarms.arn
  policy = data.aws_iam_policy_document.alarms_topic.json
}

resource "aws_sns_topic_subscription" "email" {
  count     = var.notification_email != "" ? 1 : 0
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.notification_email
}

locals {
  prefix = "${var.project}-${var.environment}"
  alb_dims = {
    LoadBalancer = var.alb_arn_suffix
  }
  tg_dims = {
    LoadBalancer = var.alb_arn_suffix
    TargetGroup  = var.api_target_group_arn_suffix
  }
  svc_dims = {
    for name, svc in {
      api    = var.api_service_name
      worker = var.worker_service_name
      ai     = var.ai_service_name
    } : name => { ClusterName = var.cluster_name, ServiceName = svc }
  }
}

# ---- user-facing: the load balancer -----------------------------------------
resource "aws_cloudwatch_metric_alarm" "target_5xx" {
  alarm_name          = "${local.prefix}-api-5xx"
  alarm_description   = "API tasks are returning 5xx (excludes 503s from dependency outages only by volume; investigate /ready and Redis/DB first)"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_Target_5XX_Count"
  dimensions          = local.tg_dims
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 2
  threshold           = 25
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "elb_5xx" {
  alarm_name          = "${local.prefix}-alb-5xx"
  alarm_description   = "The load balancer itself is generating 5xx (no healthy targets, or connection limits)"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_ELB_5XX_Count"
  dimensions          = local.alb_dims
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 10
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "latency_p95" {
  alarm_name          = "${local.prefix}-api-latency-p95"
  alarm_description   = "p95 target response time above 1 s for 15 min (product target is 300 ms)"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "TargetResponseTime"
  dimensions          = local.tg_dims
  extended_statistic  = "p95"
  period              = 300
  evaluation_periods  = 3
  threshold           = 1
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "unhealthy_hosts" {
  alarm_name          = "${local.prefix}-api-unhealthy-hosts"
  alarm_description   = "At least one API task is failing its health check"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "UnHealthyHostCount"
  dimensions          = local.tg_dims
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 5
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

# ---- capacity: ECS services --------------------------------------------------
resource "aws_cloudwatch_metric_alarm" "ecs_cpu" {
  for_each            = local.svc_dims
  alarm_name          = "${local.prefix}-${each.key}-cpu"
  alarm_description   = "${each.key} CPU above 85% for 15 min — autoscaling is not keeping up or is at max"
  namespace           = "AWS/ECS"
  metric_name         = "CPUUtilization"
  dimensions          = each.value
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  threshold           = 85
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "ecs_memory" {
  for_each            = local.svc_dims
  alarm_name          = "${local.prefix}-${each.key}-memory"
  alarm_description   = "${each.key} memory above 90% — OOM kill (and lost in-flight work) is next"
  namespace           = "AWS/ECS"
  metric_name         = "MemoryUtilization"
  dimensions          = each.value
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = 90
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

# No tasks running is a page, whatever the cause. Missing data breaches: if
# Container Insights stops reporting the service, that is also an incident.
resource "aws_cloudwatch_metric_alarm" "no_running_tasks" {
  for_each            = local.svc_dims
  alarm_name          = "${local.prefix}-${each.key}-no-tasks"
  alarm_description   = "${each.key} has no running tasks"
  namespace           = "ECS/ContainerInsights"
  metric_name         = "RunningTaskCount"
  dimensions          = each.value
  statistic           = "Minimum"
  period              = 60
  evaluation_periods  = 3
  threshold           = 1
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

# ---- async work: queue depth (EMF, published by the workers) ------------------
resource "aws_cloudwatch_metric_alarm" "queue_backlog" {
  alarm_name          = "${local.prefix}-queue-backlog"
  alarm_description   = "Waiting jobs across all queues above the threshold for 10 min — consumers are behind (check worker scaling, provider outages)"
  namespace           = "Hatch/Queues"
  metric_name         = "WaitingTotal"
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  threshold           = var.queue_backlog_threshold
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "queue_failed" {
  alarm_name          = "${local.prefix}-queue-failed"
  alarm_description   = "Failed jobs are accumulating (poison events or a broken dependency); inspect the dead-letter records"
  namespace           = "Hatch/Queues"
  metric_name         = "FailedTotal"
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  threshold           = 50
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

# ---- data stores: Redis ------------------------------------------------------
# The queue Redis runs maxmemory-policy noeviction: at 100% memory it REJECTS
# writes, which is a hard outage for every enqueue. Page well before that.
resource "aws_cloudwatch_metric_alarm" "queue_redis_memory" {
  alarm_name          = "${local.prefix}-queue-redis-memory"
  alarm_description   = "Queue Redis above 80% memory (noeviction: writes fail at 100%)"
  namespace           = "AWS/ElastiCache"
  metric_name         = "DatabaseMemoryUsagePercentage"
  dimensions          = { CacheClusterId = var.queue_node_id }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  threshold           = 80
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "redis_cpu" {
  for_each = {
    cache = var.cache_node_id
    queue = var.queue_node_id
  }
  alarm_name          = "${local.prefix}-${each.key}-redis-cpu"
  alarm_description   = "${each.key} Redis engine CPU above 80% (single-threaded: this is saturation)"
  namespace           = "AWS/ElastiCache"
  metric_name         = "EngineCPUUtilization"
  dimensions          = { CacheClusterId = each.value }
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  threshold           = 80
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

# ---- database (RDS) ----------------------------------------------------------
resource "aws_cloudwatch_metric_alarm" "db_cpu" {
  count               = var.db_instance_id != "" ? 1 : 0
  alarm_name          = "${local.prefix}-db-cpu"
  alarm_description   = "Postgres CPU above 80% for 15 min"
  namespace           = "AWS/RDS"
  metric_name         = "CPUUtilization"
  dimensions          = { DBInstanceIdentifier = var.db_instance_id }
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  threshold           = 80
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "db_free_storage" {
  count               = var.db_instance_id != "" ? 1 : 0
  alarm_name          = "${local.prefix}-db-free-storage"
  alarm_description   = "Postgres free storage low (storage autoscaling should have grown it)"
  namespace           = "AWS/RDS"
  metric_name         = "FreeStorageSpace"
  dimensions          = { DBInstanceIdentifier = var.db_instance_id }
  statistic           = "Minimum"
  period              = 300
  evaluation_periods  = 2
  threshold           = var.db_free_storage_bytes_threshold
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "db_connections" {
  count               = var.db_instance_id != "" ? 1 : 0
  alarm_name          = "${local.prefix}-db-connections"
  alarm_description   = "Postgres connections near the limit (api/worker pools exhausting max_connections)"
  namespace           = "AWS/RDS"
  metric_name         = "DatabaseConnections"
  dimensions          = { DBInstanceIdentifier = var.db_instance_id }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 2
  threshold           = var.db_connections_threshold
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "db_freeable_memory" {
  count               = var.db_instance_id != "" ? 1 : 0
  alarm_name          = "${local.prefix}-db-freeable-memory"
  alarm_description   = "Postgres freeable memory below 100 MiB (swap pressure)"
  namespace           = "AWS/RDS"
  metric_name         = "FreeableMemory"
  dimensions          = { DBInstanceIdentifier = var.db_instance_id }
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 3
  threshold           = 104857600
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}
