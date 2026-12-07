import os
from datetime import datetime, timedelta, timezone
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from passlib.context import CryptoContext
from sqlalchemy.orm import Session
from app import models
from app.database import get_db

secret_key = os.getenv("JWT_SECRET", "dev-secret")
algorithm = "HS256"
pwd_context = CryptoContext(schemes = ["bcrypt"], deprecated = "auto")
security = HTTPBearer()

def hash_password()