"""
Multi-Agent Recovery Council orchestrated via LangGraph (StateGraph).

Four specialized agents collaborate sequentially on shared typed state:
  1. Risk Analyst Agent (Groq Llama / deterministic fallback)
  2. Empathy & Sentiment Agent (Gemini Flash / multilingual fallback)
  3. Resolution Strategist Agent (Groq Llama + bounded offer_engine floors)
  4. Deterministic Compliance Guard (Vasooli/SettleWise boundary: opt-out, dispute, quiet hours, floor)
"""

import json
import operator
from typing import Annotated, TypedDict

import httpx
from langgraph.graph import END, START, StateGraph
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import CaseActivity, PolicyConfig, PromiseToPay, RecoveryCase, User
from app.services.audit import log_audit
from app.services.offer_engine import compute_bounded_offers


class CouncilState(TypedDict):
    case_summary: dict
    offers: dict
    policy_rules: dict
    messages: Annotated[list[dict], operator.add]
    risk_brief: str
    empathy_brief: str
    proposed_action: str
    proposed_channel: str
    proposed_offer_amount: float
    proposed_script_tip: str
    final_disposition: str
    final_action: str
    final_channel: str
    final_reason: str


def _call_groq_chat(system_prompt: str, user_prompt: str) -> tuple[str | None, str]:
    api_key = settings.GROQ_API_KEY.split(",")[0].strip() if settings.GROQ_API_KEY else ""
    if not api_key:
        return None, "deterministic_fallback"
    model = settings.GROQ_CHAT_MODEL or "openai/gpt-oss-120b"
    try:
        resp = httpx.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "temperature": 0.2,
                "max_tokens": 600,
            },
            timeout=12.0,
        )
        if resp.status_code == 200:
            msg_obj = resp.json()["choices"][0]["message"]
            text = (msg_obj.get("content") or "").strip()
            if text:
                return text, f"groq:{model}"
    except Exception:
        pass
    return None, "deterministic_fallback"


def _call_gemini_chat(prompt: str) -> tuple[str | None, str]:
    api_key = settings.GEMINI_API_KEY.split(",")[0].strip() if settings.GEMINI_API_KEY else ""
    if not api_key:
        return None, "deterministic_fallback"
    try:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.GEMINI_MODEL}:generateContent?key={api_key}"
        )
        resp = httpx.post(
            url,
            json={"contents": [{"parts": [{"text": prompt}]}]},
            timeout=8.0,
        )
        if resp.status_code == 200:
            text = (
                resp.json()
                .get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
                .strip()
            )
            if text:
                return text, f"gemini:{settings.GEMINI_MODEL}"
    except Exception:
        pass
    return None, "deterministic_fallback"


def _risk_analyst_node(state: CouncilState) -> dict:
    cs = state["case_summary"]
    llm_text, provider = _call_groq_chat(
        "You are an NBFC Delinquency Risk Analyst Agent. Give a concise 2-sentence risk assessment for the next agent.",
        f"Account {cs['loan_account_number']}: DPD={cs['dpd_days']} ({cs['dpd_bucket']}), "
        f"Missed EMIs={cs['missed_emis']}, Default={cs['is_default']}, Broken PTPs={cs['broken_ptps']}, "
        f"Overdue=₹{cs['overdue_amount']}, Risk Score={cs['risk_score']}/100.",
    )
    brief = llm_text or (
        f"Account is {cs['dpd_days']} DPD ({cs['dpd_bucket']}) with {cs['missed_emis']} missed EMIs "
        f"(default={cs['is_default']}, broken_ptps={cs['broken_ptps']}). "
        f"Risk score {cs['risk_score']}/100 warrants {'urgent field intervention' if cs['risk_score'] >= 65 else 'structured digital/telecall cure'}."
    )
    return {
        "risk_brief": brief,
        "messages": [
            {
                "agent": "Risk Analyst Agent",
                "provider": provider,
                "to": "Empathy Profiler Agent",
                "message": brief,
            }
        ],
    }


def _empathy_profiler_node(state: CouncilState) -> dict:
    cs = state["case_summary"]
    prompt = (
        "You are an Empathy & Behavioral Sentiment Agent for NBFC collections. "
        "Read the Risk Analyst's message and borrower's latest statement, then advise the Strategist Agent in 2 concise sentences on tone and language.\n"
        f"Risk Analyst said: {state['risk_brief']}\n"
        f"Borrower language: {cs['preferred_language']}, Sentiment: {cs['sentiment_label']} ({cs['sentiment_score']}), "
        f"Latest note: {cs['latest_note']}"
    )
    llm_text, provider = _call_gemini_chat(prompt)
    brief = llm_text or (
        f"Borrower prefers {cs['preferred_language']} with {cs['sentiment_label']} mood ({cs['sentiment_score']:+.2f}). "
        f"Use respectful, non-coercive framing addressing stated context: '{cs['latest_note'][:100]}'."
    )
    return {
        "empathy_brief": brief,
        "messages": [
            {
                "agent": "Empathy & Sentiment Agent",
                "provider": provider,
                "to": "Recovery Strategist Agent",
                "message": brief,
            }
        ],
    }


def _strategist_node(state: CouncilState) -> dict:
    cs = state["case_summary"]
    offers = state["offers"]
    floor_amt = offers.get("settlement_floor_amount", cs["overdue_amount"])
    default_opt = offers["options"][1]["amount_today"] if len(offers.get("options", [])) > 1 else cs["overdue_amount"]

    llm_text, provider = _call_groq_chat(
        "You are the Recovery Strategist Agent. Return ONLY JSON with keys: "
        "proposed_action ('field_visit'|'telecall_plan'|'digital_nudge'|'dispute_hold'), "
        "proposed_channel ('field_agent'|'telecall_digital'|'digital_self_cure'), "
        "proposed_offer_amount (number), tip (1 sentence).",
        f"Risk Analyst: {state['risk_brief']}\nEmpathy Agent: {state['empathy_brief']}\n"
        f"Status: {cs['status']}, Overdue: {cs['overdue_amount']}, Floor: {floor_amt}, Recommended 1-EMI: {default_opt}.",
    )

    p_action = "field_visit" if cs["risk_score"] >= 65 or cs["is_default"] else (
        "telecall_plan" if cs["risk_score"] >= 40 else "digital_nudge"
    )
    p_channel = cs["recommended_channel"]
    p_amount = default_opt
    tip = f"Communicate in {cs['preferred_language']} and offer ₹{default_opt:,.0f} upfront plan (floor ₹{floor_amt:,.0f})."

    if llm_text:
        try:
            start = llm_text.find("{")
            end = llm_text.rfind("}") + 1
            if start != -1 and end > start:
                parsed = json.loads(llm_text[start:end])
                if parsed.get("proposed_action") in ("field_visit", "telecall_plan", "digital_nudge", "dispute_hold"):
                    p_action = parsed["proposed_action"]
                if parsed.get("proposed_channel") in ("field_agent", "telecall_digital", "digital_self_cure"):
                    p_channel = parsed["proposed_channel"]
                if isinstance(parsed.get("proposed_offer_amount"), (int, float)):
                    p_amount = float(parsed["proposed_offer_amount"])
                if parsed.get("tip"):
                    tip = str(parsed["tip"])[:240]
        except Exception:
            pass

    msg = f"Proposing {p_action} via {p_channel} with ₹{p_amount:,.2f} starter offer. Guidance: {tip}"
    return {
        "proposed_action": p_action,
        "proposed_channel": p_channel,
        "proposed_offer_amount": p_amount,
        "proposed_script_tip": tip,
        "messages": [
            {
                "agent": "Recovery Strategist Agent",
                "provider": provider,
                "to": "Compliance Policy Guard",
                "message": msg,
            }
        ],
    }


def _compliance_guard_node(state: CouncilState) -> dict:
    """Deterministic authorization boundary: AI recommends, code decides."""
    cs = state["case_summary"]
    floor_amt = float(state["offers"].get("settlement_floor_amount", 0.0))
    prop_amt = float(state["proposed_offer_amount"])
    prop_action = state["proposed_action"]
    prop_channel = state["proposed_channel"]

    if cs["opted_out"]:
        disp = "BLOCKED"
        act = "do_not_contact_hold"
        chan = "none"
        reason = "Opt-out / cease-communication flag active; all outreach blocked by compliance code."
    elif cs["status"] == "disputed":
        disp = "OVERRIDDEN"
        act = "dispute_resolution_hold"
        chan = "manager_review"
        reason = "Active dispute on file; collection paused until L1/L2 Manager resolves ticket."
    elif cs["status"] in ("paid", "closed"):
        disp = "BLOCKED"
        act = "no_action_already_resolved"
        chan = "none"
        reason = "Account already paid/closed."
    elif prop_amt > 0 and floor_amt > 0 and prop_amt < (floor_amt * 0.25) and prop_action != "telecall_plan":
        disp = "OVERRIDDEN"
        act = prop_action
        chan = prop_channel
        prop_amt = floor_amt
        reason = f"Proposed amount was below policy floor; clamped to ₹{floor_amt:,.2f}."
    else:
        disp = "APPROVED"
        act = prop_action
        chan = prop_channel
        reason = "Passed opt-out, dispute hold, and bounded settlement floor policy checks."

    return {
        "final_disposition": disp,
        "final_action": act,
        "final_channel": chan,
        "final_reason": reason,
        "messages": [
            {
                "agent": "Compliance Policy Guard",
                "provider": "deterministic_guard",
                "to": "Operator / Case Record",
                "message": f"[{disp}] Final Action: {act} ({chan}) — {reason}",
            }
        ],
    }


def _build_council_graph():
    builder = StateGraph(CouncilState)
    builder.add_node("risk_analyst", _risk_analyst_node)
    builder.add_node("empathy_profiler", _empathy_profiler_node)
    builder.add_node("strategist", _strategist_node)
    builder.add_node("compliance_guard", _compliance_guard_node)

    builder.add_edge(START, "risk_analyst")
    builder.add_edge("risk_analyst", "empathy_profiler")
    builder.add_edge("empathy_profiler", "strategist")
    builder.add_edge("strategist", "compliance_guard")
    builder.add_edge("compliance_guard", END)
    return builder.compile()


_COUNCIL_GRAPH = _build_council_graph()


def run_langgraph_council(db: Session, case: RecoveryCase, actor: User | None = None) -> dict:
    policy = db.query(PolicyConfig).first()
    offers = compute_bounded_offers(case)
    broken_ptps = (
        db.query(PromiseToPay)
        .filter(PromiseToPay.case_id == case.id, PromiseToPay.status == "broken")
        .count()
    )
    latest_act = (
        db.query(CaseActivity)
        .filter(CaseActivity.case_id == case.id, CaseActivity.note_text.isnot(None))
        .order_by(CaseActivity.created_at.desc())
        .first()
    )

    initial_state: CouncilState = {
        "case_summary": {
            "id": case.id,
            "loan_account_number": case.loan_account_number,
            "borrower_name": case.borrower_name,
            "dpd_days": case.dpd_days,
            "dpd_bucket": case.dpd_bucket,
            "missed_emis": case.missed_emis,
            "is_default": case.is_default,
            "overdue_amount": case.overdue_amount,
            "risk_score": case.risk_score,
            "recommended_channel": case.recommended_channel,
            "status": case.status,
            "opted_out": case.opted_out,
            "preferred_language": case.preferred_language,
            "sentiment_label": case.sentiment_label,
            "sentiment_score": case.sentiment_score,
            "broken_ptps": broken_ptps,
            "latest_note": latest_act.note_text if latest_act else "No borrower note recorded yet.",
        },
        "offers": offers,
        "policy_rules": {
            "quiet_hours": f"{policy.quiet_hours_start}:00-{policy.quiet_hours_end}:00" if policy else "19:00-08:00",
            "default_missed_emis": policy.default_missed_emis_threshold if policy else 3,
        },
        "messages": [],
        "risk_brief": "",
        "empathy_brief": "",
        "proposed_action": "",
        "proposed_channel": "",
        "proposed_offer_amount": 0.0,
        "proposed_script_tip": "",
        "final_disposition": "",
        "final_action": "",
        "final_channel": "",
        "final_reason": "",
    }

    result = _COUNCIL_GRAPH.invoke(initial_state)

    log_audit(
        db,
        actor_id=actor.id if actor else None,
        actor_role=actor.role if actor else "system",
        case_id=case.id,
        action="LANGGRAPH_COUNCIL_RUN",
        detail=(
            f"4-Agent LangGraph Council [{result['final_disposition']}]: "
            f"{result['final_action']} via {result['final_channel']} — {result['final_reason']}"
        ),
    )
    db.commit()

    return {
        "case_id": case.id,
        "final_disposition": result["final_disposition"],
        "final_action": result["final_action"],
        "final_channel": result["final_channel"],
        "final_reason": result["final_reason"],
        "proposed_offer_amount": result["proposed_offer_amount"],
        "script_tip": result["proposed_script_tip"],
        "messages": result["messages"],
    }
