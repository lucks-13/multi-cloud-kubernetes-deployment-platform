import os
os.environ["DATABASE_URL"] = "sqlite:///./test.db"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from app.database import base, get_db
from app.main import app

test_engine = create_engine("sqlite:///./test.db", connect_args = {"check_same_thread" : False})
testing_session = 