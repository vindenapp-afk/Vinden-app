# Which task definitions receive which Secrets Manager keys. Plan-only against a
# mock provider: no AWS credentials, no state, nothing created.
#
#   cd infra/terraform/modules/ecs && terraform init -backend=false && terraform test

mock_provider "aws" {}

variables {
  environment           = "staging"
  vpc_id                = "vpc-0123456789abcdef0"
  public_subnet_ids     = ["subnet-0000000000000000a", "subnet-0000000000000000b"]
  private_subnet_ids    = ["subnet-0000000000000000c", "subnet-0000000000000000d"]
  app_security_group_id = "sg-0000000000000000a"
  alb_security_group_id = "sg-0000000000000000b"
  ecr_api_url           = "123456789012.dkr.ecr.ap-south-1.amazonaws.com/hatch-api"
  ecr_ai_url            = "123456789012.dkr.ecr.ap-south-1.amazonaws.com/hatch-ai"
  api_image_digest      = "sha256:0000000000000000000000000000000000000000000000000000000000000000"
  ai_image_digest       = "sha256:1111111111111111111111111111111111111111111111111111111111111111"
  secrets_arn           = "arn:aws:secretsmanager:ap-south-1:123456789012:secret:hatch/staging/app-AbCdEf"
  s3_bucket_arn         = "arn:aws:s3:::hatch-staging-uploads"
}

run "admin_login_off_by_default" {
  command = plan

  assert {
    condition = alltrue([
      for s in jsondecode(aws_ecs_task_definition.api.container_definitions)[0].secrets : !startswith(s.name, "ADMIN_")
    ])
    error_message = "api must not reference ADMIN_* keys unless bootstrap_admin_enabled is true"
  }

  # Unchanged list (same order as the worker's map iteration), so turning the
  # feature off produces no task-definition diff.
  assert {
    condition = [
      for s in jsondecode(aws_ecs_task_definition.api.container_definitions)[0].secrets : s.name
      ] == [
      for s in jsondecode(aws_ecs_task_definition.worker.container_definitions)[0].secrets : s.name
    ]
    error_message = "with the admin login off, api and worker must reference the same keys in the same order"
  }
}

run "admin_login_reaches_api_only" {
  command = plan

  variables {
    bootstrap_admin_enabled = true
  }

  assert {
    condition = length([
      for s in jsondecode(aws_ecs_task_definition.api.container_definitions)[0].secrets : s
      if contains(["ADMIN_EMAIL", "ADMIN_PASSWORD_HASH"], s.name)
    ]) == 2
    error_message = "api must reference ADMIN_EMAIL and ADMIN_PASSWORD_HASH when enabled"
  }

  assert {
    condition = alltrue([
      for s in jsondecode(aws_ecs_task_definition.api.container_definitions)[0].secrets :
      s.valueFrom == "${var.secrets_arn}:${s.name}::"
    ])
    error_message = "every api secret must be a JSON-key reference into the app secret"
  }

  assert {
    condition = alltrue(flatten([
      for td in [
        aws_ecs_task_definition.worker,
        aws_ecs_task_definition.migrate,
        aws_ecs_task_definition.ai,
        ] : [
        for c in jsondecode(td.container_definitions) : [
          for s in try(c.secrets, []) : !startswith(s.name, "ADMIN_")
        ]
      ]
    ]))
    error_message = "worker, migrate and ai must never receive ADMIN_* keys"
  }

  assert {
    condition = alltrue([
      for e in jsondecode(aws_ecs_task_definition.api.container_definitions)[0].environment : !startswith(e.name, "ADMIN_")
    ])
    error_message = "admin credentials must come from Secrets Manager, never plain task-definition environment"
  }
}

run "refused_in_production" {
  command = plan

  variables {
    environment             = "production"
    bootstrap_admin_enabled = true
    acm_certificate_arn     = "arn:aws:acm:ap-south-1:123456789012:certificate/00000000-0000-0000-0000-000000000000"
  }

  expect_failures = [var.bootstrap_admin_enabled]
}

run "admin_keys_rejected_in_shared_list" {
  command = plan

  variables {
    secret_keys = {
      DATABASE_URL        = ""
      ADMIN_PASSWORD_HASH = ""
    }
  }

  expect_failures = [var.secret_keys]
}
