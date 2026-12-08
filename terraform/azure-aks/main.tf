variable "cluster_name" { type = string }
variable "region"       { type = string }
variable "node_count"   { type = number, default = 2 }

resource "azurerm_kubernetes_cluster" "this" {
  name                = var.cluster_name
  location            = var.region
  resource_group_name = "${var.cluster_name}-rg"
  dns_prefix          = var.cluster_name
  default_node_pool {
    name       = "system"
    node_count = var.node_count
    vm_size    = "Standard_D2_v2"
  }
}