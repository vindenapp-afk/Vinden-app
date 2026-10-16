output "cluster_name" {
  value = aws_ecs_cluster.main.name
}

output "api_service_name" {
  value = aws_ecs_service.api.name
}

output "worker_service_name" {
  value = aws_ecs_service.worker.name
}

output "ai_service_name" {
  value = aws_ecs_service.ai.name
}

# Put this in the Secrets Manager JSON as AI_SERVICE_URL — the production boot
# guard rejects anything containing "localhost".
output "ai_service_url" {
  value = "http://${aws_service_discovery_service.ai.name}.${aws_service_discovery_private_dns_namespace.main.name}:8000"
}

output "https_enabled" {
  description = "Whether the ALB terminates HTTPS (a certificate was supplied)"
  value       = local.https
}

output "alb_dns_name" {
  value = aws_lb.main.dns_name
}

output "alb_zone_id" {
  value = aws_lb.main.zone_id
}

# CloudWatch dimensions for the alarms module (ALB metrics are keyed by the
# arn *suffix*, not the full ARN).
output "alb_arn_suffix" {
  value = aws_lb.main.arn_suffix
}

output "api_target_group_arn_suffix" {
  value = aws_lb_target_group.api.arn_suffix
}

output "migrate_task_family" {
  value = aws_ecs_task_definition.migrate.family
}
