# --- Balanceador: /api vai para a API e o resto para o Next, na mesma origem. Por isso não há CORS. ---

resource "aws_lb" "main" {
  name            = local.name
  subnets         = aws_subnet.public[*].id
  security_groups = [aws_security_group.alb.id]
}

resource "aws_lb_target_group" "main" {
  for_each             = { web = { port = 3000, path = "/healthz" }, api = { port = 3001, path = "/api/health" } }
  name                 = "${local.name}-${each.key}"
  port                 = each.value.port
  protocol             = "HTTP"
  target_type          = "ip"
  vpc_id               = aws_vpc.main.id
  deregistration_delay = 30
  health_check { path = each.value.path }
}

resource "aws_lb_listener" "https" {
  load_balancer_arn = aws_lb.main.arn
  port              = 443
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.certificate_arn
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.main["web"].arn
  }
}

resource "aws_lb_listener_rule" "api" {
  listener_arn = aws_lb_listener.https.arn
  priority     = 10
  condition {
    path_pattern { values = ["/api/*"] }
  }
  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.main["api"].arn
  }
}

# --- ECS Fargate: API, worker e web. API e worker são a mesma imagem com comandos diferentes. ---

locals {
  core_env = {
    PGHOST                     = aws_rds_cluster.main.endpoint
    PGUSER                     = aws_rds_cluster.main.master_username
    PGDATABASE                 = aws_rds_cluster.main.database_name
    PGSSLMODE                  = "verify-full"
    AWS_REGION                 = var.region
    COOKIE_SECURE              = "true"
    PAYMENT_REQUESTS_QUEUE_URL = aws_sqs_queue.main["payment-requests"].url
    PAYMENT_RESULTS_QUEUE_URL  = aws_sqs_queue.main["payment-results"].url
  }
  services = {
    api    = { image = var.core_image, command = ["node", "server.js"], count = 2, port = 3001, env = local.core_env, secrets = true }
    worker = { image = var.core_image, command = ["node", "worker.js"], count = 1, port = null, env = local.core_env, secrets = true }
    web    = { image = var.web_image, command = null, count = 2, port = 3000, env = { API_URL = "https://${var.domain}" }, secrets = false }
  }
}

resource "aws_ecs_cluster" "main" { name = local.name }

resource "aws_cloudwatch_log_group" "main" {
  for_each          = toset(["api", "worker", "web", "payments"])
  name              = "/${local.name}/${each.key}"
  retention_in_days = 30 # o padrão é guardar, e cobrar, para sempre
}

resource "aws_ecs_task_definition" "main" {
  for_each                 = local.services
  family                   = "${local.name}-${each.key}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 256
  memory                   = 512
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = each.key == "worker" ? aws_iam_role.worker.arn : null # só o worker fala com a AWS

  container_definitions = jsonencode([{
    name         = each.key
    image        = each.value.image
    command      = each.value.command
    essential    = true
    portMappings = each.value.port == null ? [] : [{ containerPort = each.value.port }]
    environment  = [for name, value in each.value.env : { name = name, value = value }]
    secrets = each.value.secrets ? [for name in ["PGPASSWORD", "JWT_SECRET"] : {
      name = name, valueFrom = "${aws_secretsmanager_secret.core.arn}:${name}::"
    }] : []
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.main[each.key].name
        awslogs-region        = var.region
        awslogs-stream-prefix = each.key
      }
    }
  }])
}

resource "aws_ecs_service" "main" {
  for_each        = local.services
  name            = each.key
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.main[each.key].arn
  desired_count   = each.value.count
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.tasks.id]
    assign_public_ip = true
  }
  dynamic "load_balancer" {
    for_each = each.value.port == null ? [] : [each.value.port]
    content {
      target_group_arn = aws_lb_target_group.main[each.key].arn
      container_name   = each.key
      container_port   = load_balancer.value
    }
  }
  deployment_circuit_breaker {
    enable   = true
    rollback = true # versão que não passa no health check volta sozinha para a anterior
  }
  depends_on = [aws_lb_listener.https]
}

# --- Lambda de pagamentos ---

data "archive_file" "payments" {
  type        = "zip"
  source_file = "${path.module}/../apps/payments/dist/handler.js"
  output_path = "${path.module}/.terraform/payments.zip"
}

resource "aws_lambda_function" "payments" {
  function_name    = "${local.name}-payments"
  role             = aws_iam_role.payments.arn
  runtime          = "nodejs22.x"
  handler          = "handler.handler"
  filename         = data.archive_file.payments.output_path
  source_code_hash = data.archive_file.payments.output_base64sha256
  timeout          = 30
  memory_size      = 256
  environment {
    variables = {
      PAYMENTS_TABLE            = aws_dynamodb_table.payments.name
      PAYMENT_RESULTS_QUEUE_URL = aws_sqs_queue.main["payment-results"].url
    }
  }
  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.main["payments"].name
  }
}

resource "aws_lambda_event_source_mapping" "payments" {
  event_source_arn        = aws_sqs_queue.main["payment-requests"].arn
  function_name           = aws_lambda_function.payments.arn
  batch_size              = 10
  function_response_types = ["ReportBatchItemFailures"] # sem isto, o batchItemFailures do handler é ignorado
  scaling_config { maximum_concurrency = 10 }           # protege o gateway de pagamento de um pico
}
