from typing import List, Optional
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel
from app.core.engine import (
    build_cluster_spec,
    build_deployment_spec,
    estimate_monthly_cost,
    evaluate_alerts,
    generate_helm_values,
    generate_pod_logs,
    generate_terraform_hcl,
    get_cluster_metrics,
)

router = APIRouter(prefix = "/api/public", tags = ["public-byok"])

class PublicClusterCreate(BaseModel):
    name : str
    provider : str
    region : str

class PublicDeploymentCreate(BaseModel):
    cluster_name : str
    app_name : str
    repo_url : str
    replicas : int = 2

class PublicClusterState(BaseModel):
    name : str
    provider : str
    region : str
    nodes : int = 2
    status : str = "ACTIVE"

class PublicTelemetryPayload(BaseModel):
    clusters : List[PublicClusterState] = []

def require_byok(x_user_api_key : Optional[str]):
    if not x_user_api_key or len(x_user_api_key.strip()) < 8:
        raise HTTPException(status_code = 401, detail = "Valid API key required ( minimum 8 characters )")

@router.post("/clusters")
def public_provision_cluster(payload : PublicClusterCreate, x_user_api_key : Optional[str] = Header(default = None)):
    require_byok(x_user_api_key)
    try:
        spec = build_cluster_spec(payload.name, payload.provider, payload.region)
    except ValueError as e:
        raise HTTPException(status_code = 400, detail = str(e))
    spec["status"] = "ACTIVE"
    spec["monthly_cost"] = estimate_monthly_cost(spec["provider"], spec["nodes"])
    spec["hcl"] = generate_terraform_hcl(spec["name"], spec["provider"], spec["region"], spec["nodes"])
    return spec

@router.post("/clusters/inspect")
def public_inspect_cluster(payload : PublicClusterState, x_user_api_key : Optional[str] = Header(default = None)):
    require_byok(x_user_api_key)
    if payload.nodes < 1 or payload.nodes > 10:
        raise HTTPException(status_code = 400, detail = "Nodes must be between 1 to 10")
    return {
        "monthly_cost" : estimate_monthly_cost(payload.provider, payload.nodes),
        "hcl" : generate_terraform_hcl(payload.name, payload.provider, payload.region, payload.nodes)
    }

@router.post("/deployments")
def public_deploy_workload(payload : PublicDeploymentCreate, x_user_api_key : Optional[str] = Header(default = None)):
    require_byok(x_user_api_key)
    try:
        spec = build_deployment_spec(payload.cluster_name, payload.app_name, payload.repo_url, payload.replicas)
    except ValueError as e:
        raise HTTPException(status_code = 400, detail = str(e))
    spec["sync_status"] = "SYNCED"
    spec["revision"] = 1
    spec["helm"] = generate_helm_values(spec["app_name"], spec["repo_url"], spec["replicas"], 1)
    spec["logs"] = generate_pod_logs(spec["app_name"], spec["replicas"], 1)
    return spec

@router.post("/deployments/artifacts")
def public_deployment_artifacts(app_name : str, repo_url : str, replicas : int, revision : int, x_user_api_key : Optional[str] = Header(default = None)):
    require_byok(x_user_api_key)
    return {
        "helm" : generate_helm_values(app_name, repo_url, replicas, revision),
        "logs" : generate_pod_logs(app_name, replicas, revision)
    }

@router.post("/telemetry")
def public_telemetry(payload : PublicTelemetryPayload):
    active = [c for c in payload.clusters if c.status == "ACTIVE"]
    metrics = [get_cluster_metrics(c.name, c.nodes) for c in active]
    class ClusterRef:
        def __init__(self, name, nodes):
            self.name = name
            self.nodes = nodes
    refs = [ClusterRef(c.name, c.nodes) for c in active]
    return {"metrics" : metrics, "alerts" : evaluate_alerts(metrics, refs)}