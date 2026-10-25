resource "aws_ecs_cluster" "main" {
  name = var.cluster_name

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  tags = {
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

resource "aws_iam_role" "ecs_execution" {
  name = "${var.project}-${var.environment}-ecs-execution"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "ecs_execution" {
  role       = aws_iam_role.ecs_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "ecs_execution_secrets" {
  name = "secrets-access"
  role = aws_iam_role.ecs_execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["secretsmanager:GetSecretValue"]
      Resource = var.secrets_arn
    }]
  })
}

resource "aws_iam_role" "ecs_task" {
  name = "${var.project}-${var.environment}-ecs-task"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "ecs_task_s3" {
  name = "s3-access"
  role = aws_iam_role.ecs_task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
      Resource = "${var.s3_bucket_arn}/*"
    }]
  })
}

# Bedrock access for the ai-service's LLM / embeddings (only when a provider is
# switched to bedrock). The task role is shared by api, worker and ai in this
# module; the grant is scoped to invoking the listed model families only.
resource "aws_iam_role_policy" "ecs_task_bedrock" {
  count = (var.llm_provider == "bedrock" || var.embed_provider == "bedrock") ? 1 : 0
  name  = "bedrock-invoke"
  role  = aws_iam_role.ecs_task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = ["bedrock:InvokeModel"]
      Resource = concat(
        [for p in var.bedrock_model_patterns : "arn:aws:bedrock:*::foundation-model/${p}"],
        ["arn:aws:bedrock:*:*:inference-profile/*"],
      )
    }]
  })
}

resource "aws_cloudwatch_log_group" "app" {
  name              = "/ecs/${var.project}-${var.environment}"
  retention_in_days = 30
}

locals {
  prefix = var.name_prefix != "" ? var.name_prefix : var.project

  # Bootstrap-admin login keys: injected into the api task only. Worker,
  # migrate and ai never authenticate users, so they never get the hash.
  api_only_secret_keys = var.bootstrap_admin_enabled ? ["ADMIN_EMAIL", "ADMIN_PASSWORD_HASH"] : []
}

resource "aws_ecs_task_definition" "api" {
  family                   = "${local.prefix}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.api_cpu
  memory                   = var.api_memory
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  volume {
    name = "tmp"
  }

  container_definitions = jsonencode([{
    name      = "api"
    image     = "${var.ecr_api_url}@${var.api_image_digest}"
    essential = true

    # Hardening (parity with infra/docker/docker-compose.yml): immutable root
    # filesystem with a scratch /tmp, no Linux capabilities, a reaping init
    # process, and an explicit drain window matching enableShutdownHooks().
    readonlyRootFilesystem = true
    stopTimeout            = 30
    linuxParameters = {
      initProcessEnabled = true
      capabilities       = { add = [], drop = ["ALL"] }
    }
    # Defaults ECS stores and returns; stated here so the stored definition
    # matches this config (otherwise every plan replaces the task definition).
    systemControls = []
    volumesFrom    = []
    mountPoints = [{
      sourceVolume  = "tmp"
      containerPath = "/tmp"
      readOnly      = false
    }]

    portMappings = [{
      containerPort = 3000
      hostPort      = 3000 # awsvpc: always equal to containerPort; ECS stores it
      protocol      = "tcp"
    }]

    environment = [
      { name = "PROCESS_ROLE", value = "api" },
      { name = "NODE_ENV", value = var.environment },
      { name = "PORT", value = "3000" },
    ]

    # keys() is sorted like the map iteration in worker/migrate, so with the
    # admin login off this list (and the stored definition) is unchanged.
    secrets = [for k in concat(keys(var.secret_keys), local.api_only_secret_keys) : {
      name      = k
      valueFrom = "${var.secrets_arn}:${k}::"
    }]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.app.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "api"
      }
    }

    # curl is NOT in node:22-alpine (only busybox wget is) — a curl probe here
    # marks every task UNHEALTHY forever, ECS replaces them, and the circuit
    # breaker rolls the deploy back. Same class of trap the ai container's
    # urllib probe below already avoids.
    #
    # 127.0.0.1, not localhost: localhost can resolve to ::1 first while the
    # server is listening on IPv4, which fails with "connection refused" and
    # looks exactly like a dead app.
    healthCheck = {
      command     = ["CMD-SHELL", "wget -q -O - http://127.0.0.1:3000/api/v1/health || exit 1"]
      interval    = 30
      timeout     = 5
      retries     = 3
      startPeriod = 60
    }
  }])
}

resource "aws_ecs_task_definition" "worker" {
  family                   = "${local.prefix}-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.worker_cpu
  memory                   = var.worker_memory
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  volume {
    name = "tmp"
  }

  container_definitions = jsonencode([{
    name      = "api"
    image     = "${var.ecr_api_url}@${var.api_image_digest}"
    essential = true

    # Hardening (parity with infra/docker/docker-compose.yml): immutable root
    # filesystem with a scratch /tmp, no Linux capabilities, a reaping init
    # process, and an explicit drain window matching enableShutdownHooks().
    readonlyRootFilesystem = true
    stopTimeout            = 30
    linuxParameters = {
      initProcessEnabled = true
      capabilities       = { add = [], drop = ["ALL"] }
    }
    # Defaults ECS stores and returns; stated here so the stored definition
    # matches this config (otherwise every plan replaces the task definition).
    systemControls = []
    volumesFrom    = []
    mountPoints = [{
      sourceVolume  = "tmp"
      containerPath = "/tmp"
      readOnly      = false
    }]

    portMappings = [{
      containerPort = 3000
      hostPort      = 3000 # awsvpc: always equal to containerPort; ECS stores it
      protocol      = "tcp"
    }]

    environment = [
      { name = "PROCESS_ROLE", value = "worker" },
      { name = "NODE_ENV", value = var.environment },
      { name = "PORT", value = "3000" },
      # Queue depth as CloudWatch EMF log lines (namespace Hatch/Queues): the
      # signal worker autoscaling and the backlog alarm follow.
      { name = "METRICS_EMF", value = "true" },
    ]

    secrets = [for k, v in var.secret_keys : {
      name      = k
      valueFrom = "${var.secrets_arn}:${k}::"
    }]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.app.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "worker"
      }
    }

    # curl is NOT in node:22-alpine (only busybox wget is) — a curl probe here
    # marks every task UNHEALTHY forever, ECS replaces them, and the circuit
    # breaker rolls the deploy back. Same class of trap the ai container's
    # urllib probe below already avoids.
    #
    # 127.0.0.1, not localhost: localhost can resolve to ::1 first while the
    # server is listening on IPv4, which fails with "connection refused" and
    # looks exactly like a dead app.
    healthCheck = {
      command     = ["CMD-SHELL", "wget -q -O - http://127.0.0.1:3000/api/v1/health || exit 1"]
      interval    = 30
      timeout     = 5
      retries     = 3
      startPeriod = 60
    }
  }])
}

resource "aws_ecs_task_definition" "migrate" {
  family                   = "${local.prefix}-migrate"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  volume {
    name = "tmp"
  }

  container_definitions = jsonencode([{
    name      = "api"
    image     = "${var.ecr_api_url}@${var.api_image_digest}"
    essential = true

    # Hardening (parity with infra/docker/docker-compose.yml): immutable root
    # filesystem with a scratch /tmp, no Linux capabilities, a reaping init
    # process, and an explicit drain window matching enableShutdownHooks().
    readonlyRootFilesystem = true
    stopTimeout            = 30
    linuxParameters = {
      initProcessEnabled = true
      capabilities       = { add = [], drop = ["ALL"] }
    }
    # Defaults ECS stores and returns; stated here so the stored definition
    # matches this config (otherwise every plan replaces the task definition).
    systemControls = []
    volumesFrom    = []
    mountPoints = [{
      sourceVolume  = "tmp"
      containerPath = "/tmp"
      readOnly      = false
    }]

    command      = ["node_modules/.bin/prisma", "migrate", "deploy"]
    portMappings = [] # ECS stores an empty list for a container without ports

    environment = [
      { name = "NODE_ENV", value = var.environment },
    ]

    secrets = [for k, v in var.secret_keys : {
      name      = k
      valueFrom = "${var.secrets_arn}:${k}::"
    }]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.app.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "migrate"
      }
    }
  }])
}

# ---- hatch-ai (FastAPI sidecar: resume parse + vinden verify + embeddings) ---
#
# Internal only — never behind the ALB. api/worker reach it by Cloud Map DNS at
# ${project}-ai.${namespace} (e.g. hatch-ai.hatch.local:8000), which is what
# AI_SERVICE_URL must be set to; config.schema.ts refuses to boot in production
# if AI_SERVICE_URL still contains "localhost".
#
# NB: the Python side reads SERVICE_TOKEN, the Nest side sends AI_SERVICE_TOKEN.
# They are the same shared secret under two names — keep them equal in the
# Secrets Manager JSON or every call 401s.
resource "aws_service_discovery_private_dns_namespace" "main" {
  name = var.service_discovery_namespace
  vpc  = var.vpc_id
}

resource "aws_service_discovery_service" "ai" {
  name = "${local.prefix}-ai"

  dns_config {
    namespace_id = aws_service_discovery_private_dns_namespace.main.id

    dns_records {
      ttl  = 10
      type = "A"
    }

    routing_policy = "MULTIVALUE"
  }

  health_check_custom_config {
    failure_threshold = 1
  }
}

resource "aws_ecs_task_definition" "ai" {
  family                   = "${local.prefix}-ai"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.ai_cpu
  memory                   = var.ai_memory
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  container_definitions = jsonencode([{
    name      = "ai"
    image     = "${var.ecr_ai_url}@${var.ai_image_digest}"
    essential = true

    portMappings = [{
      containerPort = 8000
      protocol      = "tcp"
    }]

    environment = [
      { name = "PORT", value = "8000" },
      { name = "LLM_PROVIDER", value = var.llm_provider },
      { name = "EMBED_PROVIDER", value = var.embed_provider },
      { name = "AWS_REGION", value = var.aws_region },
    ]

    secrets = [for k, v in var.ai_secret_keys : {
      name      = k
      valueFrom = "${var.secrets_arn}:${k}::"
    }]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.app.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "ai"
      }
    }

    # curl is not in the slim python image — use urllib, same probe as compose.
    # 127.0.0.1 rather than localhost, for the IPv6 reason noted on the api task.
    healthCheck = {
      command = ["CMD-SHELL",
      "python -c \"import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health').status==200 else 1)\""]
      interval    = 30
      timeout     = 5
      retries     = 3
      startPeriod = 60
    }
  }])
}

resource "aws_ecs_service" "ai" {
  name            = "${local.prefix}-ai"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.ai.arn
  desired_count   = var.ai_desired_count
  launch_type     = "FARGATE"

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.app_security_group_id]
    assign_public_ip = false
  }

  service_registries {
    registry_arn = aws_service_discovery_service.ai.arn
  }

  # CD registers a new revision on every deploy (scripts/aws/deploy-api.sh
  # rolls api+worker+ai);
  # without this a later apply would revert to the revision in state.
  lifecycle {
    ignore_changes = [task_definition]
  }
}

resource "aws_lb" "main" {
  name               = "${var.project}-${var.environment}"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [var.alb_security_group_id]
  subnets            = var.public_subnet_ids

  # Socket.IO pings every 25 s and connections are long-lived. The ALB default
  # is 60 s, which silently drops idle WebSockets about a minute in — the exact
  # investigate this startup symptom using docs/DEVELOPMENT.md incident response.
  idle_timeout = 120

  # Reject malformed header names instead of passing them to the app (request
  # smuggling / header-injection hardening).
  drop_invalid_header_fields = true

  access_logs {
    bucket  = aws_s3_bucket.alb_logs.id
    prefix  = "alb"
    enabled = true
  }

  depends_on = [aws_s3_bucket_policy.alb_logs]

  tags = {
    Environment = var.environment
  }
}

resource "aws_lb_target_group" "api" {
  name        = "${var.project}-${var.environment}-api"
  port        = 3000
  protocol    = "HTTP"
  vpc_id      = var.vpc_id
  target_type = "ip"

  health_check {
    path                = "/api/v1/health"
    healthy_threshold   = 2
    unhealthy_threshold = 3
    timeout             = 5
    interval            = 30
    matcher             = "200"
  }

  stickiness {
    type    = "lb_cookie"
    enabled = true
  }
}

# Origin verify: CloudFront adds X-Origin-Verify (modules/web) and, once
# enforced, the ALB answers 403 to anything without it, so the API is reachable
# only through CloudFront (and its WAF). Roll out in two applies: first the
# header (enforce off), then enforcement, so no request is caught in between.
locals {
  # A plain bool, never the secret: a generated secret is unknown until apply,
  # and count/for_each cannot depend on an unknown value.
  enforce_origin_verify = var.origin_verify_enforced

  # Listener shape from a known bool: a certificate created in the same apply
  # has an unknown ARN at plan time, which count cannot depend on.
  https = var.https_enabled != null ? var.https_enabled : var.acm_certificate_arn != ""
}

# Enforcing without a header to match would lock CloudFront out too.
resource "terraform_data" "origin_verify_guard" {
  count = var.origin_verify_enforced ? 1 : 0

  lifecycle {
    precondition {
      condition     = nonsensitive(var.origin_verify_secret != "")
      error_message = "origin_verify_enforced needs origin_verify_secret (the header CloudFront sends)."
    }
  }
}

resource "aws_lb_listener" "https" {
  count = local.https ? 1 : 0

  load_balancer_arn = aws_lb.main.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.acm_certificate_arn

  dynamic "default_action" {
    for_each = local.enforce_origin_verify ? [] : [1]
    content {
      type             = "forward"
      target_group_arn = aws_lb_target_group.api.arn
    }
  }

  dynamic "default_action" {
    for_each = local.enforce_origin_verify ? [1] : []
    content {
      type = "fixed-response"
      # A forward-only attribute: leaving it unset keeps the old target group
      # from lingering in state after the action type switches (provider warning).
      target_group_arn = null
      fixed_response {
        content_type = "text/plain"
        message_body = "Forbidden"
        status_code  = "403"
      }
    }
  }
}

resource "aws_lb_listener_rule" "origin_verified" {
  count = local.enforce_origin_verify ? 1 : 0

  listener_arn = local.https ? aws_lb_listener.https[0].arn : aws_lb_listener.http_forward[0].arn
  priority     = 1

  condition {
    http_header {
      http_header_name = "X-Origin-Verify"
      values           = [var.origin_verify_secret]
    }
  }

  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.api.arn
  }
}

resource "aws_lb_listener" "http_redirect" {
  count = local.https ? 1 : 0

  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type = "redirect"
    redirect {
      port        = "443"
      protocol    = "HTTPS"
      status_code = "HTTP_301"
    }
  }
}

# HTTP-only mode (no certificate): the ALB forwards port 80 straight to the API.
resource "aws_lb_listener" "http_forward" {
  count = local.https ? 0 : 1

  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  dynamic "default_action" {
    for_each = local.enforce_origin_verify ? [] : [1]
    content {
      type             = "forward"
      target_group_arn = aws_lb_target_group.api.arn
    }
  }

  dynamic "default_action" {
    for_each = local.enforce_origin_verify ? [1] : []
    content {
      type = "fixed-response"
      # A forward-only attribute: leaving it unset keeps the old target group
      # from lingering in state after the action type switches (provider warning).
      target_group_arn = null
      fixed_response {
        content_type = "text/plain"
        message_body = "Forbidden"
        status_code  = "403"
      }
    }
  }
}

resource "aws_ecs_service" "api" {
  name            = "${local.prefix}-api"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.api.arn
  desired_count   = var.api_desired_count
  launch_type     = "FARGATE"

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.app_security_group_id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = 3000
  }

  depends_on = [
    aws_lb_listener.https,
    aws_lb_listener.http_redirect,
    aws_lb_listener.http_forward,
  ]

  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }
}

resource "aws_ecs_service" "worker" {
  name            = "${local.prefix}-worker"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.worker.arn
  desired_count   = var.worker_desired_count
  launch_type     = "FARGATE"

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.app_security_group_id]
    assign_public_ip = false
  }

  lifecycle {
    ignore_changes = [task_definition, desired_count]
  }
}

resource "aws_appautoscaling_target" "api" {
  max_capacity       = var.api_max_count
  min_capacity       = var.api_desired_count
  resource_id        = "service/${aws_ecs_cluster.main.name}/${aws_ecs_service.api.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "api_cpu" {
  name               = "${local.prefix}-api-cpu"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.api.resource_id
  scalable_dimension = aws_appautoscaling_target.api.scalable_dimension
  service_namespace  = aws_appautoscaling_target.api.service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
    target_value       = 70
    scale_in_cooldown  = 300
    scale_out_cooldown = 60
  }
}

# ---- worker autoscaling ------------------------------------------------------
# Workers are I/O- and provider-bound (LLM calls, SMTP, FCM), so CPU alone
# under-reacts: a backlog of verification jobs leaves CPUs idle. The primary
# signal is backlog per running task, from the EMF metric the workers publish.
resource "aws_appautoscaling_target" "worker" {
  max_capacity       = var.worker_max_count
  min_capacity       = var.worker_desired_count
  resource_id        = "service/${aws_ecs_cluster.main.name}/${aws_ecs_service.worker.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "worker_backlog" {
  name               = "${local.prefix}-worker-backlog"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.worker.resource_id
  scalable_dimension = aws_appautoscaling_target.worker.scalable_dimension
  service_namespace  = aws_appautoscaling_target.worker.service_namespace

  target_tracking_scaling_policy_configuration {
    target_value = var.worker_backlog_per_task

    customized_metric_specification {
      metrics {
        id          = "backlog"
        label       = "Waiting jobs, all queues"
        return_data = false
        metric_stat {
          stat = "Maximum"
          metric {
            namespace   = "Hatch/Queues"
            metric_name = "WaitingTotal"
          }
        }
      }
      metrics {
        id          = "tasks"
        label       = "Running worker tasks"
        return_data = false
        metric_stat {
          stat = "Average"
          metric {
            namespace   = "ECS/ContainerInsights"
            metric_name = "RunningTaskCount"
            dimensions {
              name  = "ClusterName"
              value = aws_ecs_cluster.main.name
            }
            dimensions {
              name  = "ServiceName"
              value = aws_ecs_service.worker.name
            }
          }
        }
      }
      metrics {
        id          = "backlog_per_task"
        label       = "Backlog per worker task"
        expression  = "backlog / tasks"
        return_data = true
      }
    }

    # Out fast (a verification backlog is user-visible), in slowly: a scale-in
    # stops tasks, and a long LLM job is re-driven by lease expiry, not lost.
    scale_out_cooldown = 60
    scale_in_cooldown  = 600
  }
}

resource "aws_appautoscaling_policy" "worker_cpu" {
  name               = "${local.prefix}-worker-cpu"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.worker.resource_id
  scalable_dimension = aws_appautoscaling_target.worker.scalable_dimension
  service_namespace  = aws_appautoscaling_target.worker.service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
    target_value       = 70
    scale_in_cooldown  = 600
    scale_out_cooldown = 60
  }
}

# ── ALB access logs ──────────────────────────────────────────────────────────
# ELB log delivery supports SSE-S3 only (not KMS).
data "aws_caller_identity" "current" {}
data "aws_elb_service_account" "current" {}

#tfsec:ignore:aws-s3-enable-bucket-logging
resource "aws_s3_bucket" "alb_logs" {
  bucket        = "${var.project}-${var.environment}-alb-logs-${data.aws_caller_identity.current.account_id}"
  force_destroy = var.environment != "production"
}

resource "aws_s3_bucket_public_access_block" "alb_logs" {
  bucket                  = aws_s3_bucket.alb_logs.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "alb_logs" {
  bucket = aws_s3_bucket.alb_logs.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "alb_logs" {
  bucket = aws_s3_bucket.alb_logs.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "alb_logs" {
  bucket = aws_s3_bucket.alb_logs.id
  rule {
    id     = "expire"
    status = "Enabled"
    filter {}
    expiration {
      days = var.alb_log_retention_days
    }
    noncurrent_version_expiration {
      noncurrent_days = 7
    }
  }
}

data "aws_iam_policy_document" "alb_logs" {
  statement {
    sid       = "ElbLogDelivery"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.alb_logs.arn}/alb/AWSLogs/${data.aws_caller_identity.current.account_id}/*"]
    principals {
      type        = "AWS"
      identifiers = [data.aws_elb_service_account.current.arn]
    }
  }

  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.alb_logs.arn, "${aws_s3_bucket.alb_logs.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "alb_logs" {
  bucket = aws_s3_bucket.alb_logs.id
  policy = data.aws_iam_policy_document.alb_logs.json
}
