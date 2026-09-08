# Stores all app secrets as a single JSON blob. ECS task definitions reference
# individual keys via `valueFrom: "<arn>:<key>::"`. The secret value is managed
# out-of-band (console / CLI) — Terraform only creates the container.

resource "aws_secretsmanager_secret" "app" {
  name                    = "${var.project}/${var.environment}/app"
  recovery_window_in_days = var.environment == "production" ? 30 : 7

  tags = {
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id = aws_secretsmanager_secret.app.id

  secret_string = jsonencode(var.initial_secrets)

  lifecycle {
    ignore_changes = [secret_string]
  }
}
