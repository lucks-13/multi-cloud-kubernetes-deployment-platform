variable "cluster_name" { type = string }
variable "region"       { type = string }
variable "node_count"   { type = number, default = 2 }

resource "google_container_cluster" "this" {
  name               = var.cluster_name
  location           = var.region
  initial_node_count = var.node_count
}