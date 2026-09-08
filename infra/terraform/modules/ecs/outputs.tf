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

output "alb_dns_name" {
  value = aws_lb.main.dns_name
}

output "alb_zone_id" {
  value = aws_lb.main.zone_id
}
