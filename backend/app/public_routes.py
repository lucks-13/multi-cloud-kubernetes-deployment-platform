from typing import List, Optional
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel
from app.core.engine import build_cluster_spec, build_deployment_spec, estimate_monthly_cost, evaluate_alerts, generate_helm_values, generate_pod_logs, generate_terraform_hcl, get_cluster_metrics

router = APIRouter(prefix = "/api/public", tags = ["public-byok"])

class PublicClusterCreate(BaseModel):
    name : str
    pro