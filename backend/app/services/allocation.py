import json
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import RecoveryCase, User
from app.services.audit import log_audit


def _parse_pincodes(agent: User) -> list[str]:
    try:
        vals = json.loads(agent.assigned_pincodes or "[]")
        return [str(v).strip() for v in vals]
    except Exception:
        return []


def _pincode_proximity_score(case_pin: str, agent_pins: list[str]) -> tuple[int, str]:
    if not case_pin or not agent_pins:
        return 0, "general pool"
    if case_pin in agent_pins:
        return 100, f"exact pin-code match ({case_pin})"
    prefix3 = case_pin[:3]
    if any(p.startswith(prefix3) for p in agent_pins):
        return 60, f"regional pin-prefix match ({prefix3}xxx)"
    prefix2 = case_pin[:2]
    if any(p.startswith(prefix2) for p in agent_pins):
        return 30, f"state pin-prefix match ({prefix2}xxxx)"
    return 0, "cross-zone fallback"


def auto_allocate_cases(db: Session, actor: User | None = None) -> list[dict]:
    """
    Allocate unassigned active/promise/broken_promise cases to agents based on:
    - channel fit (field_agent -> field, telecall_digital -> telecaller)
    - pin-code proximity
    - DPD bucket & risk tier matched to agent performance_score
    - workload balancing (active cases vs max_capacity)
    """
    agents = (
        db.query(User)
        .filter(User.role == "agent", User.is_active == True)
        .all()
    )
    if not agents:
        return []

    # Current active case counts per agent
    active_statuses = ("active", "promise_to_pay", "broken_promise", "awaiting_payment")
    workloads: dict[str, int] = {}
    for ag in agents:
        workloads[ag.id] = (
            db.query(RecoveryCase)
            .filter(
                RecoveryCase.assigned_agent_id == ag.id,
                RecoveryCase.status.in_(active_statuses),
            )
            .count()
        )

    unassigned = (
        db.query(RecoveryCase)
        .filter(
            RecoveryCase.assigned_agent_id.is_(None),
            RecoveryCase.status.in_(active_statuses),
            RecoveryCase.recommended_channel != "digital_self_cure",
        )
        .order_by(RecoveryCase.risk_score.desc(), RecoveryCase.dpd_days.desc())
        .all()
    )

    allocations = []
    for case in unassigned:
        desired_type = "field" if case.recommended_channel == "field_agent" else "telecaller"
        eligible = [a for a in agents if workloads[a.id] < a.max_capacity]
        if not eligible:
            break

        # Prefer matching channel specialist, fallback to any agent with capacity
        channel_pool = [a for a in eligible if a.agent_type == desired_type] or eligible

        best_agent = None
        best_rank = -1e9
        best_reason = ""

        for ag in channel_pool:
            ag_pins = _parse_pincodes(ag)
            prox_score, prox_label = _pincode_proximity_score(case.pin_code, ag_pins)
            load_ratio = workloads[ag.id] / max(1, ag.max_capacity)
            balance_score = (1.0 - load_ratio) * 50.0
            # High-risk / 61+ DPD prioritize high-performing agents
            perf_weight = 0.6 if (case.risk_tier == "high" or case.dpd_days > 60) else 0.25
            perf_score = ag.performance_score * perf_weight
            total_rank = prox_score + balance_score + perf_score

            if total_rank > best_rank:
                best_rank = total_rank
                best_agent = ag
                best_reason = (
                    f"{prox_label}; DPD bucket {case.dpd_bucket}; "
                    f"agent perf {ag.performance_score:.1f}; "
                    f"workload {workloads[ag.id]}/{ag.max_capacity}"
                )

        if best_agent:
            case.assigned_agent_id = best_agent.id
            case.allocation_reason = best_reason
            case.assigned_at = datetime.now(timezone.utc)
            workloads[best_agent.id] += 1
            log_audit(
                db,
                actor_id=actor.id if actor else None,
                actor_role=actor.role if actor else "system",
                case_id=case.id,
                action="AUTO_ALLOCATE",
                detail=f"Allocated {case.loan_account_number} to {best_agent.full_name} ({best_reason})",
                new_value=best_agent.id,
            )
            allocations.append(
                {
                    "case_id": case.id,
                    "loan_account_number": case.loan_account_number,
                    "agent_id": best_agent.id,
                    "agent_name": best_agent.full_name,
                    "reason": best_reason,
                }
            )

    db.commit()
    return allocations
