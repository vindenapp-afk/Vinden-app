# Outbound email through Amazon SES (SMTP interface), replacing a third-party
# SMTP host. The app only needs SMTP_URL, so no application code changes.
#
# After apply:
#   1. Publish the DNS records from the outputs (verification TXT + 3 DKIM CNAMEs).
#   2. Request production access (SES starts in the sandbox: verified
#      recipients only, 200 messages/day).
#   3. Put `smtp_url` into the Secrets Manager JSON as SMTP_URL.
#
# The SMTP credential is an IAM user limited to ses:SendRawEmail from this
# identity. Prefer rotating its access key over sharing it.

terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

# One SES identity per domain per account and region: a second environment in
# the same account (create_identity = false) reuses it and only gets its own
# SMTP user. The environment that creates it owns its DNS records.
resource "aws_ses_domain_identity" "main" {
  count  = var.create_identity ? 1 : 0
  domain = var.domain
}

resource "aws_ses_domain_dkim" "main" {
  count  = var.create_identity ? 1 : 0
  domain = aws_ses_domain_identity.main[0].domain
}

moved {
  from = aws_ses_domain_identity.main
  to   = aws_ses_domain_identity.main[0]
}

moved {
  from = aws_ses_domain_dkim.main
  to   = aws_ses_domain_dkim.main[0]
}

locals {
  identity_arn = var.create_identity ? aws_ses_domain_identity.main[0].arn : "arn:aws:ses:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:identity/${var.domain}"
}

resource "aws_iam_user" "smtp" {
  name = "${var.project}-${var.environment}-ses-smtp"
  path = "/service/"
}

data "aws_iam_policy_document" "send" {
  statement {
    effect    = "Allow"
    actions   = ["ses:SendRawEmail"]
    resources = [local.identity_arn]
  }
}

resource "aws_iam_user_policy" "send" {
  name   = "send-mail"
  user   = aws_iam_user.smtp.name
  policy = data.aws_iam_policy_document.send.json
}

resource "aws_iam_access_key" "smtp" {
  user = aws_iam_user.smtp.name
}

# Custom MAIL FROM: bounces go to <sub>.<domain>, whose MX + SPF point at SES,
# so SPF passes *and* aligns for DMARC. The root domain's own MX/SPF (another
# mail provider) are left alone; DKIM above aligns on its own as well.
resource "aws_ses_domain_mail_from" "main" {
  count = var.create_identity && var.mail_from_subdomain != "" ? 1 : 0

  domain                 = aws_ses_domain_identity.main[0].domain
  mail_from_domain       = "${var.mail_from_subdomain}.${var.domain}"
  behavior_on_mx_failure = "UseDefaultValue"
}
