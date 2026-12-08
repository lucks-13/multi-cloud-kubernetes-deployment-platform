variable "cluster_name" { type = string }
variable "region"       { type = string }
variable "node_count"   { type = number, default = 2 }

resource "aws_eks_cluster" "this" {
  name     = var.cluster_name
  role_arn = "arn:aws:iam::000000000000:role/eks-control-plane"
  vpc_config { subnet_ids = ["subnet-01", "subnet-02"] }
}