from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    DATABASE_URL: str = f"sqlite:///{(ROOT_DIR / 'data' / 'recoveriq.db').as_posix()}"
    JWT_SECRET: str = "dev-recoveriq-jwt-secret-change-in-prod"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_HOURS: int = 12
    FERNET_KEY: str = ""
    GATEWAY_WEBHOOK_SECRET: str = "recoveriq-local-webhook-secret"

    GROQ_API_KEY: str = ""
    GROQ_CHAT_MODEL: str = "openai/gpt-oss-120b"
    GROQ_WHISPER_MODEL: str = "whisper-large-v3-turbo"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3-flash-preview"

    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    DISCORD_WEBHOOK_URL: str = ""
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    EMAIL_FROM: str = "RecoverIQ <noreply@recoveriq.local>"
    DEMO_NOTIFY_EMAIL: str = ""
    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_FROM_NUMBER: str = ""
    TWILIO_WHATSAPP_NUMBER: str = ""

    RECOVERY_TIMEZONE: str = "Asia/Kolkata"
    DEFAULT_QUIET_HOURS_START: int = 19
    DEFAULT_QUIET_HOURS_END: int = 8

    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        extra="ignore",
    )


settings = Settings()
