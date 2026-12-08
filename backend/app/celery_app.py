import os
import time
from datetime import datetime, timezone
from celery import Celery
from app import models
from app.core.engine import provision_runtime_cluster
from app.database import session_local

redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
celery_app = Celery("k8s_platform", broker = redis_url, backend = redis_url)
celery_app.conf.task_always_eager = os.getenv("CELERY_ALWAYS_EAGER", "false").lower() == "true"

@celery_app.task(name = "provision_cluster_task")
def provision_cluster_task(cluster_id : int):
    time.sleep(2)
    db = session_local()
    try:
        c = db.query(models.Cluster).filter(models.Cluster.id == cluster_id).first()
        if c:
            runtime = provision_runtime_cluster(c.name, c.nodes)
            c.status = "ACTIVE"
            db.add(models.AuditLog(org_id = c.org_id, actor = "system", action = "CLUSTER_ACTIVE", target = f"{c.name} [{runtime}]", timestamp = datetime.now(timezone.utc).isoformat()))
            db.commit()
    finally:
        db.close()

@celery_app.task(name = "sync_deployment_task")
def sync_deployment_task(dep_id : int):
    time.sleep(2)
    db = session_local()
    try:
        d = db.query(models.Deployment).filter(models.Deployment.id == dep_id).first()
        if d:
            c = db.query(models.Cluster).filter(models.Cluster.id == d.cluster_id).first()
            d.sync_status = "SYNCED"
            if c:
                db.add(models.AuditLog(org_id = c.org_id, actor = "system", action = "GITOPS_SYNCED", target = f"{d.app_name} (rev {d.revision})", timestamp = datetime.now(timezone.utc).isoformat()))
            db.commit()
    finally:
        db.close()