output "bucket_name" {
  description = "S3 bucket the CD pipeline syncs the SPA build into"
  value       = aws_s3_bucket.web.bucket
}

output "distribution_id" {
  description = "CloudFront distribution id"
  value       = aws_cloudfront_distribution.web.id
}

output "domain_name" {
  description = "CloudFront domain; point the web_domain CNAME/ALIAS record here"
  value       = aws_cloudfront_distribution.web.domain_name
}
