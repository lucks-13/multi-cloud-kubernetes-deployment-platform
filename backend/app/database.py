import os
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

db_url = os.getenv("DATABASE_URL", "sqlite:///./platform.db")
connect_args = {"check_same_thread" : False} if db_url.startswith("sqlite") else {}
engine = create_engine(db_url, connect_args = connect_args)
session_local = sessionmaker(autocommit = False, autoflush = False, bind = engine)
base = declarative_base()
def get_db():
    db = session_local()
    try:
        yield db
    finally:
        db.close()