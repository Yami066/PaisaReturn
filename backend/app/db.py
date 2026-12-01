import os
from pathlib import Path
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import ROOT_DIR, settings


def _prepare_sqlite_dir(url: str) -> None:
    if url.startswith("sqlite:///"):
        raw_path = url.replace("sqlite:///", "", 1)
        if raw_path.startswith("./"):
            db_path = ROOT_DIR / raw_path[2:]
        else:
            db_path = Path(raw_path)
        db_path.parent.mkdir(parents=True, exist_ok=True)


_prepare_sqlite_dir(settings.DATABASE_URL)

db_url = settings.DATABASE_URL
if db_url.startswith("sqlite:///./"):
    db_url = f"sqlite:///{(ROOT_DIR / db_url[len('sqlite:///./'):]).as_posix()}"

connect_args = {"check_same_thread": False} if db_url.startswith("sqlite") else {}
engine = create_engine(db_url, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
