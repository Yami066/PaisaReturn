from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import analytics_routes, auth_routes, case_routes, payment_routes
from app.core.config import settings
from app.db import Base, SessionLocal, engine
from app.seed import seed_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="RecoverIQ — AI-Powered NBFC Debt Collections Platform",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_routes.router)
app.include_router(case_routes.router)
app.include_router(payment_routes.router)
app.include_router(analytics_routes.router)


@app.get("/api/health")
def health():
    return {
        "ok": True,
        "service": "recoveriq-backend",
        "timezone": settings.RECOVERY_TIMEZONE,
        "stt_ready": bool(settings.GROQ_API_KEY),
        "nlp_llm_ready": bool(settings.GEMINI_API_KEY),
        "langgraph_ready": True,
        "discord_ready": bool(settings.DISCORD_WEBHOOK_URL),
        "gmail_smtp_ready": bool(settings.SMTP_USER and settings.SMTP_PASSWORD),
    }
