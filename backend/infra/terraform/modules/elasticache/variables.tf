variable "project" {
  type    = string
  default = "hatch"
}

variable "environment" {
  type = string
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "redis_security_group_id" {
  type = string
}

variable "cache_node_type" {
  type    = string
  default = "cache.t4g.micro"
}

variable "cache_num_nodes" {
  type    = number
  default = 1
}

variable "queue_node_type" {
  type    = string
  default = "cache.t4g.micro"
}

variable "queue_num_nodes" {
  type    = number
  default = 1
}
