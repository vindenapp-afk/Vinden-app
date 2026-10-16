output "validation_records" {
  description = "CNAMEs to publish at the DNS host (GoDaddy) so ACM can issue the certificates"
  value = distinct([
    for o in concat(
      tolist(aws_acm_certificate.api.domain_validation_options),
      tolist(aws_acm_certificate.web.domain_validation_options),
      flatten([for c in aws_acm_certificate.cdn : tolist(c.domain_validation_options)]),
      ) : {
      type  = o.resource_record_type
      name  = o.resource_record_name
      value = o.resource_record_value
    }
  ])
}

output "api_certificate_arn" {
  description = "Empty until wait_for_validation = true"
  value       = var.wait_for_validation ? aws_acm_certificate_validation.api[0].certificate_arn : ""
}

output "web_certificate_arn" {
  description = "Empty until wait_for_validation = true (us-east-1)"
  value       = var.wait_for_validation ? aws_acm_certificate_validation.web[0].certificate_arn : ""
}

output "cdn_certificate_arn" {
  description = "Empty until wait_for_validation = true, or when no cdn_domain (us-east-1)"
  value       = length(aws_acm_certificate_validation.cdn) > 0 ? aws_acm_certificate_validation.cdn[0].certificate_arn : ""
}
