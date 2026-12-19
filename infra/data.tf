# --- Aurora PostgreSQL: dados do core, que precisam de transação e relacionamento ---

resource "random_password" "database" {
  length  = 32
  special = false
}

resource "random_password" "jwt" {
  length  = 48
  special = false
}

resource "aws_db_subnet_group" "main" {
  name       = local.name
  subnet_ids = aws_subnet.database[*].id
}

resource "aws_rds_cluster" "main" {
  cluster_identifier        = local.name
  engine                    = "aurora-postgresql"
  engine_mode               = "provisioned"
  engine_version            = "17.4"
  database_name             = "contrata"
  master_username           = "contrata"
  master_password           = random_password.database.result
  db_subnet_group_name      = aws_db_subnet_group.main.name
  vpc_security_group_ids    = [aws_security_group.database.id]
  storage_encrypted         = true
  backup_retention_period   = 7
  deletion_protection       = true
  final_snapshot_identifier = "${local.name}-final"

  # Serverless v2: acompanha a carga. Com tráfego alto e constante, instância provisionada sai mais barata.
  serverlessv2_scaling_configuration {
    min_capacity = 0.5
    max_capacity = 4
  }
}

resource "aws_rds_cluster_instance" "main" {
  count              = 2 # uma escreve; a outra assume se a zona cair
  cluster_identifier = aws_rds_cluster.main.id
  engine             = aws_rds_cluster.main.engine
  instance_class     = "db.serverless"
}

resource "aws_secretsmanager_secret" "core" { name = "${local.name}/core" }

resource "aws_secretsmanager_secret_version" "core" {
  secret_id = aws_secretsmanager_secret.core.id
  secret_string = jsonencode({
    PGPASSWORD = random_password.database.result
    JWT_SECRET = random_password.jwt.result
  })
}

# --- DynamoDB: pagamentos, sempre lidos e escritos por chave ---

resource "aws_dynamodb_table" "payments" {
  name         = "${local.name}-payments"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "paymentId"
  attribute {
    name = "paymentId"
    type = "S"
  }
  point_in_time_recovery { enabled = true }
  deletion_protection_enabled = true
}

# --- Filas, cada uma com a sua DLQ ---

locals {
  queues = toset(["payment-requests", "payment-results"])
}

resource "aws_sqs_queue" "dlq" {
  for_each                  = local.queues
  name                      = "${local.name}-${each.key}-dlq"
  message_retention_seconds = 1209600 # 14 dias, o máximo: tempo para alguém investigar
}

resource "aws_sqs_queue" "main" {
  for_each = local.queues
  name     = "${local.name}-${each.key}"
  # A AWS recomenda 6x o timeout da Lambda. Menor que isso, a mensagem reaparece enquanto ainda é processada.
  visibility_timeout_seconds = 180
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dlq[each.key].arn
    maxReceiveCount     = 5
  })
}
