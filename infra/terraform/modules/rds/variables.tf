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

variable "db_security_group_id" {
  type = string
}

variable "engine_version" {
  description = "PostgreSQL major version. 16 supports pgvector, pg_trgm and citext on RDS."
  type        = string
  default     = "16"
}

variable "instance_class" {
  description = "db.t4g.micro for staging; db.t4g.small or larger for production."
  type        = string
  default     = "db.t4g.micro"
}

variable "multi_az" {
  description = "Standby in a second AZ (production)."
  type        = bool
  default     = false
}

variable "allocated_storage_gb" {
  type    = number
  default = 20
}

variable "max_allocated_storage_gb" {
  description = "Storage autoscaling ceiling."
  type        = number
  default     = 100
}

variable "backup_retention_days" {
  description = "Automated backup / PITR window (1-35)."
  type        = number
  default     = 7
}

variable "deletion_protection" {
  description = "Block deletion and keep a final snapshot (production)."
  type        = bool
  default     = false
}

variable "apply_immediately" {
  description = "Apply modifications now instead of the maintenance window."
  type        = bool
  default     = false
}

variable "database_name" {
  type    = string
  default = "hatch"
}

variable "database_user" {
  type    = string
  default = "hatch_app"
}

variable "prisma_connection_limit" {
  description = "Per-process Prisma pool size in DATABASE_URL (tasks x this must stay under max_connections)."
  type        = number
  default     = 8
}
