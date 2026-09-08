output "bucket_name" {
  value = aws_s3_bucket.uploads.id
}

output "bucket_arn" {
  value = aws_s3_bucket.uploads.arn
}

output "cloudfront_domain" {
  value = aws_cloudfront_distribution.uploads.domain_name
}

output "cloudfront_distribution_id" {
  value = aws_cloudfront_distribution.uploads.id
}
