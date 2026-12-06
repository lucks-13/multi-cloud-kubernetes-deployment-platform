from sqlalchemy import Column, ForeignKey, Integer, String
from app.database import base

class Cluster(base):
    __tablename__ = "clusters"
    id = Column(Integer, primary_key = True, index = True)
    name = Column(String, unique = True, index = True, nullable = False)
    provider = Column(String, nullable = False)
    region = Column(String, nullable = False)
    status = Column(String, default = "PROVISIONING")
    nodes = Column(Integer, default = 2)
    created_at = Column(String, nullable = False)

class Deployment(base):
    __tablename__ = "deployments"
    id = Column(Integer,primary_key = True, index = True)
    cluster_id = Column(Integer, ForeignKey("clusters.id"), nullable = False)
    app_name = Column(String, nullable = False)
    repo_url = Column(String, nullable = False)
    replicas = Column(Integer, default = 2)
    sync_status = Column(String, default = "SYNCING")
    created_at = Column(String, nullable = False)