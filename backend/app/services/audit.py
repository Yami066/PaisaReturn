from sqlalchemy.orm import Session

from app.models import AuditLog


def log_audit(
    db: Session,
    *,
    action: str,
    detail: str,
    actor_id: str | None = None,
    actor_role: str | None = None,
    case_id: str | None = None,
    old_value: str | None = None,
    new_value: str | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor_id,
        actor_role=actor_role,
        case_id=case_id,
        action=action,
        detail=detail,
        old_value=old_value,
        new_value=new_value,
    )
    db.add(entry)
    return entry
