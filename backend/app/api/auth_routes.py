from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import create_access_token, get_current_user, verify_password
from app.db import get_db
from app.models import User
from app.schemas import LoginRequest
from app.services.audit import log_audit

router = APIRouter(prefix="/api/auth", tags=["Auth"])


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User is inactive")

    token = create_access_token(user.id, user.role, user.email)
    log_audit(
        db,
        actor_id=user.id,
        actor_role=user.role,
        action="USER_LOGIN",
        detail=f"{user.full_name} ({user.role}) logged in",
    )
    db.commit()
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "role": user.role,
            "agent_type": user.agent_type,
            "city": user.city,
            "state": user.state,
        },
    }


@router.get("/me")
def me(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "email": current_user.email,
        "full_name": current_user.full_name,
        "role": current_user.role,
        "agent_type": current_user.agent_type,
        "city": current_user.city,
        "state": current_user.state,
    }


@router.get("/demo-accounts")
def demo_accounts(db: Session = Depends(get_db)):
    """Public list of demo role labels (no passwords/secrets) for fast role switching."""
    users = db.query(User).filter(User.is_active == True).order_by(User.role, User.full_name).all()
    return [
        {
            "email": u.email,
            "full_name": u.full_name,
            "role": u.role,
            "agent_type": u.agent_type,
            "city": u.city,
        }
        for u in users
    ]
