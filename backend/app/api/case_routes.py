import csv
import io
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from app.core.security import encrypt_pii, get_current_user, require_roles
from app.db import get_db
from app.models import (
    CaseActivity,
    DisputeTicket,
    NudgeLog,
    PaymentRecord,
    PolicyConfig,
    PromiseToPay,
    RecoveryCase,
    User,
)
from app.schemas import (
    AssignCaseRequest,
    CaseCreateRequest,
    DisputeCreateRequest,
    DisputeResolveRequest,
    NoteAndActivityRequest,
    NudgeRequest,
    PaymentInitiateRequest,
    SyncBatchRequest,
)
from app.services.allocation import auto_allocate_cases
from app.services.audit import log_audit
from app.services.langgraph_council import run_langgraph_council
from app.services.nlp_stt import analyze_borrower_statement
from app.services.nudges import send_digital_nudge
from app.services.offer_engine import compute_bounded_offers
from app.services.payments import initiate_payment
from app.services.scoring import score_and_route_case
from app.services.serializer import (
    serialize_activity,
    serialize_case,
    serialize_dispute,
    serialize_nudge,
    serialize_payment,
    serialize_ptp,
)

router = APIRouter(prefix="/api/cases", tags=["Cases"])


def _get_policy(db: Session) -> PolicyConfig:
    policy = db.query(PolicyConfig).first()
    if not policy:
        policy = PolicyConfig(id=1)
        db.add(policy)
        db.commit()
        db.refresh(policy)
    return policy


def _ensure_case_access(case: RecoveryCase, user: User) -> None:
    if user.role == "agent" and case.assigned_agent_id != user.id:
        raise HTTPException(
            status_code=403,
            detail="Least-privilege RBAC: agents can only access cases assigned to them.",
        )


@router.get("")
def list_cases(
    status: Optional[str] = None,
    risk_tier: Optional[str] = None,
    channel: Optional[str] = None,
    dpd_bucket: Optional[str] = None,
    state: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(RecoveryCase).filter(RecoveryCase.status != "archived")

    if current_user.role == "agent":
        query = query.filter(RecoveryCase.assigned_agent_id == current_user.id)

    if status:
        query = query.filter(RecoveryCase.status == status)
    if risk_tier:
        query = query.filter(RecoveryCase.risk_tier == risk_tier)
    if channel:
        query = query.filter(RecoveryCase.recommended_channel == channel)
    if dpd_bucket:
        query = query.filter(RecoveryCase.dpd_bucket == dpd_bucket)
    if state:
        query = query.filter(RecoveryCase.state == state)

    cases = query.order_by(RecoveryCase.risk_score.desc(), RecoveryCase.dpd_days.desc()).all()
    if search:
        s = search.strip().lower()
        cases = [
            c
            for c in cases
            if s in c.borrower_name.lower()
            or s in c.loan_account_number.lower()
            or s in c.city.lower()
            or s in c.pin_code.lower()
        ]
    return [serialize_case(c, current_user.role) for c in cases]


@router.post("", status_code=201)
def create_case(
    payload: CaseCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["l1_manager", "l2_manager"])),
):
    acc = payload.loan_account_number.strip().upper()
    existing = db.query(RecoveryCase).filter(RecoveryCase.loan_account_number == acc).first()
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"Duplicate prevented: case already exists for account {acc}",
        )

    policy = _get_policy(db)
    case = RecoveryCase(
        loan_account_number=acc,
        borrower_name=payload.borrower_name.strip(),
        phone_encrypted=encrypt_pii(payload.phone.strip()),
        email_encrypted=encrypt_pii(payload.email.strip()) if payload.email else None,
        address_encrypted=encrypt_pii(payload.address.strip()) if payload.address else None,
        city=payload.city.strip(),
        state=payload.state.strip(),
        pin_code=payload.pin_code.strip(),
        preferred_language=payload.preferred_language,
        emi_amount=payload.emi_amount,
        principal_outstanding=payload.principal_outstanding,
        overdue_amount=payload.overdue_amount,
        dpd_days=payload.dpd_days,
        dpd_bucket="1-30",
        missed_emis=payload.missed_emis,
        due_date=payload.due_date,
    )
    db.add(case)
    db.flush()
    score_and_route_case(db, case, policy)
    log_audit(
        db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        case_id=case.id,
        action="CASE_CREATED",
        detail=f"Ingested account {acc} ({case.city}, {case.state}) with risk {case.risk_score}",
    )
    db.commit()
    db.refresh(case)
    return serialize_case(case, current_user.role)


@router.post("/import")
async def import_cases_csv(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["l1_manager", "l2_manager"])),
):
    """
    Bulk CSV intake — creates exactly one case per loan_account_number (no duplicates).
    Existing accounts are updated in-place rather than duplicated.
    """
    raw = (await file.read()).decode("utf-8", errors="replace")
    reader = csv.DictReader(io.StringIO(raw))
    policy = _get_policy(db)

    created, updated, skipped = 0, 0, 0
    errors: list[str] = []
    seen_in_file: set[str] = set()

    for idx, row in enumerate(reader, start=2):
        acc = (row.get("loan_account_number") or "").strip().upper()
        if not acc:
            skipped += 1
            errors.append(f"Row {idx}: missing loan_account_number")
            continue
        if acc in seen_in_file:
            skipped += 1
            errors.append(f"Row {idx}: duplicate account {acc} inside file skipped")
            continue
        seen_in_file.add(acc)

        try:
            dpd = int(row.get("dpd_days") or 0)
            missed = int(row.get("missed_emis") or 1)
            emi = float(row.get("emi_amount") or 5000)
            prin = float(row.get("principal_outstanding") or emi * 10)
            overdue = float(row.get("overdue_amount") or emi * max(1, missed))
        except ValueError as exc:
            skipped += 1
            errors.append(f"Row {idx}: invalid numeric value ({exc})")
            continue

        existing = db.query(RecoveryCase).filter(RecoveryCase.loan_account_number == acc).first()
        if existing:
            existing.dpd_days = dpd
            existing.missed_emis = missed
            existing.overdue_amount = overdue
            existing.principal_outstanding = prin
            score_and_route_case(db, existing, policy)
            updated += 1
        else:
            case = RecoveryCase(
                loan_account_number=acc,
                borrower_name=(row.get("borrower_name") or "Borrower").strip(),
                phone_encrypted=encrypt_pii((row.get("phone") or "+919800000000").strip()),
                email_encrypted=encrypt_pii((row.get("email") or "").strip()) if row.get("email") else None,
                address_encrypted=encrypt_pii((row.get("address") or "").strip()) if row.get("address") else None,
                city=(row.get("city") or "Mumbai").strip(),
                state=(row.get("state") or "Maharashtra").strip(),
                pin_code=(row.get("pin_code") or "400001").strip(),
                preferred_language=(row.get("preferred_language") or "en-IN").strip(),
                emi_amount=emi,
                principal_outstanding=prin,
                overdue_amount=overdue,
                dpd_days=dpd,
                dpd_bucket="1-30",
                missed_emis=missed,
            )
            db.add(case)
            db.flush()
            score_and_route_case(db, case, policy)
            created += 1

    log_audit(
        db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="CSV_IMPORT",
        detail=f"Imported {file.filename}: created={created}, updated={updated}, skipped_duplicates={skipped}",
    )
    db.commit()
    return {"created": created, "updated": updated, "skipped": skipped, "errors": errors[:15]}


@router.post("/auto-allocate")
def trigger_auto_allocation(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["l1_manager", "l2_manager"])),
):
    allocated = auto_allocate_cases(db, actor=current_user)
    return {"allocated_count": len(allocated), "allocations": allocated}


@router.get("/{case_id}")
def get_case_detail(
    case_id: str,
    reveal_pii: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)

    if reveal_pii:
        if current_user.role == "executive":
            raise HTTPException(status_code=403, detail="Executives only see masked customer PII")
        log_audit(
            db,
            actor_id=current_user.id,
            actor_role=current_user.role,
            case_id=case.id,
            action="PII_REVEALED",
            detail=f"{current_user.full_name} revealed masked contact details for operational action",
        )
        db.commit()

    activities = (
        db.query(CaseActivity)
        .filter(CaseActivity.case_id == case.id)
        .order_by(CaseActivity.created_at.desc())
        .all()
    )
    ptps = (
        db.query(PromiseToPay)
        .filter(PromiseToPay.case_id == case.id)
        .order_by(PromiseToPay.created_at.desc())
        .all()
    )
    payments = (
        db.query(PaymentRecord)
        .filter(PaymentRecord.case_id == case.id)
        .order_by(PaymentRecord.created_at.desc())
        .all()
    )
    disputes = (
        db.query(DisputeTicket)
        .filter(DisputeTicket.case_id == case.id)
        .order_by(DisputeTicket.created_at.desc())
        .all()
    )
    nudges = (
        db.query(NudgeLog)
        .filter(NudgeLog.case_id == case.id)
        .order_by(NudgeLog.created_at.desc())
        .all()
    )

    return {
        "case": serialize_case(case, current_user.role, reveal_pii=reveal_pii),
        "activities": [serialize_activity(a) for a in activities],
        "promises": [serialize_ptp(p) for p in ptps],
        "payments": [serialize_payment(p) for p in payments],
        "disputes": [serialize_dispute(d) for d in disputes],
        "nudges": [serialize_nudge(n) for n in nudges],
    }


@router.post("/{case_id}/assign")
def assign_case(
    case_id: str,
    payload: AssignCaseRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["l1_manager", "l2_manager"])),
):
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    agent = db.query(User).filter(User.id == payload.agent_id, User.role == "agent").first()
    if not agent:
        raise HTTPException(status_code=404, detail="Target agent not found")

    old_agent = case.assigned_agent_id
    case.assigned_agent_id = agent.id
    case.allocation_reason = payload.reason or f"Reassigned by {current_user.full_name}"
    case.assigned_at = datetime.now(timezone.utc)
    log_audit(
        db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        case_id=case.id,
        action="CASE_REASSIGNED",
        detail=f"Assigned to {agent.full_name}: {case.allocation_reason}",
        old_value=old_agent,
        new_value=agent.id,
    )
    db.commit()
    db.refresh(case)
    return serialize_case(case, current_user.role)


def _record_activity_internal(
    db: Session,
    *,
    case: RecoveryCase,
    actor: User,
    payload: NoteAndActivityRequest,
) -> dict:
    if payload.client_event_id:
        existing = (
            db.query(CaseActivity)
            .filter(CaseActivity.client_event_id == payload.client_event_id)
            .first()
        )
        if existing:
            return {"duplicate": True, "activity": serialize_activity(existing)}

    policy = _get_policy(db)
    analysis = analyze_borrower_statement(payload.note_text, payload.note_language)
    now_utc = datetime.now(timezone.utc)

    act = CaseActivity(
        case_id=case.id,
        actor_id=actor.id,
        activity_type=payload.activity_type,
        channel=payload.channel or ("field" if payload.activity_type == "visit" else "phone"),
        outcome=payload.outcome or "logged",
        note_text=payload.note_text,
        note_language=payload.note_language,
        capture_mode=payload.capture_mode,
        sentiment_label=analysis["sentiment_label"],
        sentiment_score=analysis["sentiment_score"],
        extracted_reason=analysis["extracted_reason"],
        latitude=payload.latitude,
        longitude=payload.longitude,
        gps_accuracy_m=payload.gps_accuracy_m,
        location_label=payload.location_label,
        checked_in_at=(payload.captured_at or now_utc) if payload.activity_type == "visit" else None,
        client_event_id=payload.client_event_id,
        is_offline_captured=payload.is_offline_captured,
        synced_at=now_utc if payload.is_offline_captured else None,
        created_at=payload.captured_at or now_utc,
    )
    db.add(act)

    # Update case sentiment from latest borrower statement
    case.sentiment_label = analysis["sentiment_label"]
    case.sentiment_score = analysis["sentiment_score"]

    # Optional Promise-to-Pay captured during interaction
    if payload.ptp_amount and payload.ptp_date:
        ptp = PromiseToPay(
            case_id=case.id,
            created_by=actor.id,
            promised_amount=payload.ptp_amount,
            promised_date=payload.ptp_date,
            status="active",
            notes=payload.note_text,
        )
        db.add(ptp)
        if case.status not in ("paid", "closed"):
            case.status = "promise_to_pay"

    # Optional Dispute raised
    if payload.outcome == "dispute" or payload.dispute_category:
        cat = payload.dispute_category or "billing_mismatch"
        owner_role = "l2_manager" if cat in ("fraud", "harassment", "already_paid") else "l1_manager"
        db.add(
            DisputeTicket(
                case_id=case.id,
                raised_by=actor.id,
                category=cat,
                description=payload.note_text,
                owner_role=owner_role,
                status="open",
            )
        )
        case.status = "disputed"

    score_and_route_case(db, case, policy)
    log_audit(
        db,
        actor_id=actor.id,
        actor_role=actor.role,
        case_id=case.id,
        action=f"ACTIVITY_{payload.activity_type.upper()}",
        detail=(
            f"Captured {payload.capture_mode} note ({payload.note_language}, sentiment={analysis['sentiment_label']})"
            + (f" with GPS ({payload.latitude:.4f}, {payload.longitude:.4f})" if payload.latitude and payload.longitude else "")
            + (" [offline-synced]" if payload.is_offline_captured else "")
        ),
    )
    db.commit()
    db.refresh(act)
    return {"duplicate": False, "activity": serialize_activity(act)}


@router.post("/{case_id}/activities")
def log_case_activity(
    case_id: str,
    payload: NoteAndActivityRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)
    return _record_activity_internal(db, case=case, actor=current_user, payload=payload)


@router.post("/sync/batch")
def sync_offline_batch(
    payload: SyncBatchRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Safely synchronize offline-captured field visits, notes, PTPs, and on-spot payment intents.
    Deduplicates by client_event_id so weak connectivity retries never create duplicate records.
    """
    synced = []
    skipped = 0
    for ev in payload.events:
        case_id = ev.get("case_id")
        case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
        if not case:
            skipped += 1
            continue
        if current_user.role == "agent" and case.assigned_agent_id != current_user.id:
            skipped += 1
            continue

        req = NoteAndActivityRequest(
            activity_type=ev.get("activity_type", "visit"),
            channel=ev.get("channel"),
            outcome=ev.get("outcome"),
            note_text=ev.get("note_text", "Offline field sync"),
            note_language=ev.get("note_language", "en-IN"),
            capture_mode=ev.get("capture_mode", "typed"),
            latitude=ev.get("latitude"),
            longitude=ev.get("longitude"),
            gps_accuracy_m=ev.get("gps_accuracy_m"),
            location_label=ev.get("location_label"),
            ptp_amount=ev.get("ptp_amount"),
            ptp_date=ev.get("ptp_date"),
            dispute_category=ev.get("dispute_category"),
            client_event_id=ev.get("client_event_id"),
            is_offline_captured=True,
            captured_at=ev.get("captured_at"),
        )
        res = _record_activity_internal(db, case=case, actor=current_user, payload=req)
        synced.append({"case_id": case.id, **res})

    return {"synced_count": len(synced), "skipped_count": skipped, "results": synced}


@router.post("/{case_id}/nudge")
def dispatch_nudge(
    case_id: str,
    payload: NudgeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)
    policy = _get_policy(db)

    payment_link = None
    if payload.include_payment_link:
        payment = initiate_payment(
            db,
            case=case,
            mode="payment_link",
            amount=case.overdue_amount or case.emi_amount,
            actor=current_user,
        )
        payment_link = f"/pay/{payment.payment_token}"

    nudge = send_digital_nudge(
        db,
        case=case,
        policy=policy,
        channel=payload.channel,
        actor=current_user,
        payment_link=payment_link,
        custom_message=payload.custom_message,
        bypass_quiet_hours_for_test=payload.bypass_quiet_hours_for_test,
    )
    return serialize_nudge(nudge)


@router.post("/{case_id}/payments")
def create_case_payment(
    case_id: str,
    payload: PaymentInitiateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)
    payment = initiate_payment(
        db,
        case=case,
        mode=payload.mode,
        amount=payload.amount,
        actor=current_user,
        idempotency_key=payload.idempotency_key,
    )
    return {
        "payment": serialize_payment(payment),
        "checkout_url": f"/pay/{payment.payment_token}",
        "note": "Case remains pending until payment gateway webhook confirms.",
    }


@router.post("/{case_id}/disputes")
def create_dispute(
    case_id: str,
    payload: DisputeCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)

    owner_role = "l2_manager" if payload.category in ("fraud", "harassment", "already_paid") else "l1_manager"
    ticket = DisputeTicket(
        case_id=case.id,
        raised_by=current_user.id,
        category=payload.category,
        description=payload.description,
        owner_role=owner_role,
        status="open",
    )
    case.status = "disputed"
    score_and_route_case(db, case, _get_policy(db))
    db.add(ticket)
    log_audit(
        db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        case_id=case.id,
        action="DISPUTE_ROUTED",
        detail=f"Dispute ({payload.category}) routed to {owner_role}: {payload.description}",
    )
    db.commit()
    db.refresh(ticket)
    return serialize_dispute(ticket)


@router.get("/{case_id}/offers")
def get_case_offers(
    case_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)
    return compute_bounded_offers(case)


@router.post("/{case_id}/ai-council")
def invoke_ai_council(
    case_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)
    return run_langgraph_council(db, case, actor=current_user)


@router.get("/{case_id}/dossier", response_class=HTMLResponse)
def case_audit_dossier(
    case_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Printable / exportable Case Audit & Recovery Dossier (adapted from DCA Management Platform)."""
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)
    view = serialize_case(case, current_user.role, reveal_pii=False)
    acts = (
        db.query(CaseActivity)
        .filter(CaseActivity.case_id == case.id)
        .order_by(CaseActivity.created_at.desc())
        .all()
    )
    pays = (
        db.query(PaymentRecord)
        .filter(PaymentRecord.case_id == case.id)
        .order_by(PaymentRecord.created_at.desc())
        .all()
    )
    act_rows = "".join(
        f"<tr><td>{a.created_at.strftime('%Y-%m-%d %H:%M') if a.created_at else ''}</td>"
        f"<td><strong>{a.activity_type.upper()}</strong></td>"
        f"<td>{a.note_language or '—'} ({a.capture_mode})</td>"
        f"<td>{a.note_text or '—'}</td>"
        f"<td>{f'{a.latitude}, {a.longitude}' if a.latitude and a.longitude else '—'}</td></tr>"
        for a in acts
    )
    pay_rows = "".join(
        f"<tr><td>{p.receipt_number or 'Pending'}</td><td>{p.mode}</td><td>₹{p.amount:,.2f}</td><td>{p.status}</td></tr>"
        for p in pays
    ) or "<tr><td colspan='4'>No payments recorded yet.</td></tr>"
    reasons_html = "".join(f"<li>{r}</li>" for r in view["risk_reasons"])

    return f"""<!doctype html><html><head><meta charset="utf-8"><title>RecoverIQ Dossier {view['loan_account_number']}</title>
<style>
  body{{font-family:Inter,Arial,sans-serif;background:#f6f4ee;color:#0f172a;padding:24px;max-width:920px;margin:auto}}
  .box{{background:#fff;border:2px solid #0f172a;border-radius:12px;padding:20px;box-shadow:4px 4px 0 #0f172a;margin-bottom:18px}}
  h1,h2{{margin:0 0 8px}} table{{width:100%;border-collapse:collapse;font-size:12px}}
  th,td{{border:1px solid #0f172a;padding:8px;text-align:left}} th{{background:#fde047}}
  .btn{{padding:10px 16px;border:2px solid #0f172a;background:#bef264;font-weight:800;border-radius:8px;cursor:pointer;box-shadow:3px 3px 0 #0f172a}}
  @media print{{.btn{{display:none}} body{{background:#fff}}}}
</style></head><body>
<div class="box" style="display:flex;justify-content:space-between;align-items:center">
  <div><h1>RecoverIQ — Case Audit Dossier</h1><div>Account: <strong>{view['loan_account_number']}</strong> · Borrower: <strong>{view['borrower_name']}</strong> ({view['city']}, {view['state']} {view['pin_code']})</div></div>
  <button class="btn" onclick="window.print()">Print / Save PDF</button>
</div>
<div class="box"><h2>Risk &amp; Channel Summary</h2>
  <p>Status: <strong>{view['status']}</strong> · Risk Score: <strong>{view['risk_score']}/100 ({view['risk_tier'].upper()})</strong> · Channel: <strong>{view['recommended_channel']}</strong> · Overdue: <strong>₹{view['overdue_amount']:,.2f}</strong> · Paid: <strong>₹{view['total_paid']:,.2f}</strong></p>
  <ul>{reasons_html}</ul>
</div>
<div class="box"><h2>Gateway Payment Ledger</h2><table><thead><tr><th>Receipt</th><th>Mode</th><th>Amount</th><th>Status</th></tr></thead><tbody>{pay_rows}</tbody></table></div>
<div class="box"><h2>Interaction, Voice Note &amp; GPS Trail</h2><table><thead><tr><th>Timestamp</th><th>Type</th><th>Language / Mode</th><th>Statement / Note</th><th>GPS</th></tr></thead><tbody>{act_rows}</tbody></table></div>
</body></html>"""


@router.post("/disputes/{dispute_id}/resolve")
def resolve_dispute(
    dispute_id: str,
    payload: DisputeResolveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(["l1_manager", "l2_manager"])),
):
    ticket = db.query(DisputeTicket).filter(DisputeTicket.id == dispute_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Dispute not found")
    if ticket.owner_role == "l2_manager" and current_user.role != "l2_manager":
        raise HTTPException(status_code=403, detail="Only Level-2 Manager can resolve L2 disputes")

    ticket.status = payload.status
    ticket.resolution_notes = payload.resolution_notes
    ticket.owner_user_id = current_user.id
    if payload.status == "resolved":
        ticket.resolved_at = datetime.now(timezone.utc)
        case = db.query(RecoveryCase).filter(RecoveryCase.id == ticket.case_id).first()
        if case and case.status == "disputed":
            case.status = "active"
            score_and_route_case(db, case, _get_policy(db))

    log_audit(
        db,
        actor_id=current_user.id,
        actor_role=current_user.role,
        case_id=ticket.case_id,
        action="DISPUTE_UPDATED",
        detail=f"Dispute marked {payload.status}: {payload.resolution_notes}",
    )
    db.commit()
    db.refresh(ticket)
    return serialize_dispute(ticket)


@router.get("/{case_id}/offers")
def get_case_offers(
    case_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)
    return compute_bounded_offers(case)


@router.post("/{case_id}/ai-council")
def invoke_ai_council(
    case_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)
    return run_langgraph_council(db, case, actor=current_user)


@router.get("/{case_id}/dossier", response_class=HTMLResponse)
def case_audit_dossier(
    case_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Printable / exportable Case Audit & Recovery Dossier (adapted from DCA Management Platform)."""
    case = db.query(RecoveryCase).filter(RecoveryCase.id == case_id).first()
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    _ensure_case_access(case, current_user)
    view = serialize_case(case, current_user.role, reveal_pii=False)
    acts = (
        db.query(CaseActivity)
        .filter(CaseActivity.case_id == case.id)
        .order_by(CaseActivity.created_at.desc())
        .all()
    )
    pays = (
        db.query(PaymentRecord)
        .filter(PaymentRecord.case_id == case.id)
        .order_by(PaymentRecord.created_at.desc())
        .all()
    )
    act_rows = "".join(
        f"<tr><td>{a.created_at.strftime('%Y-%m-%d %H:%M') if a.created_at else ''}</td>"
        f"<td><strong>{a.activity_type.upper()}</strong></td>"
        f"<td>{a.note_language or '—'} ({a.capture_mode})</td>"
        f"<td>{a.note_text or '—'}</td>"
        f"<td>{f'{a.latitude}, {a.longitude}' if a.latitude and a.longitude else '—'}</td></tr>"
        for a in acts
    )
    pay_rows = "".join(
        f"<tr><td>{p.receipt_number or 'Pending'}</td><td>{p.mode}</td><td>₹{p.amount:,.2f}</td><td>{p.status}</td></tr>"
        for p in pays
    ) or "<tr><td colspan='4'>No payments recorded yet.</td></tr>"
    reasons_html = "".join(f"<li>{r}</li>" for r in view["risk_reasons"])

    return f"""<!doctype html><html><head><meta charset="utf-8"><title>RecoverIQ Dossier {view['loan_account_number']}</title>
<style>
  body{{font-family:Inter,Arial,sans-serif;background:#f6f4ee;color:#0f172a;padding:24px;max-width:920px;margin:auto}}
  .box{{background:#fff;border:2px solid #0f172a;border-radius:12px;padding:20px;box-shadow:4px 4px 0 #0f172a;margin-bottom:18px}}
  h1,h2{{margin:0 0 8px}} table{{width:100%;border-collapse:collapse;font-size:12px}}
  th,td{{border:1px solid #0f172a;padding:8px;text-align:left}} th{{background:#fde047}}
  .btn{{padding:10px 16px;border:2px solid #0f172a;background:#bef264;font-weight:800;border-radius:8px;cursor:pointer;box-shadow:3px 3px 0 #0f172a}}
  @media print{{.btn{{display:none}} body{{background:#fff}}}}
</style></head><body>
<div class="box" style="display:flex;justify-content:space-between;align-items:center">
  <div><h1>RecoverIQ — Case Audit Dossier</h1><div>Account: <strong>{view['loan_account_number']}</strong> · Borrower: <strong>{view['borrower_name']}</strong> ({view['city']}, {view['state']} {view['pin_code']})</div></div>
  <button class="btn" onclick="window.print()">Print / Save PDF</button>
</div>
<div class="box"><h2>Risk &amp; Channel Summary</h2>
  <p>Status: <strong>{view['status']}</strong> · Risk Score: <strong>{view['risk_score']}/100 ({view['risk_tier'].upper()})</strong> · Channel: <strong>{view['recommended_channel']}</strong> · Overdue: <strong>₹{view['overdue_amount']:,.2f}</strong> · Paid: <strong>₹{view['total_paid']:,.2f}</strong></p>
  <ul>{reasons_html}</ul>
</div>
<div class="box"><h2>Gateway Payment Ledger</h2><table><thead><tr><th>Receipt</th><th>Mode</th><th>Amount</th><th>Status</th></tr></thead><tbody>{pay_rows}</tbody></table></div>
<div class="box"><h2>Interaction, Voice Note &amp; GPS Trail</h2><table><thead><tr><th>Timestamp</th><th>Type</th><th>Language / Mode</th><th>Statement / Note</th><th>GPS</th></tr></thead><tbody>{act_rows}</tbody></table></div>
</body></html>"""
