from sqlalchemy import Column, ForeignKey, Integer, String
from app.database import base

class Cluster(base):
    __tablename__ = "clusters"
    id = Column(Integer, primary_key = True, index = True)
    name = Column(String, unique = True, )