output "topic_arn" {
  description = "SNS topic every alarm publishes to; subscribe Chatbot / PagerDuty / email here"
  value       = aws_sns_topic.alarms.arn
}
