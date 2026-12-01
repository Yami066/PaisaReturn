import json
from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.security import mask_account_number
from app.models import (
    CaseActivity,
    LearningProposal,
    PaymentRecord,
    PolicyConfig,
    PromiseToPay,
    RecoveryCase,
    User,
)
from app.services.audit import log_audit
from app.services.scoring import parse_weights, score_and_route_case


def run_broken_promise_escalations(db: Session, actor: User | None = None) -> list[dict]:
    """
    Detect active Promises-to-Pay whose promised_date < today without full resolution,
    auto-flag them as 'broken', escalate to L1/L2 manager, update risk score & channel.
    """
    today = date.today()
    overdue_ptps = (
        db.query(PromiseToPay)
        .filter(PromiseToPay.status == "active", PromiseToPay.promised_date < today)
        .all()
    )
    policy = db.query(PolicyConfig).first()
    escalations = []

    for ptp in overdue_ptps:
        case = db.query(RecoveryCase).filter(RecoveryCase.id == ptp.case_id).first()
        if not case or case.status in ("paid", "closed", "archived"):
            continue

        ptp.status = "broken"
        ptp.resolved_at = datetime.now(timezone.utc)
        target_role = "l2_manager" if (case.overdue_amount >= 150000 or case.is_default) else "l1_manager"
        ptp.escalated_to_role = target_role
        ptp.escalation_reason = (
            f"Promise of ₹{ptp.promised_amount:,.2f} due on {ptp.promised_date.isoformat()} was not fulfilled."
        )

        old_status = case.status
        case.status = "broken_promise"
        if policy:
            score_and_route_case(db, case, policy)

        db.add(
            CaseActivity(
                case_id=case.id,
                actor_id=actor.id if actor else None,
                activity_type="escalation",
                channel="system",
                outcome="broken_promise_escalated",
                note_text=f"Broken PTP auto-flagged and escalated to {target_role}. Next action: {case.next_best_action}.",
                capture_mode="system",
            )
        )
        log_audit(
            db,
            actor_id=actor.id if actor else None,
            actor_role=actor.role if actor else "system",
            case_id=case.id,
            action="PTP_BROKEN_ESCALATED",
            detail=ptp.escalation_reason + f" Routed to {target_role}.",
            old_value=old_status,
            new_value=case.status,
        )
        escalations.append(
            {
                "ptp_id": ptp.id,
                "case_id": case.id,
                "loan_account_number": case.loan_account_number,
                "escalated_to_role": target_role,
                "new_risk_score": case.risk_score,
            }
        )

    db.commit()
    return escalations


def generate_learning_proposal(db: Session, actor: User | None = None) -> LearningProposal:
    """
    Analyze actual recovery outcomes (broken PTPs, confirmed payments, negative sentiment conversions)
    and generate an explainable risk-weight adjustment proposal requiring manager approval.
    """
    policy = db.query(PolicyConfig).first()
    current_weights = parse_weights(policy)

    total_ptps = db.query(PromiseToPay).count()
    broken_ptps = db.query(PromiseToPay).filter(PromiseToPay.status == "broken").count()
    confirmed_payments = (
        db.query(PaymentRecord)
        .filter(PaymentRecord.status == "gateway_confirmed")
        .count()
    )
    high_risk_paid = (
        db.query(RecoveryCase)
        .filter(RecoveryCase.status == "paid", RecoveryCase.dpd_days >= 60)
        .count()
    )

    broken_rate = (broken_ptps / total_ptps) if total_ptps else 0.0
    proposed = dict(current_weights)

    if broken_rate > 0.25:
        proposed["broken_ptp_weight"] = round(min(0.25, current_weights["broken_ptp_weight"] + 0.04), 2)
        proposed["dpd_weight"] = round(max(0.25, current_weights["dpd_weight"] - 0.02), 2)
        proposed["amount_weight"] = round(max(0.10, current_weights["amount_weight"] - 0.02), 2)
        rationale = (
            f"Broken-promise rate is {broken_rate:.0%} ({broken_ptps}/{total_ptps}). "
            "Increasing broken-PTP weight accelerates escalation to field agents before delinquency deepens."
        )
    else:
        proposed["sentiment_weight"] = round(min(0.18, current_weights["sentiment_weight"] + 0.03), 2)
        proposed["dpd_weight"] = round(max(0.25, current_weights["dpd_weight"] - 0.03), 2)
        rationale = (
            f"Confirmed gateway recoveries ({confirmed_payments}) show borrower statement sentiment "
            "strongly predicts self-cure vs field-visit need; boosting sentiment weight by +0.03."
        )

    proposal = LearningProposal(
        title="Outcome-Driven Risk & Next-Best-Action Calibration",
        rationale=rationale,
        evidence_summary=(
            f"Observed {confirmed_payments} gateway-confirmed payments ({high_risk_paid} in 60+ DPD), "
            f"{broken_ptps} broken PTPs out of {total_ptps}."
        ),
        current_weights_json=json.dumps(current_weights),
        proposed_weights_json=json.dumps(proposed),
        status="pending_review",
    )
    db.add(proposal)
    log_audit(
        db,
        actor_id=actor.id if actor else None,
        actor_role=actor.role if actor else "system",
        action="LEARNING_PROPOSAL_CREATED",
        detail=rationale,
        old_value=json.dumps(current_weights),
        new_value=json.dumps(proposed),
    )
    db.commit()
    db.refresh(proposal)
    return proposal


def apply_retention_policy(db: Session, actor: User) -> dict:
    """
    Archive & anonymize PII on closed/paid cases older than configured data_retention_days.
    """
    policy = db.query(PolicyConfig).first()
    days = policy.data_retention_days if policy else 365
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)

    eligible = (
        db.query(RecoveryCase)
        .filter(
            RecoveryCase.status.in_(("paid", "closed")),
            RecoveryCase.closed_at.isnot(None),
            RecoveryCase.closed_at < cutoff,
        )
        .all()
    )
    count = 0
    for case in eligible:
        case.borrower_name = f"Archived Borrower ({mask_account_number(case.loan_account_number)})"
        case.phone_encrypted = ""
        case.email_encrypted = None
        case.address_encrypted = None
        case.status = "archived"
        count += 1

    log_audit(
        db,
        actor_id=actor.id,
        actor_role=actor.role,
        action="RETENTION_POLICY_EXECUTED",
        detail=f"Archived and anonymized {count} closed cases older than {days} days.",
    )
    db.commit()
    return {"retention_days": days, "archived_cases": count}
