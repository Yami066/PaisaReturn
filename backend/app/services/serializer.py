import json
from app.core.security import decrypt_pii, mask_account_number, mask_email, mask_phone
from app.models import (
    CaseActivity,
    DisputeTicket,
    LearningProposal,
    NudgeLog,
    PaymentRecord,
    PromiseToPay,
    RecoveryCase,
    User,
)


def serialize_case(
    case: RecoveryCase,
    viewer_role: str,
    *,
    reveal_pii: bool = False,
) -> dict:
    raw_phone = decrypt_pii(case.phone_encrypted)
    raw_email = decrypt_pii(case.email_encrypted)
    raw_addr = decrypt_pii(case.address_encrypted)

    can_reveal = reveal_pii and viewer_role in ("agent", "l1_manager", "l2_manager")
    phone_display = raw_phone if can_reveal else mask_phone(raw_phone)
    email_display = raw_email if can_reveal else mask_email(raw_email)
    addr_display = (
        raw_addr
        if can_reveal or viewer_role == "l2_manager"
        else f"{case.city}, {case.state} - {case.pin_code} (masked)"
    )
    account_display = (
        case.loan_account_number
        if viewer_role in ("l1_manager", "l2_manager") or can_reveal
        else mask_account_number(case.loan_account_number)
    )

    try:
        reasons = json.loads(case.risk_reasons_json or "[]")
    except Exception:
        reasons = []

    return {
        "id": case.id,
        "loan_account_number": account_display,
        "raw_loan_account_number": case.loan_account_number if viewer_role == "l2_manager" else None,
        "borrower_name": case.borrower_name,
        "phone_display": phone_display,
        "email_display": email_display,
        "address_display": addr_display,
        "pii_masked": not can_reveal,
        "city": case.city,
        "state": case.state,
        "pin_code": case.pin_code,
        "preferred_language": case.preferred_language,
        "emi_amount": case.emi_amount,
        "principal_outstanding": case.principal_outstanding,
        "overdue_amount": case.overdue_amount,
        "total_paid": case.total_paid,
        "dpd_days": case.dpd_days,
        "dpd_bucket": case.dpd_bucket,
        "missed_emis": case.missed_emis,
        "is_default": case.is_default,
        "due_date": case.due_date.isoformat() if case.due_date else None,
        "risk_score": case.risk_score,
        "risk_tier": case.risk_tier,
        "risk_reasons": reasons,
        "recommended_channel": case.recommended_channel,
        "next_best_action": case.next_best_action,
        "status": case.status,
        "opted_out": case.opted_out,
        "assigned_agent_id": case.assigned_agent_id,
        "assigned_agent_name": case.assigned_agent.full_name if case.assigned_agent else None,
        "allocation_reason": case.allocation_reason,
        "sentiment_label": case.sentiment_label,
        "sentiment_score": case.sentiment_score,
        "created_at": case.created_at.isoformat() if case.created_at else None,
        "updated_at": case.updated_at.isoformat() if case.updated_at else None,
    }


def serialize_activity(act: CaseActivity) -> dict:
    return {
        "id": act.id,
        "case_id": act.case_id,
        "actor_id": act.actor_id,
        "actor_name": act.actor.full_name if act.actor else "System",
        "activity_type": act.activity_type,
        "channel": act.channel,
        "outcome": act.outcome,
        "note_text": act.note_text,
        "note_language": act.note_language,
        "capture_mode": act.capture_mode,
        "sentiment_label": act.sentiment_label,
        "sentiment_score": act.sentiment_score,
        "extracted_reason": act.extracted_reason,
        "latitude": act.latitude,
        "longitude": act.longitude,
        "gps_accuracy_m": act.gps_accuracy_m,
        "location_label": act.location_label,
        "checked_in_at": act.checked_in_at.isoformat() if act.checked_in_at else None,
        "is_offline_captured": act.is_offline_captured,
        "synced_at": act.synced_at.isoformat() if act.synced_at else None,
        "created_at": act.created_at.isoformat() if act.created_at else None,
    }


def serialize_ptp(ptp: PromiseToPay) -> dict:
    return {
        "id": ptp.id,
        "case_id": ptp.case_id,
        "promised_amount": ptp.promised_amount,
        "promised_date": ptp.promised_date.isoformat() if ptp.promised_date else None,
        "status": ptp.status,
        "escalated_to_role": ptp.escalated_to_role,
        "escalation_reason": ptp.escalation_reason,
        "notes": ptp.notes,
        "created_at": ptp.created_at.isoformat() if ptp.created_at else None,
    }


def serialize_payment(p: PaymentRecord) -> dict:
    return {
        "id": p.id,
        "case_id": p.case_id,
        "payment_token": p.payment_token,
        "mode": p.mode,
        "amount": p.amount,
        "currency": p.currency,
        "status": p.status,
        "gateway_reference": p.gateway_reference,
        "receipt_number": p.receipt_number,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "confirmed_at": p.confirmed_at.isoformat() if p.confirmed_at else None,
    }


def serialize_dispute(d: DisputeTicket) -> dict:
    return {
        "id": d.id,
        "case_id": d.case_id,
        "category": d.category,
        "description": d.description,
        "owner_role": d.owner_role,
        "status": d.status,
        "resolution_notes": d.resolution_notes,
        "created_at": d.created_at.isoformat() if d.created_at else None,
        "resolved_at": d.resolved_at.isoformat() if d.resolved_at else None,
    }


def serialize_nudge(n: NudgeLog) -> dict:
    return {
        "id": n.id,
        "case_id": n.case_id,
        "channel": n.channel,
        "recipient_masked": n.recipient_masked,
        "message_body": n.message_body,
        "payment_link": n.payment_link,
        "status": n.status,
        "block_reason": n.block_reason,
        "scheduled_for": n.scheduled_for.isoformat() if n.scheduled_for else None,
        "cost_inr": n.cost_inr,
        "created_at": n.created_at.isoformat() if n.created_at else None,
    }


def serialize_learning(lp: LearningProposal) -> dict:
    return {
        "id": lp.id,
        "title": lp.title,
        "rationale": lp.rationale,
        "evidence_summary": lp.evidence_summary,
        "current_weights": json.loads(lp.current_weights_json),
        "proposed_weights": json.loads(lp.proposed_weights_json),
        "status": lp.status,
        "review_note": lp.review_note,
        "created_at": lp.created_at.isoformat() if lp.created_at else None,
        "reviewed_at": lp.reviewed_at.isoformat() if lp.reviewed_at else None,
    }
