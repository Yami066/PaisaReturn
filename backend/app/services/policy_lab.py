"""
Counterfactual Recovery Strategy Policy Lab (adapted from Vasooli AI).
Evaluates three collection strategies across the live active portfolio without
touching verified ledger money.
"""

from sqlalchemy.orm import Session

from app.models import RecoveryCase


def run_portfolio_policy_lab(db: Session) -> dict:
    cases = db.query(RecoveryCase).filter(RecoveryCase.status != "paid", RecoveryCase.status != "archived").all()
    if not cases:
        return {"case_count": 0, "strategies": [], "included_in_verified_ledger": False}

    def _eval(name: str, desc: str, mode: str) -> dict:
        gross_expected = 0.0
        ops_cost = 0.0
        field_count = 0
        digital_count = 0
        violations = 0

        for c in cases:
            if c.opted_out or c.status == "disputed":
                if mode == "always_field":
                    violations += 1  # naive policy ignores holds
                continue

            # Base cure probability from DPD & sentiment
            base_prob = max(0.18, min(0.88, 0.78 - (c.dpd_days / 180.0) + (c.sentiment_score * 0.12)))

            if mode == "always_field":
                field_count += 1
                ops_cost += 120.0
                prob = min(0.92, base_prob + 0.08)
            elif mode == "rule_dpd":
                if c.dpd_days >= 60 or c.is_default:
                    field_count += 1
                    ops_cost += 120.0
                    prob = min(0.90, base_prob + 0.07)
                else:
                    digital_count += 1
                    ops_cost += 1.2
                    prob = base_prob
            else:  # contextual_langgraph
                # Positive sentiment on mid-DPD cures digitally (saving field cost);
                # negative/high-risk goes straight to field visit
                if (c.risk_score >= 65 or c.is_default) and c.sentiment_score <= 0.15:
                    field_count += 1
                    ops_cost += 120.0
                    prob = min(0.93, base_prob + 0.10)
                else:
                    digital_count += 1
                    ops_cost += 2.0
                    prob = min(0.90, base_prob + (0.06 if c.sentiment_score > 0 else 0.02))

            gross_expected += c.overdue_amount * prob

        net_value = gross_expected - ops_cost
        return {
            "strategy": name,
            "description": desc,
            "field_visits": field_count,
            "digital_nudges": digital_count,
            "projected_gross_recovery_inr": round(gross_expected, 2),
            "projected_ops_cost_inr": round(ops_cost, 2),
            "projected_net_value_inr": round(net_value, 2),
            "compliance_violations": violations,
        }

    strategies = [
        _eval(
            "Always Field Visit (Naive)",
            "Sends a physical field agent to every account regardless of risk or opt-out/dispute holds.",
            "always_field",
        ),
        _eval(
            "DPD Rule-Based Routing",
            "Routes 60+ DPD or defaults to field agents; early DPD to digital self-cure.",
            "rule_dpd",
        ),
        _eval(
            "Contextual AI + Sentiment Routing",
            "Uses LangGraph Risk + Sentiment + Bounded Offers: routes cooperative borrowers to digital self-cure, saving field cost while escalating true high-risk accounts.",
            "contextual_langgraph",
        ),
    ]

    return {
        "case_count": len(cases),
        "included_in_verified_ledger": False,
        "strategies": strategies,
    }
