# Terraform config for the EC2 deployment target: a single EC2 instance
# running the PageTurn/VulnShop container via Docker Compose.
#
# NOTE: Intentionally minimal for demonstration purposes — no auto-scaling,
# no private container registry, and no WAF in front of it.
#
# [VULN-T1] Security group intentionally left wide open (0.0.0.0/0 on
# port 22) so Checkov's IaC scan has a real, common misconfiguration to
# catch. See docs/FIXES.md or the `hardened` branch for the locked-down version.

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
  description = "Security group for VulnShop demo EC2 instance"

  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"] # [VULN-T1] flagged by Checkov: open to the world
  }

  ingress {
    description = "App port"
    from_port   = 3000
    to_port     = 3000
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name    = "vulnshop-sg"
    Project = "devsecops-tutorial"
  }
}

resource "aws_instance" "vulnshop_host" {
  ami                     = data.aws_ami.amazon_linux.id
  instance_type           = var.instance_type
  vpc_security_group_ids  = [aws_security_group.vulnshop_sg.id]
  key_name                = var.key_pair_name

  metadata_options {
    http_tokens   = "required" # enforce IMDSv2
    http_endpoint = "enabled"
  }

  root_block_device {
    encrypted = true
  }

  user_data = file("${path.module}/user_data.sh")

  tags = {
    Name    = "vulnshop-demo-host"
    Project = "devsecops-tutorial"
  }
}

output "instance_public_ip" {
  value = aws_instance.vulnshop_host.public_ip
}
