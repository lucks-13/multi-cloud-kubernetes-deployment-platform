import os

os.environ["DATABASE_URL"] = "sqlite:///./test.db"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app import models
from app.auth import hash_password
from app.database import base, engine as app_engine, get_db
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
    db = testing_session()
    db.add(models.User(username = "admin", hashed_password = hash_password("admin1234"), role = "super_admin", parent_id = None))
    db.commit()
    db.close()
    yield

@pytest.fixture(scope="session", autouse=True)
def cleanup_test_db():
    yield
    test_engine.dispose()
    database.engine.dispose()
    if os.path.exists("./test.db"):
        try:
            os.remove("./test.db")
        except PermissionError:
            pass

def login_header(username : str, password : str):
    res = client.post("/api/auth/login", json = {"username" : username, "password" : password})
    return {"Authorization" : f"Bearer {res.json()['token']}"}

def test_health():
    res = client.get("/")
    assert res.status_code == 200
    assert res.json() == {"status" : "ok"}

def test_3_role_hierarchy():
    super_h = login_header("admin", "admin1234")
    assert client.post("/api/super-admin/admins", json = {"username" : "org_alpha", "password" : "pass1234"}, headers = super_h).status_code == 200
    assert client.post("/api/super-admin/admins", json = {"username" : "org_beta", "password" : "pass1234"}, headers = super_h).status_code == 200
    alpha_h = login_header("org_alpha", "pass1234")
    beta_h = login_header("org_beta", "pass1234")
    assert client.post("/api/admin/children", json = {"username" : "dev_child", "password" : "pass1234"}, headers = alpha_h).status_code == 200
    child_h = login_header("dev_child", "pass1234")
    c_res = client.post("/api/clusters", json = {"name" : "eks-alpha", "provider" : "aws", "region" : "us-east-1"}, headers = child_h)
    assert c_res.status_code == 200
    assert len(client.get("/api/clusters", headers = alpha_h).json()) == 1
    assert len(client.get("/api/clusters", headers = beta_h).json()) == 0
    assert client.post("/api/admin/children", json = {"username" : "illegal", "password" : "pass1234"}, headers = child_h).status_code == 403

def test_cluster_scale_cost_and_terraform():
    h1 = login_header("admin", "admin1234")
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
    h1 = login_header("admin", "admin1234")
    c = client.post("/api/clusters", json = {"name" : "gke-core", "provider" : "gcp", "region" : "us-central1"}, headers = h1).json()
    dep = client.post("/api/deployments", json = {"cluster_id" : c["id"], "app_name" : "billing-api", "repo_url" : "https://github.com/org/repo", "replicas" : 3}, headers = h1).json()
    assert dep["revision"] == 1
    assert client.post(f"/api/deployments/{dep['id']}/rollback", headers = h1).status_code == 400
    assert client.post(f"/api/deployments/{dep['id']}/sync", headers = h1).json()["revision"] == 2
    assert client.post(f"/api/deployments/{dep['id']}/rollback", headers = h1).json()["revision"] == 1
    assert "replicaCount : 3" in client.get(f"/api/deployments/{dep['id']}/helm", headers = h1).json()["values"]
    assert len(client.get(f"/api/deployments/{dep['id']}/logs", headers = h1).json()["logs"]) == 4

def test_public_byok():
    assert client.post("/api/public/clusters", json = {"name" : "byok-eks", "provider" : "aws", "region" : "us-east-1"}).status_code == 401
    ok = client.post("/api/public/clusters", json = {"name" : "byok-eks", "provider" : "aws", "region" : "us-east-1"}, headers = {"X-User-API-Key" : "my-personal-key-123"})
    assert ok.status_code == 200
    assert "aws_eks_cluster" in ok.json()["hcl"]
    assert len(client.get("/api/clusters", headers = login_header("admin", "admin1234")).json()) == 0

