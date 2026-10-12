output "verification_txt" {
  description = "TXT record: name _amazonses.<domain>, value below"
  value       = aws_ses_domain_identity.main.verification_token
}

output "dkim_cname_names" {
  description = "Create CNAMEs <token>._domainkey.<domain> -> <token>.dkim.amazonses.com for each token"
  value       = aws_ses_domain_dkim.main.dkim_tokens
}

output "smtp_endpoint" {
  value = "email-smtp.${data.aws_region.current.name}.amazonaws.com"
}

output "smtp_url" {
  description = "SMTP_URL for the Secrets Manager JSON (STARTTLS on 587)"
  value       = "smtp://${aws_iam_access_key.smtp.id}:${aws_iam_access_key.smtp.ses_smtp_password_v4}@email-smtp.${data.aws_region.current.name}.amazonaws.com:587"
  sensitive   = true
}
