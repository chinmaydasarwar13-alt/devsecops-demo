# Terraform config for the hardened EC2 deployment target: a single EC2
# instance running the PageTurn container via Docker Compose.
#
# [FIX-T1] Security group hardened: SSH is restricted to a trusted admin
# CIDR (var.trusted_admin_cidr, declared in variables.tf) instead of 0.0.0.0/0.
# For production, prefer AWS Systems Manager Session Manager and drop SSH.

terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

data "aws_ami" "amazon_linux" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-*-x86_64"]
  }
}

resource "aws_security_group" "vulnshop_sg" {
  name        = "vulnshop-sg"
  description = "Security group for PageTurn EC2 host"

  ingress {
    description = "SSH from trusted admin IP only"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.trusted_admin_cidr] # [FIX-T1] scoped, not 0.0.0.0/0
  }

  ingress {
    description = "App HTTP (public for demo access and DAST scanning)"
    from_port   = 3000
    to_port     = 3000
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "Allow outbound HTTPS for package updates and image pulls"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "Allow outbound HTTP for OS package mirrors"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name    = "vulnshop-sg"
    Project = "devsecops-demo"
  }
}

resource "aws_instance" "vulnshop_host" {
  ami                    = data.aws_ami.amazon_linux.id
  instance_type          = var.instance_type
  vpc_security_group_ids = [aws_security_group.vulnshop_sg.id]
  key_name               = var.key_pair_name
  ebs_optimized          = true
  monitoring             = true

  metadata_options {
    http_tokens                 = "required" # enforce IMDSv2
    http_endpoint               = "enabled"
    http_put_response_hop_limit = 1
  }

  root_block_device {
    encrypted = true
  }

  user_data = file("${path.module}/user_data.sh")

  tags = {
    Name    = "vulnshop-demo-host"
    Project = "devsecops-demo"
  }
}

output "instance_public_ip" {
  value = aws_instance.vulnshop_host.public_ip
}
