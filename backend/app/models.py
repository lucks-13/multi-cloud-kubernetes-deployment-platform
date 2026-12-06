from sqlalchemy import Column, ForeignKey, Integer, String
from app.database import base

class Cluster(base):
    __tablename__ = "clusters"
    id = Column(Integer, primary_key = True, index = True)
    name = Column(String, unique = True, index = True, nullable = False)
    provider = Column(String, nullable = False)
    region = Column(String, nullable = False)
    status = Column(String, default = "PROVISIONING")
    nodes = Column()