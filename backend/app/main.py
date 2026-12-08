import asyncio
import os
from datetime import datetime, timezone
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app import models
from app.auth import create_token, get_current_member, hash_password, require_admin_or_above, require_super_admin, resolve_org_id, verify_password
from app.celery_app import provision_cluster_task, sync_deployment_task
from app.core.engine import build_cluster_spec, build_deployment_spec, destroy_runtime_cluster, estimate_monthly_cost, evaluate_alerts, generate_helm_values, generate_pod_logs, generate_terraform_hcl, get_cluster_metrics, provision_runtime_cluster
from app.database import base, engine, get_db, session_local
from app.public_routes import router as public_router

base.metadata.create_all(bind = engine)
app = FastAPI(title = "Multi Cloud Kubernetes Deployment Platform API")
app.add_middleware(CORSMiddleware, allow_origins = ["*"], allow_methods = ["*"], allow_headers = ["*"])
app.include_router(public_router)

SUPER_ADMIN_USERNAME = os.getenv("SUPER_ADMIN_USERNAME", "admin").strip().lower()
SUPER_ADMIN_PASSWORD = os.getenv("SUPER_ADMIN_PASSWORD", "admin1234")

def ensure_super_admin():
    db = session_local()
    try:
        owner = db.query(models.User).filter(models.User.role == "super_admin").first()
        if not owner:
            db.add(models.User(username = SUPER_ADMIN_USERNAME, hashed_password = hash_password(SUPER_ADMIN_PASSWORD), role = "super_admin", parent_id = None))
            db.commit()
    finally:
        db.close()

ensure_super_admin()

class AuthPayload(BaseModel):
    username : str
    password : str

class ClusterCreate(BaseModel):
    name : str
    provider : str
    region : str

class ClusterScale(BaseModel):
    nodes : int

class DeploymentCreate(BaseModel):
    cluster_id : int
    app_name : str
    repo_url : str
    replicas : int = 2

def log_event(db : Session, org_id : int, actor : str, action : str, target : str):
    entry = models.AuditLog(org_id = org_id, actor = actor, action = action, target = target, timestamp = datetime.now(timezone.utc).isoformat())
    db.add(entry)
    db.flush()
    stale_ids = [
        row.id for row in db.query(models.AuditLog.id)
        .filter(models.AuditLog.org_id == org_id)
        .order_by(models.AuditLog.id.desc())
        .offset(25)
        .all()
    ]
    if stale_ids:
        db.query(models.AuditLog).filter(models.AuditLog.id.in_(stale_ids)).delete(synchronize_session = False)

async def activate_cluster(cluster_id : int):
    await asyncio.sleep(3)
    db = session_local()
    try:
        c = db.query(models.Cluster).filter(models.Cluster.id == cluster_id).first()
        if c:
            runtime = await asyncio.to_thread(provision_runtime_cluster, c.name, c.nodes)
            c.status = "ACTIVE"
            log_event(db, c.org_id, "system", "CLUSTER_ACTIVE", f"{c.name} [{runtime}]")
            db.commit()
    finally:
        db.close()

async def sync_deployment(dep_id : int):
    await asyncio.sleep(2)
    db = session_local()
    try:
        d = db.query(models.Deployment).filter(models.Deployment.id == dep_id).first()
        if d:
            c = db.query(models.Cluster).filter(models.Cluster.id == d.cluster_id).first()
            d.sync_status = "SYNCED"
            if c:
                log_event(db, c.org_id, "system", "GITOPS_SYNCED", f"{d.app_name} (rev {d.revision})")
            db.commit()
    finally:
        db.close()

def enqueue_cluster_provision(bg : BackgroundTasks, cluster_id : int):
    try:
        provision_cluster_task.delay(cluster_id)
    except Exception:
        bg.add_task(activate_cluster, cluster_id)

def enqueue_deployment_sync(bg : BackgroundTasks, dep_id : int):
    try:
        sync_deployment_task.delay(dep_id)
    except Exception:
        bg.add_task(sync_deployment, dep_id)

@app.get("/")
def health():
    return {"status" : "ok"}

@app.post("/api/auth/login")
def login(payload : AuthPayload, db : Session = Depends(get_db)):
    c_u = payload.username.strip().lower()
    u = db.query(models.User).filter(models.User.username == c_u).first()
    if not u or not verify_password(payload.password, u.hashed_password):
        raise HTTPException(status_code = 401, detail = "Invalid credentials")
    return { "token" : create_token(u.id, u.username, u.role), "username" : u.username, "role" : u.role, "org_id" : resolve_org_id(u) }

@app.get("/api/super-admin/admins")
def list_admins(db : Session = Depends(get_db), owner : models.User = Depends(require_super_admin)):
    admins = db.query(models.User).filter(models.User.role == "admin").all()
    result = []
    for a in admins:
        child_count = db.query(models.User).filter(models.User.parent_id == a.id, models.User.role == "user").count()
        cluster_count = db.query(models.Cluster).filter(models.Cluster.org_id == a.id).count()
        result.append({"id" : a.id, "username" : a.username, "role" : a.role, "child_count" : child_count, "cluster_count" : cluster_count})
    return result

@app.post("/api/super-admin/admins")
def create_admin(payload : AuthPayload, db : Session = Depends(get_db), owner : models.User = Depends(require_super_admin)):
    c_u = payload.username.strip().lower()
    if len(c_u) < 3 or len(payload.password) < 4:
        raise HTTPException(status_code = 400, detail = "Username (min 3) and password (min 4) required")
    if db.query(models.User).filter(models.User.username == c_u).first():
        raise HTTPException(status_code = 400, detail = "Username already exists")
    admin = models.User(username = c_u, hashed_password = hash_password(payload.password), role = "admin", parent_id = owner.id)
    db.add(admin)
    log_event(db, owner.id, owner.username, "ADMIN_CREATED", c_u)
    db.commit()
    db.refresh(admin)
    return {"id" : admin.id, "username" : admin.username, "role" : admin.role}

@app.delete("/api/super-admin/admins/{admin_id}")
def delete_admin(admin_id : int, db : Session = Depends(get_db), owner : models.User = Depends(require_super_admin)):
    admin = db.query(models.User).filter(models.User.id == admin_id, models.User.role == "admin").first()
    if not admin:
        raise HTTPException(status_code = 404, detail = "Admin account not found")
    org_clusters = db.query(models.Cluster).filter(models.Cluster.org_id == admin.id).all()
    for c in org_clusters:
        db.query(models.Deployment).filter(models.Deployment.cluster_id == c.id).delete()
    db.query(models.Cluster).filter(models.Cluster.org_id == admin.id).delete()
    db.query(models.AuditLog).filter(models.AuditLog.org_id == admin.id).delete()
    db.query(models.User).filter(models.User.parent_id == admin.id).delete()
    db.delete(admin)
    log_event(db, owner.id, owner.username, "ADMIN_DELETED", admin.username)
    db.commit()
    return {"deleted" : admin_id}

@app.get("/api/admin/children")
def list_children(db : Session = Depends(get_db), admin : models.User = Depends(require_admin_or_above)):
    children = db.query(models.User).filter(models.User.parent_id == admin.id, models.User.role == "user").all()
    return [{"id" : u.id, "username" : u.username, "role" : u.role} for u in children]

@app.post("/api/admin/children")
def create_child(payload : AuthPayload, db : Session = Depends(get_db), admin : models.User = Depends(require_admin_or_above)):
    c_u = payload.username.strip().lower()
    if len(c_u) < 3 or len(payload.password) < 4:
        raise HTTPException(status_code = 400, detail = "Username (min 3) and password (min 4) required")
    if db.query(models.User).filter(models.User.username == c_u).first():
        raise HTTPException(status_code = 400, detail = "Username already exists")
    child = models.User(username = c_u, hashed_password = hash_password(payload.password), role = "user", parent_id = admin.id)
    db.add(child)
    log_event(db, admin.id, admin.username, "CHILD_CREATED", c_u)
    db.commit()
    db.refresh(child)
    return {"id" : child.id, "username" : child.username, "role" : child.role}

@app.delete("/api/admin/children/{child_id}")
def delete_child(child_id : int, db : Session = Depends(get_db), admin : models.User = Depends(require_admin_or_above)):
    child = db.query(models.User).filter(models.User.id == child_id, models.User.parent_id == admin.id, models.User.role == "user").first()
    if not child:
        raise HTTPException(status_code = 404, detail = "Child account not found")
    log_event(db, admin.id, admin.username, "CHILD_DELE")

@app.post("/api/auth/register")
def register(payload : AuthPayload, db : Session = Depends(get_db)):
    c_u = payload.username.strip().lower()
    if len(c_u) < 3 or len(payload.password) < 4:
        raise HTTPException(status_code = 400, detail = "Username (minimum 3) and password (minimum 4) required")
    if db.query(models.User).filter(models.User.username == c_u).first():
        raise HTTPException(status_code = 400, detail = "Username already taken")
    u = models.User(username = c_u, hashed_password = hash_password(payload.password))
    db.add(u)
    db.commit()
    db.refresh(u)
    return {"token" : create_token(u.id, u.username), "username" : u.username}

@app.post("/api/auth/demo")
def demo_login(db : Session = Depends(get_db)):
    u = db.query(models.User).filter(models.User.username == "demo").first()
    if not u:
        u = models.User(username = "demo", hashed_password = hash_password("demo1234"))
        db.add(u)
        db.commit()
        db.refresh(u)
    return {"token" : create_token(u.id, u.username), "username" : u.username}

@app.post("/api/clusters")
def create_cluster(payload : ClusterCreate, bg : BackgroundTasks, db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    try:
        spec = build_cluster_spec(payload.name, payload.provider, payload.region)
    except ValueError as e:
        raise HTTPException(status_code = 400, detail = str(e))
    if db.query(models.Cluster).filter(models.Cluster.name == spec["name"]).first():
        raise HTTPException(status_code = 400, detail = "Cluster name already exists")
    c = models.Cluster(owner_id = user.id, **spec)
    db.add(c)
    log_event(db, user.id, "TERRAFORM_APPLY", f"{c.name} ({c.provider})")
    db.commit()
    db.refresh(c)
    enqueue_cluster_provision(bg, c.id)
    return c

@app.get("/api/clusters")
def list_clusters(db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    clusters = db.query(models.Cluster).filter(models.Cluster.owner_id == user.id).all()
    return [
        {
            "id" : c.id,
            "name" : c.name,
            "provider" : c.provider,
            "region" : c.region,
            "status" : c.status,
            "nodes" : c.nodes,
            "created_at" : c.created_at,
            "monthly_cost" : estimate_monthly_cost(c.provider, c.nodes)
        }
        for c in clusters
    ]

@app.patch("/api/clusters/{cluster_id}/scale")
def scale_cluster(cluster_id : int, payload : ClusterScale, db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    if payload.nodes < 1 or payload.nodes > 10:
        raise HTTPException(status_code = 400, detail = "Nodes must be between 1 to 10")
    c = db.query(models.Cluster).filter(models.Cluster.id == cluster_id, models.Cluster.owner_id == user.id).first()
    if not c:
        raise HTTPException(status_code = 404, detail = "Cluster not found")
    c.nodes = payload.nodes
    log_event(db, user.id, "CLUSTER_SCALED", f"{c.name} -> {c.nodes} nodes")
    db.commit()
    db.refresh(c)
    return c

@app.get("/api/clusters/{cluster_id}/terraform")
def cluster_terraform(cluster_id : int, db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    c = db.query(models.Cluster).filter(models.Cluster.id == cluster_id, models.Cluster.owner_id == user.id).first()
    if not c:
        raise HTTPException(status_code = 404, detail = "Cluster not found")
    return {"hcl" : generate_terraform_hcl(c.name, c.provider, c.region, c.nodes)}

@app.delete("/api/clusters/{cluster_id}")
async def delete_cluster(cluster_id : int, db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    c = db.query(models.Cluster).filter(models.Cluster.id == cluster_id, models.Cluster.owner_id == user.id).first()
    if not c:
        raise HTTPException(status_code = 404, detail = "Cluster not found")
    runtime = await asyncio.to_thread(destroy_runtime_cluster, c.name)
    log_event(db, user.id, "TERRAFORM_DESTROY", c.name)
    db.query(models.Deployment).filter(models.Deployment.cluster_id == cluster_id).delete()
    db.delete(c)
    db.commit()
    return {"deleted" : cluster_id}

@app.post("/api/deployments")
def create_deployment(payload : DeploymentCreate, bg : BackgroundTasks, db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    c = db.query(models.Cluster).filter(models.Cluster.id == payload.cluster_id, models.Cluster.owner_id == user.id).first()
    if not c:
        raise HTTPException(status_code = 404, detail = "Target cluster not found")
    try:
        spec = build_deployment_spec(c.name, payload.app_name, payload.repo_url, payload.replicas)
    except ValueError as e:
        raise HTTPException(status_code = 400, detail = str(e))
    d = models.Deployment(cluster_id = c.id, app_name = spec["app_name"], repo_url = spec["repo_url"], replicas = spec["replicas"], sync_status = spec["sync_status"], created_at = spec["created_at"])
    db.add(d)
    log_event(db, user.id, "ARGOCD_DEPLOY", f"{d.app_name} -> {c.name}")
    db.commit()
    db.refresh(d)
    enqueue_deployment_sync(bg, d.id)
    return d

@app.post("/api/deployments/{dep_id}/sync")
def resync_deployment(dep_id : int, bg : BackgroundTasks, db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    d = db.query(models.Deployment).join(models.Cluster).filter(models.Deployment.id == dep_id, models.Cluster.owner_id == user.id).first()
    if not d:
        raise HTTPException(status_code = 404, detail = "Deployment not found")
    d.sync_status = "SYNCING"
    d.revision += 1
    log_event(db, user.id, "ARGOCD_RESYNC", f"{d.app_name} (rev {d.revision})")
    db.commit()
    db.refresh(d)
    enqueue_deployment_sync(bg, d.id)
    return d

@app.post("/api/deployments/{dep_id}/rollback")
def rollback_deployment(dep_id : int, bg : BackgroundTasks, db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    d = db.query(models.Deployment).join(models.Cluster).filter(models.Deployment.id == dep_id, models.Cluster.owner_id == user.id).first()
    if not d:
        raise HTTPException(status_code = 404, detail = "Deployment not found")
    if d.revision <= 1:
        raise HTTPException(status_code = 400, detail = "Already at initial revision 1")
    d.revision -= 1
    d.sync_status = "SYNCING"
    log_event(db, user.id, "ARGOCD_ROLLBACK", f"{d.app_name} -> rev {d.revision}")
    db.commit()
    db.refresh(d)
    enqueue_deployment_sync(bg, d.id)
    return d

@app.get("/api/deployments/{dep_id}/helm")
def deployment_helm(dep_id : int, db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    d = db.query(models.Deployment).join(models.Cluster).filter(models.Deployment.id == dep_id, models.Cluster.owner_id == user.id).first()
    if not d:
        raise HTTPException(status_code = 404, detail = "Deployment not found")
    return {"values" : generate_helm_values(d.app_name, d.repo_url, d.replicas, d.revision)}

@app.get("/api/deployments/{dep_id}/logs")
def deployment_logs(dep_id : int, db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    d = db.query(models.Deployment).join(models.Cluster).filter(models.Deployment.id == dep_id, models.Cluster.owner_id == user.id).first()
    if not d:
        raise HTTPException(status_code = 404, detail = "Deployment not found")
    return {"logs" : generate_pod_logs(d.app_name, d.replicas, d.revision)}

@app.delete("/api/deployments/{dep_id}")
def delete_deployment(dep_id : int, db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    d = db.query(models.Deployment).join(models.Cluster).filter(models.Deployment.id == dep_id, models.Cluster.owner_id == user.id).first()
    if not d:
        raise HTTPException(status_code = 404, detail = "Deployment not found")
    log_event(db, user.id, "WORKLOAD_REMOVED", d.app_name)
    db.delete(d)
    db.commit()
    return {"deleted" : dep_id}

@app.get("/api/deployments")
def list_deployments(db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    return db.query(models.Deployment).join(models.Cluster).filter(models.Cluster.owner_id == user.id).all()

@app.get("/api/logs")
def get_logs(db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    return db.query(models.AuditLog).filter(models.AuditLog.owner_id == user.id).order_by(models.AuditLog.id.desc()).limit(15).all()

@app.get("/api/alerts")
def get_alerts(db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    clusters = db.query(models.Cluster).filter(models.Cluster.owner_id == user.id, models.Cluster.status == "ACTIVE").all()
    metrics = [get_cluster_metrics(c.name, c.nodes) for c in clusters]
    return evaluate_alerts(metrics, clusters)

@app.get("/api/metrics")
def cluster_metrics(db : Session = Depends(get_db), user : models.User = Depends(get_current_user)):
    clusters = db.query(models.Cluster).filter(models.Cluster.owner_id == user.id, models.Cluster.status == "ACTIVE").all()
    return [get_cluster_metrics(c.name, c.nodes) for c in clusters]

@app.get("/metrics", response_class = PlainTextResponse)
def prometheus_scrape(db : Session = Depends(get_db)):
    clusters = db.query(models.Cluster).all()
    deployments = db.query(models.Deployment).all()
    lines = [
        "# HELP k8s_platform_clusters_total Total provisioned Kubernetes clusters",
        "# TYPE k8s_platform_clusters_total gauge",
        f"k8s_platform_clusters_total {len(clusters)}",
        "# HELP k8s_platform_deployments_total Total ArgoCD GitOps deployments",
        "# TYPE k8s_platform_deployments_total gauge",
        f"k8s_platform_deployments_total {len(deployments)}",
    ]
    for c in clusters:
        lines.append(f'k8s_cluster_nodes{{cluster = "{c.name}", provider = "{c.provider}", status = "{c.status}"}} {c.nodes}')
    return "\n".join(lines) + "\n"