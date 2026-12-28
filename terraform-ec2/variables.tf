variable "aws_region" {
  description = "AWS region to deploy into"
  type        = string
  default     = "ap-south-1"
}

variable "instance_type" {
  description = "EC2 instance type for the demo host"
  type        = string
  default     = "t3.micro"
}

variable "key_pair_name" {
  description = "Name of an existing EC2 key pair for SSH access"
  type        = string
}

variable "trusted_admin_cidr" {
  description = "IP/CIDR allowed to SSH to the instance (e.g. 203.0.113.4/32)"
  type        = string

  validation {
    condition     = can(cidrhost(var.trusted_admin_cidr, 0)) && var.trusted_admin_cidr != "0.0.0.0/0"
    error_message = "trusted_admin_cidr must be a valid IPv4 CIDR block other than 0.0.0.0/0."
  }
}
