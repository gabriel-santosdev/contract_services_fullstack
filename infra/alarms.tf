# Poucos alarmes, todos sobre algo que o cliente sente e que exige ação.

resource "aws_sns_topic" "alarms" { name = "${local.name}-alarms" }

# Mensagem na DLQ = um contrato parado em "processando pagamento". Nunca é normal, então uma já basta.
resource "aws_cloudwatch_metric_alarm" "dlq" {
  for_each            = aws_sqs_queue.dlq
  alarm_name          = "${each.value.name}-not-empty"
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  dimensions          = { QueueName = each.value.name }
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 1
  threshold           = 0
  comparison_operator = "GreaterThanThreshold"
  alarm_actions       = [aws_sns_topic.alarms.arn]
}

# O worker registra o atraso do outbox a cada minuto; este filtro transforma o log em métrica.
resource "aws_cloudwatch_log_metric_filter" "outbox_lag" {
  name           = "outbox-lag"
  log_group_name = aws_cloudwatch_log_group.main["worker"].name
  pattern        = "{ $.metric = \"outbox_lag\" }"
  metric_transformation {
    namespace = local.name
    name      = "OutboxLagSeconds"
    value     = "$.outboxLagSeconds"
  }
}

resource "aws_cloudwatch_metric_alarm" "outbox_lag" {
  alarm_name          = "${local.name}-outbox-lag"
  namespace           = local.name
  metric_name         = "OutboxLagSeconds"
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 3
  threshold           = 60
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "breaching" # sem dado, o worker morreu, e isso também é um problema
  alarm_actions       = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "api_errors" {
  alarm_name          = "${local.name}-api-5xx"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_Target_5XX_Count"
  dimensions          = { LoadBalancer = aws_lb.main.arn_suffix, TargetGroup = aws_lb_target_group.main["api"].arn_suffix }
  statistic           = "Sum"
  period              = 60
  evaluation_periods  = 3
  threshold           = 5
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
}
