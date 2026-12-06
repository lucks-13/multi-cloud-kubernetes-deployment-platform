import asyncio
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session
from app import models
from app.core.engine import build_deployment_spec, build_cluster_spec, get_cluster_metrics
from app.database import base, engine, get_db, session_local

base.metadata.create_all(bind = engine)
app = FastAPI(title = "Multi-Cloud Kubernets Deployment Platform API")
app.add_middleware(CORSMiddleware, allow_origins = ["*"], allow_methods = ["*"], allow_headers = ["*"])