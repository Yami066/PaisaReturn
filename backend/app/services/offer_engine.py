"""
Bounded Offer & Settlement Engine (adapted from SettleWise).
Enforces deterministic settlement floors and installment options so neither
field agents nor AI agents can quote unauthorized discounts.
"""

from app.models import RecoveryCase


def compute_bounded_offers(case: RecoveryCase) -> dict:
    overdue = round(float(case.overdue_amount or 0.0), 2)
    emi = round(float(case.emi_amount or 0.0), 2)

    if overdue <= 0:
        return {
            "overdue_amount": 0.0,
            "settlement_floor_amount": 0.0,
            "max_discount_pct": 0,
            "options": [],
        }

    # Policy-driven max discount: 0% for early DPD, up to 15% (manager-approved) for 90+ DPD/NPA
    if case.dpd_days >= 90 or case.is_default:
        max_discount_pct = 15
    elif case.dpd_days >= 60:
        max_discount_pct = 8
    else:
        max_discount_pct = 0

    floor_amount = round(overdue * (1.0 - max_discount_pct / 100.0), 2)
    min_today = round(min(overdue, max(emi, overdue * 0.25)), 2)

    options = [
        {
            "id": "pay_full_overdue",
            "label": "Clear Full Overdue Today",
            "amount_today": overdue,
            "installments": 1,
            "requires_manager_approval": False,
            "description": f"Clears ₹{overdue:,.2f} overdue balance immediately; resets delinquency.",
        },
        {
            "id": "emi_plus_partial",
            "label": "Pay 1 EMI Now + Schedule Balance",
            "amount_today": min(overdue, emi) if emi > 0 else min_today,
            "installments": 2,
            "requires_manager_approval": False,
            "description": "Minimum acceptable upfront payment today to pause field escalation.",
        },
        {
            "id": "plan_3_installments",
            "label": "3-Part Structured Repayment Plan",
            "amount_today": round(overdue / 3.0, 2),
            "installments": 3,
            "requires_manager_approval": False,
            "description": f"3 equal instalments of ₹{overdue / 3.0:,.2f} (1st due today).",
        },
    ]

    if max_discount_pct > 0:
        options.append(
            {
                "id": "ots_floor_settlement",
                "label": f"One-Time Settlement Floor ({max_discount_pct}% max waiver)",
                "amount_today": floor_amount,
                "installments": 1,
                "requires_manager_approval": True,
                "description": (
                    f"Hard floor ₹{floor_amount:,.2f}. Any offer below {100 - max_discount_pct}% "
                    "is blocked deterministically by policy."
                ),
            }
        )

    return {
        "overdue_amount": overdue,
        "settlement_floor_amount": floor_amount,
        "max_discount_pct": max_discount_pct,
        "options": options,
    }
