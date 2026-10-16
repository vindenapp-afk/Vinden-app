output "verification_txt" {
  description = "TXT record: name _amazonses.<domain>, value below"
  value       = var.create_identity ? aws_ses_domain_identity.main[0].verification_token : null
}

output "dkim_cname_names" {
  description = "Create CNAMEs <token>._domainkey.<domain> -> <token>.dkim.amazonses.com for each token"
  value       = var.create_identity ? aws_ses_domain_dkim.main[0].dkim_tokens : []
}

output "smtp_endpoint" {
  value = "email-smtp.${data.aws_region.current.name}.amazonaws.com"
}

output "smtp_url" {
  description = "SMTP_URL for the Secrets Manager JSON (STARTTLS on 587)"
  # urlencode(): SMTP passwords contain "/" and "+", which break a raw URL
  # (the "/" ends the authority, so nodemailer would read a wrong host).
  value     = "smtp://${urlencode(aws_iam_access_key.smtp.id)}:${urlencode(aws_iam_access_key.smtp.ses_smtp_password_v4)}@email-smtp.${data.aws_region.current.name}.amazonaws.com:587"
  sensitive = true
}

output "dns_records" {
  description = "Every record to publish at the DNS host for this identity (none when it is reused)"
  value = !var.create_identity ? [] : concat(
    [{ type = "TXT", name = "_amazonses.${var.domain}", value = aws_ses_domain_identity.main[0].verification_token }],
    [for t in aws_ses_domain_dkim.main[0].dkim_tokens : { type = "CNAME", name = "${t}._domainkey.${var.domain}", value = "${t}.dkim.amazonses.com" }],
    var.mail_from_subdomain == "" ? [] : [
      { type = "MX", name = "${var.mail_from_subdomain}.${var.domain}", value = "10 feedback-smtp.${data.aws_region.current.name}.amazonses.com" },
      { type = "TXT", name = "${var.mail_from_subdomain}.${var.domain}", value = "v=spf1 include:amazonses.com ~all" },
    ],
  )
}
