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

resource "aws_ses_domain_identity" "main" {
  domain = var.domain
}

resource "aws_ses_domain_dkim" "main" {
  domain = aws_ses_domain_identity.main.domain
}

resource "aws_iam_user" "smtp" {
  name = "${var.project}-${var.environment}-ses-smtp"
  path = "/service/"
}

data "aws_iam_policy_document" "send" {
  statement {
    effect    = "Allow"
    actions   = ["ses:SendRawEmail"]
    resources = [aws_ses_domain_identity.main.arn]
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
