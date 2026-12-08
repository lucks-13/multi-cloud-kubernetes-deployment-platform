import os
from datetime import datetime, timedelta, timezone
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from passlib.context import CryptContext
from sqlalchemy.orm import Session
from app import models
from app.database import get_db

secret_key = os.getenv("JWT_SECRET", "dev-secret")
algorithm = "HS256"
pwd_context = CryptContext(schemes = ["bcrypt"], deprecated = "auto")
security = HTTPBearer()

def hash_password(password : str) -> str:
    return pwd_context.hash(password)

def verify_password(plain : str, hashed : str) -> bool:
    return pwd_context.verify(plain, hashed)

def create_token(user_id : int, username : str, role : str) -> str:
    exp = datetime.now(timezone.utc) + timedelta(hours = 24)
    return jwt.encode({"sub" : str(user_id), "username" : username, "role" : role, "exp" : exp}, secret_key, algorithm = algorithm)

def get_current_member(creds : HTTPAuthorizationCredentials = Depends(security), db : Session = Depends(get_db)):
    try:
        payload = jwt.decode(creds.credentials, secret_key, algorithms = [algorithm])
        user_id = int(payload["sub"])
    except Exception:
        raise HTTPException(status_code = 401, detail = "Invalid or expired token")
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code = 401, detail = "Account not found")
    return user

def require_super_admin(user : models.User = Depends(get_current_member)):
    if user.role != "super_admin":
        raise HTTPException(status_code = 403, detail = "Super Admin access required")
    return user

def require_admin_or_above(user : models.User = Depends(get_current_member)):
    if user.role not in { "super_admin", "admin" }:
        raise HTTPException(status_code = 403, detail = "Admin access required")
    return user

def resolve_org_id(user : models.User) -> int:
    if user.role == "user" and user.parent_id:
        return user.parent_id
    return user.id