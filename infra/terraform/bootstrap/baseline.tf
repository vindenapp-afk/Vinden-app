# Account security baseline, applied with the bootstrap (once per account).
#
# Closes the gaps found on a fresh account: no non-root admin identity, no
# password policy, no account-level S3 public-access block, unencrypted EBS by
# default, no audit trail, no Access Analyzer, no threat detection.
#
# Cost: CloudTrail's first copy of management events is free; the trail bucket
# and its KMS key add ~$1/month. GuardDuty bills per analysed event volume
# (30-day free trial) and can be switched off with enable_guardduty = false.
# The tamper-alert rule and SNS email are effectively free at this volume.

variable "admin_user_name" {
  # The account already has this user (created in the console, 2026-10-12).
  # Terraform must ADOPT it with `terraform import` before the first apply
  # (README.md, "Adopting the existing admin user"). If it is not imported,
  # the plan shows `aws_iam_user.admin will be created` and the apply fails
  # with EntityAlreadyExists: IAM user names are unique, so a second user with
  # this name cannot be created. Never "fix" that error by renaming this
  # variable: a different name WOULD create a second administrator.
  description = "Existing human admin IAM user to adopt (no keys are created; console password + MFA are set by hand)"
  type        = string
  default     = "vinden-admin"
}

variable "security_alert_email" {
  description = "Email for audit-tampering alerts. Empty = use budget_email."
  type        = string
  default     = ""
}

variable "enable_guardduty" {
  type    = bool
  default = true
}

variable "audit_log_retention_days" {
  type    = number
  default = 365
}

# ── Identity: stop using root ─────────────────────────────────────────────────
# Root signs in only for account-level tasks. Day-to-day Terraform runs as this
# user through `aws login` (short-lived credentials, MFA at console sign-in).
# MFA is enforced at console sign-in (the only credential path: no access keys
# exist). A Deny-without-MFA policy is not attached because `aws login` CLI
# sessions may not carry aws:MultiFactorAuthPresent and would lock the admin out.
#tfsec:ignore:aws-iam-enforce-group-mfa
resource "aws_iam_group" "admins" {
  name = "hatch-admins"
}

resource "aws_iam_group_policy_attachment" "admins" {
  group      = aws_iam_group.admins.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}

# Adopted, not created (see variable "admin_user_name"). Membership in
# hatch-admins grants AdministratorAccess: full control of every service,
# including IAM, billing and these guardrails' Terraform. The audit bucket and
# key below deny their destructive/weakening actions to everyone but root, so an
# administrator can still STOP the trail (alerted below) but cannot delete or
# rewrite delivered logs. Enable MFA on this user BEFORE the first apply.
resource "aws_iam_user" "admin" {
  name          = var.admin_user_name
  force_destroy = false
}

resource "aws_iam_user_group_membership" "admin" {
  user   = aws_iam_user.admin.name
  groups = [aws_iam_group.admins.name]
}

# No forced expiry: NIST SP 800-63B advises against periodic rotation with MFA.
#tfsec:ignore:aws-iam-set-max-password-age
resource "aws_iam_account_password_policy" "strict" {
  minimum_password_length        = 14
  require_lowercase_characters   = true
  require_uppercase_characters   = true
  require_numbers                = true
  require_symbols                = true
  allow_users_to_change_password = true
  password_reuse_prevention      = 24
}

# ── Data-exposure guardrails ──────────────────────────────────────────────────
resource "aws_s3_account_public_access_block" "account" {
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_ebs_encryption_by_default" "on" {
  enabled = true
}

resource "aws_accessanalyzer_analyzer" "account" {
  analyzer_name = "hatch-account"
  type          = "ACCOUNT"
}

# ── Audit trail (all regions, tamper-evident, CMK-encrypted) ──────────────────
locals {
  trail_name   = "hatch-audit"
  trail_arn    = "arn:aws:cloudtrail:${var.aws_region}:${local.account_id}:trail/${local.trail_name}"
  trail_bucket = "hatch-audit-${local.account_id}"
  root_arn     = "arn:aws:iam::${local.account_id}:root"
}

# Tamper resistance. The bucket and key policies below DENY destructive and
# weakening actions to every principal except the account root user, so an IAM
# administrator (or stolen admin credentials) cannot delete delivered logs,
# rewrite the bucket/key policy, suspend versioning, shorten retention or
# schedule key deletion. Consequences:
#   - Changing these settings later (including through Terraform) must be done
#     signed in as root. Day-to-day `plan` as the admin user still works.
#   - The FIRST apply of this file must run as root: KMS refuses a key policy
#     that would lock out the identity creating it.
# Limits: root is exempt by design (it can always rewrite a bucket policy); an
# administrator can still stop or delete the TRAIL itself (no resource policy
# exists for that without AWS Organizations SCPs). That is detected, not
# prevented: see the tamper-alert rule at the end of this file and GuardDuty.

data "aws_iam_policy_document" "trail_key" {
  statement {
    sid       = "AccountAdministersKey"
    actions   = ["kms:*"]
    resources = ["*"]

    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${local.account_id}:root"]
    }
  }

  statement {
    sid       = "CloudTrailEncrypts"
    actions   = ["kms:GenerateDataKey*"]
    resources = ["*"]

    principals {
      type        = "Service"
      identifiers = ["cloudtrail.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [local.trail_arn]
    }

    condition {
      test     = "StringLike"
      variable = "kms:EncryptionContext:aws:cloudtrail:arn"
      values   = ["arn:aws:cloudtrail:*:${local.account_id}:trail/*"]
    }
  }

  statement {
    sid       = "CloudTrailDescribesKey"
    actions   = ["kms:DescribeKey"]
    resources = ["*"]

    principals {
      type        = "Service"
      identifiers = ["cloudtrail.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [local.trail_arn]
    }
  }

  # Only root may weaken or destroy the key (an unusable key = unreadable logs).
  statement {
    sid    = "DenyKeyTamperingExceptRoot"
    effect = "Deny"
    actions = [
      "kms:ScheduleKeyDeletion", "kms:DisableKey", "kms:DisableKeyRotation", "kms:PutKeyPolicy",
    ]
    resources = ["*"]

    principals {
      type        = "AWS"
      identifiers = ["*"]
    }

    condition {
      test     = "ArnNotEquals"
      variable = "aws:PrincipalArn"
      values   = [local.root_arn]
    }
  }
}

resource "aws_kms_key" "trail" {
  description             = "CloudTrail log encryption (hatch-audit)"
  enable_key_rotation     = true
  deletion_window_in_days = 30
  policy                  = data.aws_iam_policy_document.trail_key.json
}

resource "aws_kms_alias" "trail" {
  name          = "alias/hatch-audit"
  target_key_id = aws_kms_key.trail.key_id
}

# Access to this bucket is itself recorded by the trail (management events).
#tfsec:ignore:aws-s3-enable-bucket-logging
resource "aws_s3_bucket" "trail" {
  bucket = local.trail_bucket

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_ownership_controls" "trail" {
  bucket = aws_s3_bucket.trail.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "trail" {
  bucket                  = aws_s3_bucket.trail.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "trail" {
  bucket = aws_s3_bucket.trail.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "trail" {
  bucket = aws_s3_bucket.trail.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.trail.arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "trail" {
  bucket = aws_s3_bucket.trail.id

  rule {
    id     = "expire-audit-logs"
    status = "Enabled"

    filter {}

    expiration {
      days = var.audit_log_retention_days
    }

    # Same window as current versions: an overwritten log file's original
    # survives for the full retention period (was 30 days, which let an
    # overwrite silently age out the evidence).
    noncurrent_version_expiration {
      noncurrent_days = var.audit_log_retention_days
    }
  }
}

data "aws_iam_policy_document" "trail_bucket" {
  statement {
    sid       = "CloudTrailAclCheck"
    actions   = ["s3:GetBucketAcl"]
    resources = [aws_s3_bucket.trail.arn]

    principals {
      type        = "Service"
      identifiers = ["cloudtrail.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [local.trail_arn]
    }
  }

  statement {
    sid       = "CloudTrailWrite"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.trail.arn}/AWSLogs/${local.account_id}/*"]

    principals {
      type        = "Service"
      identifiers = ["cloudtrail.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [local.trail_arn]
    }
  }

  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.trail.arn, "${aws_s3_bucket.trail.arn}/*"]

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

  # Delivered logs and the bucket's protections can only be changed by root.
  # CloudTrail itself needs only GetBucketAcl/PutObject (allowed above), and S3
  # lifecycle expiry is not an API call by a principal, so neither is affected.
  # aws:PrincipalArn is absent for service principals; ArnNotEquals then
  # evaluates true, so the deny also covers services, none of which need these.
  statement {
    sid    = "DenyLogDeletionAndWeakeningExceptRoot"
    effect = "Deny"
    actions = [
      "s3:DeleteObject", "s3:DeleteObjectVersion", "s3:DeleteBucket",
      "s3:PutBucketPolicy", "s3:DeleteBucketPolicy",
      "s3:PutBucketVersioning", "s3:PutLifecycleConfiguration",
      "s3:PutEncryptionConfiguration", "s3:PutBucketPublicAccessBlock",
      "s3:PutBucketOwnershipControls", "s3:PutBucketObjectLockConfiguration",
    ]
    resources = [aws_s3_bucket.trail.arn, "${aws_s3_bucket.trail.arn}/*"]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    condition {
      test     = "ArnNotEquals"
      variable = "aws:PrincipalArn"
      values   = [local.root_arn]
    }
  }
}

resource "aws_s3_bucket_policy" "trail" {
  bucket = aws_s3_bucket.trail.id
  policy = data.aws_iam_policy_document.trail_bucket.json

  depends_on = [aws_s3_bucket_public_access_block.trail]
}

resource "aws_cloudtrail" "audit" {
  name                          = local.trail_name
  s3_bucket_name                = aws_s3_bucket.trail.id
  kms_key_id                    = aws_kms_key.trail.arn
  is_multi_region_trail         = true
  include_global_service_events = true
  enable_log_file_validation    = true

  depends_on = [aws_s3_bucket_policy.trail]
}

# ── Threat detection ──────────────────────────────────────────────────────────
resource "aws_guardduty_detector" "main" {
  count  = var.enable_guardduty ? 1 : 0
  enable = true

  finding_publishing_frequency = "SIX_HOURS"
}

# ── Tamper alerts ─────────────────────────────────────────────────────────────
# Detects what the policies above cannot prevent (an admin stopping/changing the
# trail, disabling GuardDuty) and any attempt on the audit bucket or key. Uses
# the CloudTrail management-event feed on the default event bus in this region;
# the trail's home region is var.aws_region, so its API calls land here.
locals {
  alert_email = coalesce(var.security_alert_email, var.budget_email)
}

# EventBridge cannot publish to a topic encrypted with the AWS-managed SNS key;
# messages carry API-call metadata only (no log contents).
#tfsec:ignore:aws-sns-enable-topic-encryption
resource "aws_sns_topic" "security_alerts" {
  name = "hatch-security-alerts"
}

resource "aws_cloudwatch_event_rule" "audit_tampering" {
  name        = "hatch-audit-tampering"
  description = "Trail, audit bucket, audit key, GuardDuty or this rule being changed"

  event_pattern = jsonencode({
    "detail-type" = ["AWS API Call via CloudTrail"]
    "$or" = [
      {
        source = ["aws.cloudtrail"]
        detail = { eventName = ["StopLogging", "DeleteTrail", "UpdateTrail", "PutEventSelectors", "PutInsightSelectors"] }
      },
      {
        source = ["aws.s3"]
        detail = {
          eventName = [
            "PutBucketPolicy", "DeleteBucketPolicy", "PutBucketVersioning",
            "PutBucketLifecycle", "DeleteBucketLifecycle",
            "PutBucketEncryption", "DeleteBucketEncryption",
            "PutBucketPublicAccessBlock", "DeleteBucketPublicAccessBlock",
            "PutBucketOwnershipControls", "DeleteBucketOwnershipControls",
            "PutObjectLockConfiguration", "DeleteBucket",
          ]
          requestParameters = { bucketName = [local.trail_bucket] }
        }
      },
      {
        source = ["aws.kms"]
        detail = { eventName = ["ScheduleKeyDeletion", "DisableKey", "DisableKeyRotation", "PutKeyPolicy"] }
      },
      {
        source = ["aws.guardduty"]
        detail = { eventName = ["DeleteDetector", "UpdateDetector", "DisassociateFromMasterAccount"] }
      },
      {
        source = ["aws.events"]
        detail = { eventName = ["DeleteRule", "DisableRule", "RemoveTargets", "PutRule"], requestParameters = { name = ["hatch-audit-tampering"] } }
      },
    ]
  })
}

resource "aws_cloudwatch_event_target" "audit_tampering" {
  rule = aws_cloudwatch_event_rule.audit_tampering.name
  arn  = aws_sns_topic.security_alerts.arn
}

data "aws_iam_policy_document" "security_alerts" {
  statement {
    sid       = "EventBridgePublishes"
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.security_alerts.arn]

    principals {
      type        = "Service"
      identifiers = ["events.amazonaws.com"]
    }

    condition {
      test     = "ArnEquals"
      variable = "aws:SourceArn"
      values   = [aws_cloudwatch_event_rule.audit_tampering.arn]
    }
  }
}

resource "aws_sns_topic_policy" "security_alerts" {
  arn    = aws_sns_topic.security_alerts.arn
  policy = data.aws_iam_policy_document.security_alerts.json
}

# AWS emails a confirmation link; alerts flow only after it is clicked.
resource "aws_sns_topic_subscription" "security_alerts" {
  topic_arn = aws_sns_topic.security_alerts.arn
  protocol  = "email"
  endpoint  = local.alert_email
}

output "admin_user_name" {
  description = "Adopted admin user: confirm MFA is set, then `aws login` as this user instead of root"
  value       = aws_iam_user.admin.name
}

output "audit_trail_bucket" {
  value = aws_s3_bucket.trail.id
}
