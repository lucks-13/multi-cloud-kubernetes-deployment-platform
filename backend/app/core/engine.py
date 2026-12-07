import os
import random
import shutil
import subprocess
from datetime import datetime, timezone

providers = {"aws", "azure", "gcp"}
execution_mode = os.getenv("EXECUTION_MODE", "simulation").strip().lower()

def provision_runtime_cluster(name : str, nodes : int) -> str:
    if execution_mode != "local" or not shutil.which("k3d"):
        return "SIMULATED_RUNTIME"
    try:
        subprocess.run(["k3d", "cluster", "create", name, "--agents", str(max(0, nodes - 1)), "--wait"], check = True, capture_output = True, text = True, timeout = 60)
        return "K3D_LOCal_RUNTIME"
    except Exception:
        return "SIMULATED_FALLBACK"

def destroy_runtime_cluster(name : str) -> str:
    if execution_mode != "local" or not shutil.which("k3d"):
        return "SIMULATED_DESTROY"
    try:
        subprocess.run(["k3d", "cluster", "delete", name], check = True, capture_output = True, text = True, timeout = 30)
        return "K#D_DESTROYED"
    except Exception:
        return "SIMULATED_DESTROY"

def evaluate_alerts(metrics_list : list, clusters : list) -> list:
    alerts = []
    now = datetime.now(timezone.utc).isoformat()
    cluster_map = {c.name : c for c in clusters}
    for m in metrics_list:
        cname = m["cluster_name"]
        if m["cluster_name"] > 60.0:
            alerts.append({"severity" : "WARNING", "cluster" : cname, "message" : f"High CPU utilization ({m['cpu_percent']}%)", "timestamp" : now })
        if m["memory_percent"] > 70.0:
            alerts.append({"severity" : "CRITICAL", "cluster" : cname, "message" : f"Memory pressure threshold exceeded ({m['memory_percent']}%)", "timestamp" : now})
        c_obj = cluster_map.get(cname)
        if c_obj and c_obj.nodes < 2:
            alerts.append({"severity" : "WARNING", "cluster" : cname, "message" :"Single node cluster lacks High Availability (HA)", "timestamp" : now})
    return alerts

def build_cluster_spec(n : str, p : str, r : str) -> dict:
    c_p = p.strip().lower()
    if c_p not in providers:
        raise ValueError(f"Unsupported provider : {p}")
    c_n = n.strip()
    c_r = r.strip()
    if not c_n or not c_r:
        raise ValueError("Name and region are required")
    return {
        "name" : c_n,
        "provider" : c_p,
        "region" : c_r,
        "status" : "PROVISIONING",
        "nodes" : 2,
        "created_at" : datetime.now(timezone.utc).isoformat(),
    }

def build_deployment_spec(c_n : str, a_n : str, repo : str, rep : int = 2) -> dict:
    c_c = c_n.strip()
    c_a = a_n.strip()
    c_r = repo.strip()
    if not c_c or not c_a or not c_r:
        raise ValueError("cluster, app name and repo url are required")
    if rep < 1 or rep > 20:
        raise ValueError("replicas must be between 1 to 20")
    return {
        "cluster_name" : c_c,
        "app_name" : c_a,
        "repo_url" : c_r,
        "replicas" : rep,
        "sync_status" : "SYNCING",
        "created_at" : datetime.now(timezone.utc).isoformat()
    }

def get_cluster_metrics(n : str, nodes : int) -> dict:
    return {
        "cluster_name" : n.strip(),
        "cpu_percent" : round(random.uniform(18.0, 68.0), 1),
        "memory_percent" : round(random.uniform(30.0, 75.0), 1),
        "running_pods" : nodes * random.randint(4, 7),
        "status" : "HEALTHY"
    }

def generate_terraform_hcl(n : str, p : str, r : str, nodes : int) -> str:
    res_map = {
        "aws" : ("aws_eks_cluster", "desired_size"),
        "azure" : ("azurerm_kubernetes_cluster", "node_count"),
        "gcp" : ("google_container_cluster", "initial_node_count")
    }
    res_type, count_key = res_map[p]
    return f'resource "{res_type}" "{n}" {{\n name = "{n}"\n location = "{r}"\n {count_key} = {nodes}\n}}'

def estimate_monthly_cost(p : str, nodes : int) -> float:
    rates = {
        "aws" : (73.0, 30.37),
        "azure" : (0.0, 29.20),
        "gcp" : (73.0, 24.45)
    }
    control_plane, per_node = rates.get(p, (73.0, 30.0))
    return round(control_plane + (per_node * nodes), 2)

def generate_helm_values(app_name : str, repo_url : str, replicas : int, revision : int) -> str:
    return (
        f"appName : {app_name}\n"
        f"revision : {revision}\n"
        f"replicaCount : {replicas}\n"
        f"repository : {repo_url}\n"
        f"service : \n"
        f"type : ClusterIP\n"
        f"port : 8080\n"
        f"resources : \n"
        f"limits : \n"
        f"cpu : 250m\n"
        f"memory : 256Mi"
    )

def generate_pod_logs(app_name : str, replicas : int, revision : int) -> list:
    now = datetime.now(timezone.utc).isoformat()
    logs = [f"{now} [INFO] [{app_name}-pod-0] Starting service revision = {revision} replicas = {replicas}"]
    for i in range(replicas):
        logs.append(f"{now} [INFO] [{app_name}-pod-{i}] Health check /health -> 200 ok ( latency = {random.randint(3, 18)}ms ) ")
    return logs

if __name__ == "__main__":
    print(build_cluster_spec("eks-prod-01", "AWS", "us-east-1"))
    print(build_deployment_spec("eks-prod-01", "payment-api", "https://github.com/org/payment-gitops"))
    print(get_cluster_metrics("eks-prod-01", 2))