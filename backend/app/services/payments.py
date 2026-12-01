import hashlib
import hmac
import secrets
from datetime import datetime, timezone

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import (
    CaseActivity,
    GatewayWebhookEvent,
    PaymentRecord,
    PolicyConfig,
    PromiseToPay,
    RecoveryCase,
    User,
)
from app.services.audit import log_audit
from app.services.scoring import score_and_route_case


def compute_webhook_signature(raw_body: bytes, secret: str | None = None) -> str:
    sec = secret or settings.GATEWAY_WEBHOOK_SECRET
    return hmac.new(sec.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


def verify_webhook_signature(raw_body: bytes, signature: str, secret: str | None = None) -> bool:
    if not signature:
        return False
    expected = compute_webhook_signature(raw_body, secret)
    return hmac.compare_digest(expected, signature)


def initiate_payment(
    db: Session,
    *,
    case: RecoveryCase,
    mode: str,
    amount: float,
    actor: User | None = None,
    idempotency_key: str | None = None,
) -> PaymentRecord:
    """
    Create a pending payment intent (link or on-spot capture).
    CRITICAL RULE: Never marks the case as paid until the payment gateway webhook confirms.
    """
    key = idempotency_key or f"pay:{case.id}:{secrets.token_hex(8)}"
    existing = db.query(PaymentRecord).filter(PaymentRecord.idempotency_key == key).first()
    if existing:
        return existing

    token = f"pay_{secrets.token_hex(10)}"
    record = PaymentRecord(
        case_id=case.id,
        collected_by=actor.id if actor else None,
        payment_token=token,
        idempotency_key=key,
        mode=mode,
        amount=round(float(amount), 2),
        currency="INR",
        status="pending_gateway",
    )
    db.add(record)
    if case.status in ("active", "promise_to_pay", "broken_promise"):
        case.status = "awaiting_payment"
    log_audit(
        db,
        actor_id=actor.id if actor else None,
        actor_role=actor.role if actor else "system",
        case_id=case.id,
        action="PAYMENT_INITIATED",
        detail=f"Initiated {mode} payment of ₹{amount:,.2f} (pending gateway confirmation)",
        new_value=token,
    )
    db.commit()
    db.refresh(record)
    return record


def process_gateway_webhook(
    db: Session,
    *,
    event_id: str,
    event_type: str,
    payment_token: str,
    amount: float,
    currency: str,
    gateway_reference: str,
    raw_body: bytes,
    signature_valid: bool,
) -> dict:
    """
    Idempotent payment gateway webhook handler.
    Prevents duplicate posting via unique event_id and monotonic status transition.
    """
    if not signature_valid:
        return {
            "accepted": False,
            "outcome": "rejected_invalid_signature",
            "error": "HMAC-SHA256 signature verification failed",
        }

    existing = (
        db.query(GatewayWebhookEvent)
        .filter(GatewayWebhookEvent.event_id == event_id)
        .first()
    )
    if existing:
        return {"accepted": True, "duplicate": True, "event_id": event_id, "outcome": existing.outcome}

    payload_hash = hashlib.sha256(raw_body).hexdigest()
    payment = (
        db.query(PaymentRecord)
        .filter(PaymentRecord.payment_token == payment_token)
        .first()
    )

    event_row = GatewayWebhookEvent(
        event_id=event_id,
        event_type=event_type,
        payment_token=payment_token,
        signature_valid=True,
        payload_sha256=payload_hash,
        outcome="received",
        raw_payload=raw_body.decode("utf-8", errors="replace"),
    )
    db.add(event_row)

    if payment is None:
        event_row.outcome = "unmatched_payment_token"
        event_row.error = f"No payment record found for token {payment_token}"
        db.commit()
        return {"accepted": True, "outcome": event_row.outcome}

    # Prevent duplicate posting if already confirmed
    if payment.status == "gateway_confirmed":
        event_row.outcome = "duplicate_already_confirmed"
        db.commit()
        return {
            "accepted": True,
            "duplicate": True,
            "outcome": event_row.outcome,
            "receipt_number": payment.receipt_number,
        }

    case = db.query(RecoveryCase).filter(RecoveryCase.id == payment.case_id).first()
    policy = db.query(PolicyConfig).first()

    if event_type == "payment.confirmed":
        if currency != payment.currency or abs(float(amount) - float(payment.amount)) > 0.01:
            payment.status = "quarantined"
            event_row.outcome = "quarantined_mismatch"
            event_row.error = (
                f"Expected {payment.currency} {payment.amount}, got {currency} {amount}"
            )
            db.commit()
            return {"accepted": True, "outcome": event_row.outcome, "error": event_row.error}

        now_utc = datetime.now(timezone.utc)
        receipt_no = f"RCPT-{now_utc.strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
        payment.status = "gateway_confirmed"
        payment.gateway_reference = gateway_reference
        payment.receipt_number = receipt_no
        payment.confirmed_at = now_utc

        if case:
            old_status = case.status
            case.total_paid = round(case.total_paid + payment.amount, 2)
            case.overdue_amount = round(max(0.0, case.overdue_amount - payment.amount), 2)
            case.principal_outstanding = round(max(0.0, case.principal_outstanding - payment.amount), 2)
            if case.overdue_amount <= 0.01:
                case.status = "paid"
                case.closed_at = now_utc
                case.missed_emis = 0
                case.is_default = False
            else:
                case.status = "active"

            # Mark any active PTP as kept
            active_ptps = (
                db.query(PromiseToPay)
                .filter(PromiseToPay.case_id == case.id, PromiseToPay.status == "active")
                .all()
            )
            for ptp in active_ptps:
                ptp.status = "kept"
                ptp.resolved_at = now_utc

            if policy:
                score_and_route_case(db, case, policy)

            db.add(
                CaseActivity(
                    case_id=case.id,
                    actor_id=payment.collected_by,
                    activity_type="payment",
                    channel=payment.mode,
                    outcome="gateway_confirmed",
                    note_text=f"Payment of ₹{payment.amount:,.2f} confirmed by gateway. Receipt {receipt_no}.",
                    capture_mode="system",
                )
            )
            log_audit(
                db,
                actor_id=payment.collected_by,
                actor_role="gateway_webhook",
                case_id=case.id,
                action="PAYMENT_CONFIRMED",
                detail=f"Gateway confirmed ₹{payment.amount:,.2f} ({receipt_no}); ref {gateway_reference}",
                old_value=old_status,
                new_value=case.status,
            )

        event_row.outcome = "payment_confirmed"
    elif event_type == "payment.failed":
        payment.status = "failed"
        if case and case.status == "awaiting_payment":
            case.status = "active"
        event_row.outcome = "payment_failed"

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return {"accepted": True, "duplicate": True, "event_id": event_id}

    return {
        "accepted": True,
        "duplicate": False,
        "outcome": event_row.outcome,
        "receipt_number": payment.receipt_number,
        "case_id": case.id if case else None,
        "case_status": case.status if case else None,
    }
