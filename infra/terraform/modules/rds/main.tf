# PostgreSQL 16 on RDS — replaces the external Neon project so the whole stack
# (and its credits/IAM/network boundary) lives in the AWS account.
#
# The app needs only plain Postgres plus three extensions, all supported by RDS:
# citext, pg_trgm and vector (pgvector). Migrations create them with
# CREATE EXTENSION; the master user is a member of rds_superuser, which may.
#
# Two URLs are exposed, same contract as before:
#   DATABASE_URL         — runtime pool. There is no PgBouncer in front, so the
#                          Prisma pool is capped with connection_limit; size it
#                          so (tasks x connection_limit) stays under max_connections.
#   DIRECT_DATABASE_URL  — migrations (prisma migrate deploy).
# Add RDS Proxy later if task counts outgrow the instance's connection budget.

resource "random_password" "master" {
  length  = 32
  special = false # keeps the connection URL free of escaping
}

resource "aws_db_subnet_group" "main" {
  name       = "${var.project}-${var.environment}"
  subnet_ids = var.private_subnet_ids

  tags = {
    Name = "${var.project}-${var.environment}-db-subnets"
  }
}

resource "aws_db_parameter_group" "main" {
  name_prefix = "${var.project}-${var.environment}-pg16-"
  family      = "postgres16"

  # TLS only: the connection strings use sslmode=require, and this makes the
  # server reject anything that does not.
  # apply_method matches what RDS reports for this parameter; leaving the
  # default ("immediate") shows a change on every plan. Value unchanged.
  parameter {
    name         = "rds.force_ssl"
    value        = "1"
    apply_method = "pending-reboot"
  }

  # Log statements slower than one second (CloudWatch Logs export below).
  parameter {
    name  = "log_min_duration_statement"
    value = "1000"
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_db_instance" "main" {
  identifier = "${var.project}-${var.environment}"

  engine         = "postgres"
  engine_version = var.engine_version
  instance_class = var.instance_class

  db_name  = var.database_name
  username = var.database_user
  password = random_password.master.result
  port     = 5432

  allocated_storage     = var.allocated_storage_gb
  max_allocated_storage = var.max_allocated_storage_gb
  storage_type          = "gp3"
  storage_encrypted     = true

  multi_az               = var.multi_az
  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [var.db_security_group_id]
  publicly_accessible    = false
  parameter_group_name   = aws_db_parameter_group.main.name

  backup_retention_period = var.backup_retention_days
  backup_window           = "21:00-22:00" # 02:30-03:30 IST
  maintenance_window      = "sun:22:30-sun:23:30"
  copy_tags_to_snapshot   = true

  auto_minor_version_upgrade      = true
  deletion_protection             = var.deletion_protection
  skip_final_snapshot             = !var.deletion_protection
  final_snapshot_identifier       = var.deletion_protection ? "${var.project}-${var.environment}-final" : null
  enabled_cloudwatch_logs_exports = ["postgresql", "upgrade"]
  apply_immediately               = var.apply_immediately

  tags = {
    Name = "${var.project}-${var.environment}-postgres"
  }

  lifecycle {
    # The generated password lives in state; rotate it out of band without a diff.
    ignore_changes = [password]
  }
}

terraform {
  required_providers {
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}
