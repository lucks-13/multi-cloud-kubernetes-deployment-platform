from sqlalchemy import Column, ForeignKey, Integer, String
from app.database import base

class User(base):
    __tablename__ = "users"
    id = Column(Integer, primary_key = True, index = True)
    username = Column(String, unique = True, index = True, nullable = False)
    hashed_password = Column(String, nullable = False)
    role = Column(String, nullable = False, default = "user")
    parent_id = Column(Integer, ForeignKey("users.id"), nullable = True)

class Cluster(base):
    __tablename__ = "clusters"
    id = Column(Integer, primary_key = True, index = True)
    org_id = Column(Integer, ForeignKey("users.id"), nullable = False)
    created_by = Column(String, nullable = False)
    name = Column(String, unique = True, index = True, nullable = False)
    provider = Column(String, nullable = False)
    region = Column(String, nullable = False)
    status = Column(String, default = "PROVISIONING")
    nodes = Column(Integer, default = 2)
    created_at = Column(String, nullable = False)

class Deployment(base):
    __tablename__ = "deployments"
    id = Column(Integer, primary_key = True, index = True)
    cluster_id = Column(Integer, ForeignKey("clusters.id"), nullable = False)
    app_name = Column(String, nullable = False)
    repo_url = Column(String, nullable = False)
    replicas = Column(Integer, default = 2)
    revision = Column(Integer, default = 1)
    sync_status = Column(String, default = "SYNCING")
    created_at = Column(String, nullable = False)

class AuditLog(base):
    __tablename__ = "audit_logs"
    id = Column(Integer, primary_key = True, index = True)
    org_id = Column(Integer, ForeignKey("users.id"), nullable = False)
    actor = Column(String, nullable = False)
    action = Column(String, nullable = False)
    target = Column(String, nullable = False)
    timestamp = Column(String, nullable = False)