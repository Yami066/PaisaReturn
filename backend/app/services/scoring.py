import json
from typing import Tuple

from sqlalchemy.orm import Session

from app.models import PolicyConfig, PromiseToPay, RecoveryCase


DEFAULT_WEIGHTS = {
    "dpd_weight": 0.35,
    "missed_emi_weight": 0.25,
    "amount_weight": 0.15,
    "broken_ptp_weight": 0.15,
    "sentiment_weight": 0.10,
}


def compute_dpd_bucket(dpd_days: int) -> str:
    if dpd_days <= 30:
        return "1-30"
    if dpd_days <= 60:
        return "31-60"
    if dpd_days <= 90:
        return "61-90"
    return "90+"


def parse_weights(policy: PolicyConfig | None) -> dict:
    if not policy or not policy.risk_weights_json:
        return dict(DEFAULT_WEIGHTS)
    try:
        loaded = json.loads(policy.risk_weights_json)
        return {**DEFAULT_WEIGHTS, **{k: float(v) for k, v in loaded.items()}}
    except Exception:
        return dict(DEFAULT_WEIGHTS)


def score_and_route_case(
    db: Session,
    case: RecoveryCase,
    policy: PolicyConfig,
) -> Tuple[float, str, list[str], str, str]:
    """
    Calculate an explainable dynamic risk score (0-100), risk tier, reason list,
    channel decision (field_agent vs telecall_digital vs digital_self_cure),
    and next_best_action.
    """
    weights = parse_weights(policy)

    # 1. Default classification rule (configurable missed EMIs)
    case.is_default = case.missed_emis >= policy.default_missed_emis_threshold
    case.dpd_bucket = compute_dpd_bucket(case.dpd_days)

    # 2. Factor contributions normalized to 0..100 scale
    dpd_norm = min(100.0, (case.dpd_days / 120.0) * 100.0)
    emi_norm = min(100.0, (case.missed_emis / max(1, policy.default_missed_emis_threshold + 2)) * 100.0)
    amt_norm = min(100.0, (case.overdue_amount / 250000.0) * 100.0)

    broken_ptps = (
        db.query(PromiseToPay)
        .filter(PromiseToPay.case_id == case.id, PromiseToPay.status == "broken")
        .count()
    )
    ptp_norm = min(100.0, broken_ptps * 50.0)

    # Negative sentiment increases risk; positive sentiment reduces risk
    if case.sentiment_score < -0.15:
        sent_norm = min(100.0, abs(case.sentiment_score) * 100.0)
    elif case.sentiment_score > 0.15:
        sent_norm = max(0.0, 20.0 - case.sentiment_score * 20.0)
    else:
        sent_norm = 30.0

    dpd_pts = round(dpd_norm * weights["dpd_weight"], 1)
    emi_pts = round(emi_norm * weights["missed_emi_weight"], 1)
    amt_pts = round(amt_norm * weights["amount_weight"], 1)
    ptp_pts = round(ptp_norm * weights["broken_ptp_weight"], 1)
    sent_pts = round(sent_norm * weights["sentiment_weight"], 1)

    raw_score = dpd_pts + emi_pts + amt_pts + ptp_pts + sent_pts
    # Default flag floor boost so defaults never appear artificially low-risk
    if case.is_default and raw_score < policy.high_risk_threshold:
        raw_score = min(100.0, raw_score + 15.0)

    score = round(max(1.0, min(100.0, raw_score)), 1)

    reasons = [
        f"DPD {case.dpd_days}d ({case.dpd_bucket} bucket): +{dpd_pts} pts",
        f"Missed EMIs {case.missed_emis} (default rule >= {policy.default_missed_emis_threshold}): +{emi_pts} pts",
        f"Overdue ₹{case.overdue_amount:,.0f}: +{amt_pts} pts",
    ]
    if broken_ptps > 0:
        reasons.append(f"{broken_ptps} broken promise(s)-to-pay: +{ptp_pts} pts")
    if case.sentiment_label == "negative":
        reasons.append(f"Negative borrower sentiment ({case.sentiment_score:+.2f}): +{sent_pts} pts")
    elif case.sentiment_label == "positive":
        reasons.append(f"Cooperative borrower sentiment ({case.sentiment_score:+.2f}): +{sent_pts} pts")
    if case.is_default:
        reasons.append(
            f"Flagged DEFAULT ({case.missed_emis} missed EMIs >= threshold {policy.default_missed_emis_threshold})"
        )

    # 3. Tier & Channel Decision
    if score >= policy.high_risk_threshold or case.is_default:
        tier = "high"
        channel = "field_agent"
        next_action = "field_visit_and_gps_checkin"
    elif score >= policy.medium_risk_threshold:
        tier = "medium"
        channel = "telecall_digital"
        next_action = "telecall_with_payment_link"
    else:
        tier = "low"
        channel = "digital_self_cure"
        next_action = "digital_self_cure_nudge"

    if case.status == "disputed":
        next_action = "pause_for_dispute_review"
    elif case.status in ("paid", "closed", "archived"):
        next_action = "none_resolved"
    elif case.status == "broken_promise":
        channel = "field_agent"
        next_action = "escalated_field_follow_up"

    case.risk_score = score
    case.risk_tier = tier
    case.risk_reasons_json = json.dumps(reasons)
    case.recommended_channel = channel
    case.next_best_action = next_action

    return score, tier, reasons, channel, next_action
