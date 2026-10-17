# CI/CD on AWS (replaces the GitHub Actions workflows).
#
#   GitHub ──(CodeConnections)──┬─▶ CodeBuild <env>-pr-ci   pull requests + pushes,
#                               │   batch build of infra/codebuild/ci.yml, status
#                               │   reported back to GitHub (enable_pr_ci)
#                               └─▶ CodePipeline <env>-release (push to deploy_branch,
#                                   or a deploy_tag_patterns tag):
#                                     Source → CI (same batch) → [Approve] →
#                                     Deploy API (images, migrate, roll, smoke) → Deploy web
#
# Untrusted pull-request code runs only under the CI role, which can write its
# own logs and reports and nothing else. Only the deploy role can push images,
# touch ECS, the web bucket or CloudFront, and only the pipeline starts it.

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  name       = "hatch-${var.environment}"
  account_id = data.aws_caller_identity.current.account_id
  region     = data.aws_region.current.name

  image      = "aws/codebuild/standard:7.0"
  log_group  = "/hatch/${var.environment}/codebuild"
  cluster    = "arn:aws:ecs:${local.region}:${local.account_id}:cluster/${var.cluster_name}"
  repo_names = [for u in [var.ecr_api_repository_url, var.ecr_ai_repository_url] : split("/", u)[1]]

  pr_ci_project  = "${local.name}-pr-ci"
  ci_project     = "${local.name}-ci"
  api_project    = "${local.name}-deploy-api"
  web_project    = "${local.name}-deploy-web"
  build_projects = [local.pr_ci_project, local.ci_project, local.api_project, local.web_project]
  project_arns   = [for p in local.build_projects : "arn:aws:codebuild:${local.region}:${local.account_id}:project/${p}"]

  dockerhub = var.dockerhub_secret_arn != "" ? {
    DOCKERHUB_USERNAME = "${var.dockerhub_secret_arn}:username"
    DOCKERHUB_TOKEN    = "${var.dockerhub_secret_arn}:token"
  } : {}
}

# ── GitHub connection ────────────────────────────────────────────────────────
# Created PENDING. Finish it once in the console (Developer Tools → Settings →
# Connections → Update pending connection), which installs the AWS Connector
# GitHub app on the repository.
resource "aws_codeconnections_connection" "github" {
  name          = "${local.name}-github"
  provider_type = "GitHub"
}

# ── Artifacts and logs ───────────────────────────────────────────────────────
resource "aws_s3_bucket" "artifacts" {
  bucket        = "${local.name}-pipeline-${local.account_id}"
  force_destroy = true # build outputs only; nothing here is a record
}

resource "aws_s3_bucket_public_access_block" "artifacts" {
  bucket                  = aws_s3_bucket.artifacts.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  rule {
    id     = "expire"
    status = "Enabled"
    filter {}
    expiration {
      days = 30
    }
    noncurrent_version_expiration {
      noncurrent_days = 7
    }
  }
}

data "aws_iam_policy_document" "artifacts_tls" {
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.artifacts.arn, "${aws_s3_bucket.artifacts.arn}/*"]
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

resource "aws_s3_bucket_policy" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  policy = data.aws_iam_policy_document.artifacts_tls.json
}

resource "aws_cloudwatch_log_group" "builds" {
  name              = local.log_group
  retention_in_days = var.log_retention_days
}

# ── IAM ──────────────────────────────────────────────────────────────────────
data "aws_iam_policy_document" "codebuild_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["codebuild.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [local.account_id]
    }
  }
}

# What every build needs: its logs, test reports, the source connection (only
# for this repository) and the pipeline's artifacts. The wildcards are log
# streams of one log group and objects of one bucket, both owned by this module.
#tfsec:ignore:aws-iam-no-policy-wildcards
data "aws_iam_policy_document" "build_common" {
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.builds.arn}:*"]
  }

  statement {
    sid = "Reports"
    actions = [
      "codebuild:CreateReportGroup", "codebuild:CreateReport", "codebuild:UpdateReport",
      "codebuild:BatchPutTestCases", "codebuild:BatchPutCodeCoverages",
    ]
    resources = ["arn:aws:codebuild:${local.region}:${local.account_id}:report-group/${local.name}-*"]
  }

  statement {
    sid       = "ConnectionToken"
    actions   = ["codeconnections:GetConnection", "codeconnections:GetConnectionToken"]
    resources = [aws_codeconnections_connection.github.arn]
  }

  statement {
    sid       = "ConnectionClone"
    actions   = ["codeconnections:UseConnection"]
    resources = [aws_codeconnections_connection.github.arn]
    condition {
      # IfExists: some calls (CodePipeline's permission pre-check) carry no
      # repository; StringEquals denied those. Other repositories stay denied.
      test     = "StringEqualsIfExists"
      variable = "codeconnections:FullRepositoryId"
      values   = [var.github_repository]
    }
  }

  statement {
    sid       = "Artifacts"
    actions   = ["s3:GetObject", "s3:GetObjectVersion", "s3:PutObject"]
    resources = ["${aws_s3_bucket.artifacts.arn}/*"]
  }
}

# Inherits build_common (its own log group and artifact bucket wildcards).
#tfsec:ignore:aws-iam-no-policy-wildcards
data "aws_iam_policy_document" "ci" {
  source_policy_documents = [data.aws_iam_policy_document.build_common.json]

  # The CI projects are also their own batch service role: a batch starts and
  # retries its child builds.
  statement {
    sid       = "BatchChildren"
    actions   = ["codebuild:StartBuild", "codebuild:StopBuild", "codebuild:RetryBuild"]
    resources = [for p in [local.pr_ci_project, local.ci_project] : "arn:aws:codebuild:${local.region}:${local.account_id}:project/${p}"]
  }

  dynamic "statement" {
    for_each = var.dockerhub_secret_arn != "" ? [1] : []
    content {
      sid       = "DockerHubLogin"
      actions   = ["secretsmanager:GetSecretValue"]
      resources = [var.dockerhub_secret_arn]
    }
  }
}

resource "aws_iam_role" "ci" {
  name               = "${local.name}-codebuild-ci"
  assume_role_policy = data.aws_iam_policy_document.codebuild_trust.json
}

resource "aws_iam_role_policy" "ci" {
  name   = "ci"
  role   = aws_iam_role.ci.id
  policy = data.aws_iam_policy_document.ci.json
}

# Deploy = push images, register task definitions, run the migrate task, roll
# services, sync the web bucket, invalidate CloudFront. It cannot change
# infrastructure (Terraform is applied by a human with their own credentials).
#tfsec:ignore:aws-iam-no-policy-wildcards
data "aws_iam_policy_document" "deploy" {
  source_policy_documents = [data.aws_iam_policy_document.build_common.json]

  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid = "EcrPush"
    actions = [
      "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:CompleteLayerUpload",
      "ecr:DescribeImages", "ecr:GetDownloadUrlForLayer", "ecr:InitiateLayerUpload",
      "ecr:PutImage", "ecr:UploadLayerPart",
    ]
    resources = [for r in local.repo_names : "arn:aws:ecr:${local.region}:${local.account_id}:repository/${r}"]
  }

  # Register/Describe task definition do not support resource-level scoping.
  statement {
    sid       = "EcsTaskDefinitions"
    actions   = ["ecs:DescribeTaskDefinition", "ecs:RegisterTaskDefinition"]
    resources = ["*"]
  }

  statement {
    sid       = "EcsServices"
    actions   = ["ecs:DescribeServices", "ecs:UpdateService"]
    resources = ["arn:aws:ecs:${local.region}:${local.account_id}:service/${var.cluster_name}/*"]
  }

  statement {
    sid       = "EcsRunMigrate"
    actions   = ["ecs:RunTask"]
    resources = ["arn:aws:ecs:${local.region}:${local.account_id}:task-definition/${var.migrate_task_family}:*"]
    condition {
      test     = "ArnEquals"
      variable = "ecs:cluster"
      values   = [local.cluster]
    }
  }

  statement {
    sid       = "EcsDescribeTasks"
    actions   = ["ecs:DescribeTasks"]
    resources = ["arn:aws:ecs:${local.region}:${local.account_id}:task/${var.cluster_name}/*"]
  }

  statement {
    sid       = "PassTaskRoles"
    actions   = ["iam:PassRole"]
    resources = ["arn:aws:iam::${local.account_id}:role/${local.name}-ecs-*"]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs-tasks.amazonaws.com"]
    }
  }

  statement {
    sid       = "WebBucketList"
    actions   = ["s3:ListBucket"]
    resources = ["arn:aws:s3:::${var.web_bucket_name}"]
  }

  statement {
    sid       = "WebBucketObjects"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["arn:aws:s3:::${var.web_bucket_name}/*"]
  }

  statement {
    sid       = "CloudFrontInvalidate"
    actions   = ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"]
    resources = ["arn:aws:cloudfront::${local.account_id}:distribution/${var.web_distribution_id}"]
  }
}

resource "aws_iam_role" "deploy" {
  name               = "${local.name}-codebuild-deploy"
  assume_role_policy = data.aws_iam_policy_document.codebuild_trust.json
}

resource "aws_iam_role_policy" "deploy" {
  name   = "deploy"
  role   = aws_iam_role.deploy.id
  policy = data.aws_iam_policy_document.deploy.json
}

data "aws_iam_policy_document" "pipeline_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["codepipeline.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [local.account_id]
    }
  }
}

# Object wildcard: the artifact bucket is this pipeline's own.
#tfsec:ignore:aws-iam-no-policy-wildcards
data "aws_iam_policy_document" "pipeline" {
  statement {
    sid       = "ArtifactObjects"
    actions   = ["s3:GetObject", "s3:GetObjectVersion", "s3:PutObject", "s3:PutObjectAcl"]
    resources = ["${aws_s3_bucket.artifacts.arn}/*"]
  }

  statement {
    sid       = "ArtifactBucket"
    actions   = ["s3:GetBucketVersioning", "s3:GetBucketLocation", "s3:ListBucket"]
    resources = [aws_s3_bucket.artifacts.arn]
  }

  statement {
    sid       = "Source"
    actions   = ["codeconnections:UseConnection"]
    resources = [aws_codeconnections_connection.github.arn]
    condition {
      # IfExists: some calls (CodePipeline's permission pre-check) carry no
      # repository; StringEquals denied those. Other repositories stay denied.
      test     = "StringEqualsIfExists"
      variable = "codeconnections:FullRepositoryId"
      values   = [var.github_repository]
    }
  }

  statement {
    sid = "Builds"
    actions = [
      "codebuild:StartBuild", "codebuild:BatchGetBuilds",
      "codebuild:StartBuildBatch", "codebuild:BatchGetBuildBatches",
    ]
    resources = local.project_arns
  }
}

resource "aws_iam_role" "pipeline" {
  name               = "${local.name}-codepipeline"
  assume_role_policy = data.aws_iam_policy_document.pipeline_trust.json
}

resource "aws_iam_role_policy" "pipeline" {
  name   = "pipeline"
  role   = aws_iam_role.pipeline.id
  policy = data.aws_iam_policy_document.pipeline.json
}

# ── CodeBuild projects ───────────────────────────────────────────────────────
# Every CI job is one entry of the batch in infra/codebuild/ci.yml; entries pick
# their own compute size and Docker (privileged) mode.

resource "aws_codebuild_project" "pr_ci" {
  count = var.enable_pr_ci ? 1 : 0

  name          = local.pr_ci_project
  description   = "CI for pull requests and pushes to ${join(", ", var.pr_ci_branches)}"
  service_role  = aws_iam_role.ci.arn
  build_timeout = 60

  source {
    type                = "GITHUB"
    location            = "https://github.com/${var.github_repository}.git"
    buildspec           = "infra/codebuild/ci.yml"
    git_clone_depth     = 0 # the secret scan reads the full history
    report_build_status = true

    auth {
      type     = "CODECONNECTIONS"
      resource = aws_codeconnections_connection.github.arn
    }
  }

  build_batch_config {
    service_role    = aws_iam_role.ci.arn
    timeout_in_mins = 90

    # Explicit, or AWS fills in its defaults and every plan shows a diff. The
    # CI batch has 11 entries; the cap stops a runaway buildspec from fanning out.
    restrictions {
      maximum_builds_allowed = 20
      compute_types_allowed  = ["BUILD_GENERAL1_SMALL", "BUILD_GENERAL1_MEDIUM", "BUILD_GENERAL1_LARGE"]
    }
  }

  artifacts {
    type = "NO_ARTIFACTS"
  }

  environment {
    type            = "LINUX_CONTAINER"
    compute_type    = "BUILD_GENERAL1_MEDIUM"
    image           = local.image
    privileged_mode = false

    dynamic "environment_variable" {
      for_each = local.dockerhub
      content {
        name  = environment_variable.key
        value = environment_variable.value
        type  = "SECRETS_MANAGER"
      }
    }
  }

  cache {
    type  = "LOCAL"
    modes = ["LOCAL_DOCKER_LAYER_CACHE", "LOCAL_CUSTOM_CACHE"]
  }

  logs_config {
    cloudwatch_logs {
      group_name  = aws_cloudwatch_log_group.builds.name
      stream_name = "pr-ci"
    }
  }
}

# CodeBuild's account-level GitHub credential = this connection. Webhooks are
# created through it (a project-level CODECONNECTIONS auth alone was refused by
# GitHub with OAuthProviderException). One per account and server type, so only
# the environment that runs PR CI (staging) sets it.
resource "aws_codebuild_source_credential" "github" {
  count = var.enable_pr_ci ? 1 : 0

  auth_type   = "CODECONNECTIONS"
  server_type = "GITHUB"
  token       = aws_codeconnections_connection.github.arn
}

resource "aws_codebuild_webhook" "pr_ci" {
  count = var.enable_pr_ci && var.pr_webhook_enabled ? 1 : 0

  depends_on = [aws_codebuild_source_credential.github]

  project_name = aws_codebuild_project.pr_ci[0].name
  build_type   = "BUILD_BATCH"

  # Manual: CodeBuild registers the webhook and returns its URL and secret; the
  # hook is added once in the repository settings. Automatic creation through
  # the GitHub App connection was refused by GitHub (OAuthProviderException)
  # on every attempt, with the app active and holding repository-hooks write.
  manual_creation = var.pr_webhook_manual

  filter_group {
    filter {
      type    = "EVENT"
      pattern = "PULL_REQUEST_CREATED, PULL_REQUEST_UPDATED, PULL_REQUEST_REOPENED"
    }
  }

  # Pushes too, only for the branches listed (default none): a push to the
  # release branch already runs the full batch inside the release pipeline,
  # and duplicate batches exhausted the account's 15-build queue.
  dynamic "filter_group" {
    for_each = length(var.pr_ci_branches) > 0 ? [1] : []
    content {
      filter {
        type    = "EVENT"
        pattern = "PUSH"
      }
      filter {
        type    = "HEAD_REF"
        pattern = "^refs/heads/(${join("|", var.pr_ci_branches)})$"
      }
    }
  }
}

resource "aws_codebuild_project" "ci" {
  name          = local.ci_project
  description   = "Release gate: the full CI batch on the commit being deployed"
  service_role  = aws_iam_role.ci.arn
  build_timeout = 60

  source {
    type      = "CODEPIPELINE"
    buildspec = "infra/codebuild/ci.yml"
  }

  build_batch_config {
    service_role    = aws_iam_role.ci.arn
    timeout_in_mins = 90

    # Explicit, or AWS fills in its defaults and every plan shows a diff. The
    # CI batch has 11 entries; the cap stops a runaway buildspec from fanning out.
    restrictions {
      maximum_builds_allowed = 20
      compute_types_allowed  = ["BUILD_GENERAL1_SMALL", "BUILD_GENERAL1_MEDIUM", "BUILD_GENERAL1_LARGE"]
    }
  }

  artifacts {
    type = "CODEPIPELINE"
  }

  environment {
    type            = "LINUX_CONTAINER"
    compute_type    = "BUILD_GENERAL1_MEDIUM"
    image           = local.image
    privileged_mode = false

    dynamic "environment_variable" {
      for_each = local.dockerhub
      content {
        name  = environment_variable.key
        value = environment_variable.value
        type  = "SECRETS_MANAGER"
      }
    }
  }

  cache {
    type  = "LOCAL"
    modes = ["LOCAL_DOCKER_LAYER_CACHE", "LOCAL_CUSTOM_CACHE"]
  }

  logs_config {
    cloudwatch_logs {
      group_name  = aws_cloudwatch_log_group.builds.name
      stream_name = "ci"
    }
  }
}

resource "aws_codebuild_project" "deploy_api" {
  name          = local.api_project
  description   = "Build and push images, migrate, roll api + worker + ai, smoke-check"
  service_role  = aws_iam_role.deploy.arn
  build_timeout = 60

  source {
    type      = "CODEPIPELINE"
    buildspec = "infra/codebuild/deploy-api.yml"
  }

  artifacts {
    type = "CODEPIPELINE"
  }

  environment {
    type            = "LINUX_CONTAINER"
    compute_type    = "BUILD_GENERAL1_MEDIUM"
    image           = local.image
    privileged_mode = true # docker build

    environment_variable {
      name  = "ECR_API_REPOSITORY_URL"
      value = var.ecr_api_repository_url
    }
    environment_variable {
      name  = "ECR_AI_REPOSITORY_URL"
      value = var.ecr_ai_repository_url
    }
    environment_variable {
      name  = "ECS_CLUSTER"
      value = var.cluster_name
    }
    environment_variable {
      name  = "ECS_SERVICE_API"
      value = var.api_service_name
    }
    environment_variable {
      name  = "ECS_SERVICE_WORKER"
      value = var.worker_service_name
    }
    environment_variable {
      name  = "ECS_SERVICE_AI"
      value = var.ai_service_name
    }
    environment_variable {
      name  = "MIGRATE_TASK_FAMILY"
      value = var.migrate_task_family
    }
    environment_variable {
      name  = "PRIVATE_SUBNET_IDS"
      value = join(",", var.private_subnet_ids)
    }
    environment_variable {
      name  = "APP_SECURITY_GROUP_ID"
      value = var.app_security_group_id
    }
    environment_variable {
      name  = "API_BASE_URL"
      value = var.api_base_url
    }
  }

  logs_config {
    cloudwatch_logs {
      group_name  = aws_cloudwatch_log_group.builds.name
      stream_name = "deploy-api"
    }
  }
}

resource "aws_codebuild_project" "deploy_web" {
  name          = local.web_project
  description   = "Build the SPA, sync it to the web bucket, invalidate the shell"
  service_role  = aws_iam_role.deploy.arn
  build_timeout = 30

  source {
    type      = "CODEPIPELINE"
    buildspec = "infra/codebuild/deploy-web.yml"
  }

  artifacts {
    type = "CODEPIPELINE"
  }

  environment {
    type         = "LINUX_CONTAINER"
    compute_type = "BUILD_GENERAL1_MEDIUM"
    image        = local.image

    environment_variable {
      name  = "WEB_BUCKET"
      value = var.web_bucket_name
    }
    environment_variable {
      name  = "CLOUDFRONT_DISTRIBUTION_ID"
      value = var.web_distribution_id
    }
    # Public OAuth client id baked into the SPA (Vite inlines VITE_*); empty
    # hides the "Continue with Google" button.
    environment_variable {
      name  = "VITE_GOOGLE_CLIENT_ID"
      value = var.google_web_client_id
    }
  }

  logs_config {
    cloudwatch_logs {
      group_name  = aws_cloudwatch_log_group.builds.name
      stream_name = "deploy-web"
    }
  }
}

# ── Release pipeline ─────────────────────────────────────────────────────────
resource "aws_codepipeline" "release" {
  name           = "${local.name}-release"
  role_arn       = aws_iam_role.pipeline.arn
  pipeline_type  = "V2"
  execution_mode = "QUEUED" # one release at a time, never cancelled mid-roll

  artifact_store {
    type     = "S3"
    location = aws_s3_bucket.artifacts.bucket
  }

  stage {
    name = "Source"
    action {
      name             = "Source"
      category         = "Source"
      owner            = "AWS"
      provider         = "CodeStarSourceConnection"
      version          = "1"
      output_artifacts = ["source"]
      configuration = {
        ConnectionArn    = aws_codeconnections_connection.github.arn
        FullRepositoryId = var.github_repository
        BranchName       = var.deploy_branch
        DetectChanges    = "false" # the trigger below starts executions
        # A git clone instead of a zip: the secret scan needs history, and
        # CODEBUILD_RESOLVED_SOURCE_VERSION is the commit sha.
        OutputArtifactFormat = "CODEBUILD_CLONE_REF"
      }
    }
  }

  stage {
    name = "CI"
    action {
      name            = "CI"
      category        = "Build"
      owner           = "AWS"
      provider        = "CodeBuild"
      version         = "1"
      input_artifacts = ["source"]
      configuration = {
        ProjectName      = aws_codebuild_project.ci.name
        BatchEnabled     = "true"
        CombineArtifacts = "false"
      }
    }
  }

  dynamic "stage" {
    for_each = var.require_approval ? [1] : []
    content {
      name = "Approve"
      action {
        name     = "Approve"
        category = "Approval"
        owner    = "AWS"
        provider = "Manual"
        version  = "1"
        configuration = {
          CustomData = "CI passed. Approve to deploy to ${var.environment}."
        }
      }
    }
  }

  # API first (migrations run inside it), then the web client that talks to it.
  stage {
    name = "Deploy"
    action {
      name            = "API"
      category        = "Build"
      owner           = "AWS"
      provider        = "CodeBuild"
      version         = "1"
      run_order       = 1
      input_artifacts = ["source"]
      configuration = {
        ProjectName = aws_codebuild_project.deploy_api.name
      }
    }
    action {
      name            = "Web"
      category        = "Build"
      owner           = "AWS"
      provider        = "CodeBuild"
      version         = "1"
      run_order       = 2
      input_artifacts = ["source"]
      configuration = {
        ProjectName = aws_codebuild_project.deploy_web.name
      }
    }
  }

  trigger {
    provider_type = "CodeStarSourceConnection"
    git_configuration {
      source_action_name = "Source"
      push {
        dynamic "branches" {
          for_each = length(var.deploy_tag_patterns) == 0 ? [1] : []
          content {
            includes = [var.deploy_branch]
          }
        }
        dynamic "tags" {
          for_each = length(var.deploy_tag_patterns) > 0 ? [1] : []
          content {
            includes = var.deploy_tag_patterns
          }
        }
      }
    }
  }
}

# ── Release notifications ────────────────────────────────────────────────────
resource "aws_codestarnotifications_notification_rule" "release" {
  count = var.notifications_enabled ? 1 : 0

  name        = "${local.name}-release"
  resource    = aws_codepipeline.release.arn
  detail_type = "BASIC"
  event_type_ids = [
    "codepipeline-pipeline-pipeline-execution-failed",
    "codepipeline-pipeline-pipeline-execution-succeeded",
    "codepipeline-pipeline-manual-approval-needed",
  ]

  target {
    address = var.notification_topic_arn
  }
}
