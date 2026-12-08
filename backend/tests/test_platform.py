import os
import time
os.environ["DATABASE_URL"] = "sqlite:///./test.db"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.database import base, get_db
from app.main import app

test_engine = create_engine("sqlite:///./test.db", connect_args = {"check_same_thread" : False})
testing_session = sessionmaker(autocommit = False, autoflush = False, bind = test_engine)

def override_get_db():
    db = testing_session()
    try:
        yield db
    finally:
        db.close()

app.dependency_overrides[get_db] = override_get_db
client = TestClient(app)

@pytest.fixture(autouse = True)
def reset_db():
    base.metadata.drop_all(bind = test_engine)
    base.metadata.create_all(bind = test_engine)
    yield

def auth_header(username : str, password : str = "pass1234"):
    res = client.post("/api/auth/register", json = {"username" : username, "password" : password})
    return {"Authorization" : f"Bearer {res.json()['token']}"}

def test_health():
    res = client.get("/")
    assert res.status_code == 200
    assert res.json() == {"status" : "ok"}

def test_auth_and_tenant_isolation():
    h1 = auth_header("alice")
    h2 = auth_header("bob")
    c_res = client.post("/api/clusters", json = {"name" : "eks-alice", "provider" : "aws", "region" : "us-east-1"}, headers = h1)
    assert c_res.status_code == 200
    cid = c_res.json()["id"]
    assert len(client.get("/api/clusters", headers = h1).json()) == 1
    assert len(client.get("/api/clusters", headers = h2).json()) == 0
    del_res = client.delete(f"/api/clusters/{cid}", headers = h2)
    assert del_res.status_code == 404

def test_cluster_scale_cost_and_terraform():
    h1 = auth_header("charlie")
    c = client.post("/api/clusters", json = {"name" : "aks-prod", "provider" : "azure", "region" : "east-us"}, headers = h1).json()
    assert c["nodes"] == 2
    scaled = client.patch(f"/api/clusters/{c['id']}/scale", json = {"nodes" : 5}, headers = h1).json()
    assert scaled["nodes"] == 5
    listed = client.get("/api/clusters", headers = h1).json()
    assert listed[0]["monthly_cost"] == 146.0
    hcl = client.get(f"/api/clusters/{c['id']}/terraform", headers = h1).json()["hcl"]
    assert "azurerm_kubernetes_cluster" in hcl
    assert "node_count = 5" in hcl

def test_gitops_deploy_resync_rollback_helm_and_logs():
    h1 = auth_header("dana")
    c = client.post("/api/clusters", json = {"name" : "gke-core", "provider" : "gcp", "region" : "us-central1"}, headers = h1).json()
    dep = client.post("/api/deployments", json = {"cluster_id" : c["id"], "app_name" : "billing-api", "repo_url" : "https://github.com/org/repo", "replicas" : 3}, headers = h1).json()
    assert dep["revision"] == 1
    rb_fail = client.post(f"/api/deployments/{dep['id']}/rollback", headers = h1)
    assert rb_fail.status_code == 400
    resynced  = client.post(f"/api/deployments/{dep['id']}/sync", headers = h1).json()
    assert resynced["revision"] == 2
    rolled = client.post(f"/api/deployments/{dep['id']}/rollback", headers = h1).json()
    assert rolled["revision"] == 1
    helm = client.get(f"/api/deployments/{dep['id']}/helm", headers = h1).json()["values"]
    assert "replicaCount : 3" in helm
    pods_logs = client.get(f"/api/deployments/{dep['id']}/logs", headers = h1).json()["logs"] 
    assert len(pods_logs) == 4

def test_alerts_and_warning():
    h1 = auth_header("evan")
    c = client.post("/api/clusters", json = {"name" : "eks-ha", "provider" : "aws", "region" : "us-west-2"}, headers = h1).json()
    time.sleep(4.2)
    client.patch(f"/api/clusters/{c['id']}/scale", json = {"nodes" : 1}, headers = h1)
    res = client.get("/api/alerts", headers = h1)
    assert res.status_code == 200
    assert any("High Availability" in a["message"] for a in res.json())