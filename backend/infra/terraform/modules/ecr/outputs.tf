output "api_repository_url" {
  value = aws_ecr_repository.api.repository_url
}

output "ai_repository_url" {
  value = aws_ecr_repository.ai.repository_url
}
