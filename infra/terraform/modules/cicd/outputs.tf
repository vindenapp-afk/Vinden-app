output "github_connection_arn" {
  value = aws_codeconnections_connection.github.arn
}

output "github_connection_status" {
  description = "PENDING until the handshake is completed in the console"
  value       = aws_codeconnections_connection.github.connection_status
}

output "pipeline_name" {
  value = aws_codepipeline.release.name
}

output "pr_ci_project" {
  value = var.enable_pr_ci ? aws_codebuild_project.pr_ci[0].name : null
}

output "build_log_group" {
  value = aws_cloudwatch_log_group.builds.name
}

output "pr_webhook_payload_url" {
  description = "GitHub webhook Payload URL (manual creation)"
  value       = length(aws_codebuild_webhook.pr_ci) > 0 ? aws_codebuild_webhook.pr_ci[0].payload_url : null
}

output "pr_webhook_secret" {
  description = "GitHub webhook Secret (manual creation)"
  value       = length(aws_codebuild_webhook.pr_ci) > 0 ? aws_codebuild_webhook.pr_ci[0].secret : null
  sensitive   = true
}
