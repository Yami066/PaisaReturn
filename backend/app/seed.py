import json
from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.security import encrypt_pii, hash_password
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
from app.services.allocation import auto_allocate_cases
from app.services.audit import log_audit
from app.services.learning import generate_learning_proposal
from app.services.nlp_stt import analyze_borrower_statement
from app.services.scoring import score_and_route_case


def seed_database(db: Session) -> None:
    if db.query(User).count() > 0:
        return

    now = datetime.now(timezone.utc)
    today = date.today()

    # 1. Policy Config
    policy = PolicyConfig(
        id=1,
        default_missed_emis_threshold=3,
        high_risk_threshold=65.0,
        medium_risk_threshold=40.0,
        quiet_hours_start=19,
        quiet_hours_end=8,
        max_nudges_per_day=2,
        max_nudges_per_week=5,
        data_retention_days=365,
        updated_by="system_seed",
    )
    db.add(policy)
    db.flush()

    # 2. Users across all 4 RBAC roles
    demo_pw = hash_password("Recover@123")
    users = [
        User(
            email="agent1@recoveriq.in",
            hashed_password=demo_pw,
            full_name="Ravi Kulkarni",
            role="agent",
            agent_type="field",
            assigned_pincodes=json.dumps(["400001", "400050", "400070", "411001", "411014"]),
            city="Mumbai",
            state="Maharashtra",
            max_capacity=15,
            performance_score=88.5,
        ),
        User(
            email="agent2@recoveriq.in",
            hashed_password=demo_pw,
            full_name="Karthik Gowda",
            role="agent",
            agent_type="field",
            assigned_pincodes=json.dumps(["560001", "560034", "560100", "570001", "600001", "682001"]),
            city="Bengaluru",
            state="Karnataka",
            max_capacity=15,
            performance_score=84.0,
        ),
        User(
            email="agent3@recoveriq.in",
            hashed_password=demo_pw,
            full_name="Meera Chauhan",
            role="agent",
            agent_type="field",
            assigned_pincodes=json.dumps(["110001", "110019", "122001", "201301", "380001", "141001"]),
            city="New Delhi",
            state="Delhi",
            max_capacity=15,
            performance_score=81.0,
        ),
        User(
            email="telecaller1@recoveriq.in",
            hashed_password=demo_pw,
            full_name="Sunita Verma",
            role="agent",
            agent_type="telecaller",
            assigned_pincodes=json.dumps(["500001", "500081", "600028", "400001", "560001"]),
            city="Hyderabad",
            state="Telangana",
            max_capacity=25,
            performance_score=86.0,
        ),
        User(
            email="l1@recoveriq.in",
            hashed_password=demo_pw,
            full_name="Priya Nair",
            role="l1_manager",
            agent_type="supervisor",
            city="Mumbai",
            state="Maharashtra",
            max_capacity=50,
            performance_score=92.0,
        ),
        User(
            email="l2@recoveriq.in",
            hashed_password=demo_pw,
            full_name="Vikram Deshmukh",
            role="l2_manager",
            agent_type="supervisor",
            city="Mumbai",
            state="Maharashtra",
            max_capacity=50,
            performance_score=95.0,
        ),
        User(
            email="exec@recoveriq.in",
            hashed_password=demo_pw,
            full_name="Ananya Iyer",
            role="executive",
            agent_type="supervisor",
            city="Bengaluru",
            state="Karnataka",
            max_capacity=100,
            performance_score=96.0,
        ),
    ]
    db.add_all(users)
    db.flush()

    agent1, agent2, agent3, tele1, l1_mgr, l2_mgr, exec_u = users

    # 3. Realistic 20 Indian NBFC overdue accounts across 8 states & 12 cities
    seed_accounts = [
        ("LN-NBFC-1001", "Arvind Mehta", "+919820112201", "arvind.m@example.in", "Andheri East, Mumbai", "Mumbai", "Maharashtra", "400050", "hi-IN", 12500, 185000, 50000, 96, 4, "active", "Naukri chali gayi thi pichle mahine, abhi naya kaam shuru kiya hai, mushkil hai poora dena", "voice_stt", 19.1136, 72.8697),
        ("LN-NBFC-1002", "Sneha Joshi", "+919820112202", "sneha.j@example.in", "Kothrud, Pune", "Pune", "Maharashtra", "411001", "mr-IN", 8400, 92000, 16800, 38, 2, "promise_to_pay", "Salary will be credited on Friday, I will pay via UPI link definitely", "voice_stt", 18.5074, 73.8077),
        ("LN-NBFC-1003", "Ramesh Patil", "+919820112203", "ramesh.p@example.in", "Kurla West, Mumbai", "Mumbai", "Maharashtra", "400070", "mr-IN", 15000, 260000, 75000, 112, 5, "broken_promise", "Hospital expenses exhausted savings, cannot pay full EMI right now", "voice_stt", 19.0728, 72.8826),
        ("LN-NBFC-1004", "Kavya Krishnan", "+919845112204", "kavya.k@example.in", "Koramangala, Bengaluru", "Bengaluru", "Karnataka", "560034", "kn-IN", 9200, 115000, 9200, 14, 1, "active", "Missed auto-debit due to bank maintenance, will clear by tomorrow via link", "typed", 12.9352, 77.6245),
        ("LN-NBFC-1005", "Suresh Gowda", "+919845112205", "suresh.g@example.in", "Electronic City, Bengaluru", "Bengaluru", "Karnataka", "560100", "kn-IN", 11000, 198000, 33000, 74, 3, "active", "Business cashflow delayed from client, requesting 7 days time to arrange", "voice_stt", 12.8452, 77.6602),
        ("LN-NBFC-1006", "Deepak Rao", "+919845112206", "deepak.r@example.in", "Vijayanagar, Mysuru", "Mysuru", "Karnataka", "570001", "kn-IN", 6800, 68000, 6800, 19, 1, "paid", "Paid full overdue amount via UPI link immediately", "typed", 12.2958, 76.6394),
        ("LN-NBFC-1007", "Lakshmi Narayanan", "+919840112207", "lakshmi.n@example.in", "T. Nagar, Chennai", "Chennai", "Tamil Nadu", "600001", "ta-IN", 14200, 224000, 42600, 68, 3, "active", "Medical emergency in family, willing to pay 50% this week", "voice_stt", 13.0418, 80.2341),
        ("LN-NBFC-1008", "Karthikeyan S", "+919840112208", "karthik.s@example.in", "Mylapore, Chennai", "Chennai", "Tamil Nadu", "600028", "ta-IN", 7500, 54000, 7500, 12, 1, "paid", "Confirmed payment via digital link, happy with reminder", "typed", 13.0339, 80.2619),
        ("LN-NBFC-1009", "Srinivasulu Reddy", "+919849112209", "srini.r@example.in", "HITEC City, Hyderabad", "Hyderabad", "Telangana", "500081", "te-IN", 18500, 310000, 55500, 82, 3, "promise_to_pay", "Pay chestanu Friday ki salary vachina tarvata", "voice_stt", 17.4435, 78.3772),
        ("LN-NBFC-1010", "Anitha Kumari", "+919849112210", "anitha.k@example.in", "Abids, Hyderabad", "Hyderabad", "Telangana", "500001", "te-IN", 5900, 48000, 11800, 27, 2, "active", "Already paid last week at branch counter, billing mismatch", "typed", 17.3910, 78.4744),
        ("LN-NBFC-1011", "Rajeshwari Devi", "+919811112211", "rajeshwari.d@example.in", "Connaught Place, New Delhi", "New Delhi", "Delhi", "110001", "hi-IN", 22000, 410000, 88000, 105, 4, "active", "Nahi dunga abhi, dukaan band hai aur court notice mat bhejo", "voice_stt", 28.6315, 77.2167),
        ("LN-NBFC-1012", "Mohit Malhotra", "+919811112212", "mohit.m@example.in", "Kalkaji, New Delhi", "New Delhi", "Delhi", "110019", "hi-IN", 9500, 120000, 19000, 41, 2, "active", "Salary delayed by 5 days, will transfer via NEFT on Monday", "typed", 28.5494, 77.2591),
        ("LN-NBFC-1013", "Pooja Agarwal", "+919811112213", "pooja.a@example.in", "DLF Phase 3, Gurugram", "Gurugram", "Haryana", "122001", "hi-IN", 13000, 145000, 13000, 11, 1, "paid", "Paid promptly after WhatsApp link reminder", "typed", 28.4945, 77.0942),
        ("LN-NBFC-1014", "Vivek Tiwari", "+919811112214", "vivek.t@example.in", "Sector 18, Noida", "Noida", "Uttar Pradesh", "201301", "hi-IN", 16400, 290000, 65600, 91, 4, "disputed", "Wrong penalty charged on statement, dispute raised", "typed", 28.5708, 77.3261),
        ("LN-NBFC-1015", "Jignesh Patel", "+919825112215", "jignesh.p@example.in", "Navrangpura, Ahmedabad", "Ahmedabad", "Gujarat", "380001", "gu-IN", 10800, 175000, 32400, 58, 3, "active", "Textile payment stuck, will arrange 15000 by Tuesday", "voice_stt", 23.0365, 72.5611),
        ("LN-NBFC-1016", "Bhavna Shah", "+919825112216", "bhavna.s@example.in", "Adajan, Surat", "Surat", "Gujarat", "395009", "gu-IN", 7200, 64000, 7200, 16, 1, "active", "Forgot due date, ready to pay today via UPI", "typed", 21.1959, 72.7933),
        ("LN-NBFC-1017", "Harpreet Gill", "+919814112217", "harpreet.g@example.in", "Model Town, Ludhiana", "Ludhiana", "Punjab", "141001", "hi-IN", 19000, 340000, 76000, 99, 4, "active", "Crop payment delayed, paise nahi hai abhi do hafte lagenge", "voice_stt", 30.8920, 75.8403),
        ("LN-NBFC-1018", "Meenakshi Menon", "+919847112218", "meenakshi.m@example.in", "Edappally, Kochi", "Kochi", "Kerala", "682001", "en-IN", 6400, 58000, 6400, 22, 1, "promise_to_pay", "Will clear EMI on Saturday morning through self-cure link", "typed", 10.0261, 76.3125),
        ("LN-NBFC-1019", "Nitin Gadkari", "+919820112219", "nitin.g@example.in", "Fort, Mumbai", "Mumbai", "Maharashtra", "400001", "mr-IN", 14500, 210000, 29000, 49, 2, "active", "Will settle one EMI tomorrow morning and balance next Friday", "typed", 18.9322, 72.8328),
        ("LN-NBFC-1020", "Farhan Siddiqui", "+919820112220", "farhan.s@example.in", "Viman Nagar, Pune", "Pune", "Maharashtra", "411014", "hi-IN", 11200, 160000, 44800, 88, 4, "active", "Lost freelance contract, struggling with medical bills", "voice_stt", 18.5679, 73.9143),
    ]

    created_cases: list[RecoveryCase] = []
    for idx, row in enumerate(seed_accounts):
        (
            acc_no, name, phone, email, addr, city, state, pin, lang,
            emi, prin, overdue, dpd, missed_emis, status, note, mode, lat, lng,
        ) = row

        analysis = analyze_borrower_statement(note, lang)
        case = RecoveryCase(
            loan_account_number=acc_no,
            borrower_name=name,
            phone_encrypted=encrypt_pii(phone),
            email_encrypted=encrypt_pii(email),
            address_encrypted=encrypt_pii(addr),
            city=city,
            state=state,
            pin_code=pin,
            preferred_language=lang,
            emi_amount=float(emi),
            principal_outstanding=float(prin),
            overdue_amount=0.0 if status == "paid" else float(overdue),
            total_paid=float(overdue) if status == "paid" else 0.0,
            dpd_days=dpd,
            dpd_bucket="1-30",
            missed_emis=missed_emis,
            is_default=missed_emis >= policy.default_missed_emis_threshold,
            due_date=today - timedelta(days=dpd),
            status=status,
            sentiment_label=analysis["sentiment_label"],
            sentiment_score=analysis["sentiment_score"],
            closed_at=(now - timedelta(days=2)) if status == "paid" else None,
        )
        db.add(case)
        db.flush()

        # Score and route
        score_and_route_case(db, case, policy)

        # Add initial activity (field visit with GPS for high DPD, call/nudge for others)
        act_type = "visit" if dpd >= 60 else "call"
        db.add(
            CaseActivity(
                case_id=case.id,
                actor_id=agent1.id if state == "Maharashtra" else (agent2.id if state in ("Karnataka", "Tamil Nadu", "Kerala") else agent3.id),
                activity_type=act_type,
                channel="field" if act_type == "visit" else "phone",
                outcome=status,
                note_text=note,
                note_language=lang,
                capture_mode=mode,
                sentiment_label=analysis["sentiment_label"],
                sentiment_score=analysis["sentiment_score"],
                extracted_reason=analysis["extracted_reason"],
                latitude=lat if act_type == "visit" else None,
                longitude=lng if act_type == "visit" else None,
                gps_accuracy_m=12.5 if act_type == "visit" else None,
                location_label=f"{city}, {state}" if act_type == "visit" else None,
                checked_in_at=(now - timedelta(hours=idx + 2)) if act_type == "visit" else None,
                created_at=now - timedelta(hours=idx + 2),
            )
        )

        # Create PTPs for promise / broken_promise cases
        if status == "promise_to_pay":
            db.add(
                PromiseToPay(
                    case_id=case.id,
                    created_by=tele1.id,
                    promised_amount=float(emi),
                    promised_date=today + timedelta(days=3),
                    status="active",
                    notes=note,
                )
            )
        elif status == "broken_promise":
            db.add(
                PromiseToPay(
                    case_id=case.id,
                    created_by=agent1.id,
                    promised_amount=float(emi),
                    promised_date=today - timedelta(days=2),
                    status="broken",
                    escalated_to_role="l2_manager",
                    escalation_reason="Promised EMI not received by due date; escalated for field recovery.",
                    notes="Borrower promised partial payment but missed date.",
                )
            )
        elif status == "disputed":
            db.add(
                DisputeTicket(
                    case_id=case.id,
                    raised_by=agent3.id,
                    category="billing_mismatch",
                    description="Borrower disputes late fee applied during bank NEFT settlement window.",
                    owner_role="l1_manager",
                    owner_user_id=l1_mgr.id,
                    status="open",
                )
            )
        elif status == "paid":
            db.add(
                PaymentRecord(
                    case_id=case.id,
                    collected_by=agent2.id if state == "Karnataka" else (tele1.id if state == "Tamil Nadu" else agent3.id),
                    payment_token=f"pay_seed_{idx}",
                    idempotency_key=f"seed-pay-{acc_no}",
                    mode="payment_link",
                    amount=float(overdue),
                    currency="INR",
                    status="gateway_confirmed",
                    gateway_reference=f"rzp_pay_seed{idx:03d}",
                    receipt_number=f"RCPT-SEED-{1000 + idx}",
                    created_at=now - timedelta(days=2, minutes=10),
                    confirmed_at=now - timedelta(days=2),
                )
            )
            db.add(
                NudgeLog(
                    case_id=case.id,
                    channel="whatsapp",
                    recipient_masked=f"••••••{phone[-4:]}",
                    message_body=f"Payment reminder for {acc_no}",
                    payment_link=f"/pay/pay_seed_{idx}",
                    status="sent",
                    block_reason="gateway_ready_dispatch",
                    cost_inr=0.9,
                    created_at=now - timedelta(days=2, hours=1),
                )
            )

        created_cases.append(case)

    db.commit()

    # 4. Auto-allocate eligible unassigned cases based on pin code + DPD + performance + load
    auto_allocate_cases(db, actor=l1_mgr)

    # 5. Add a pending dispute on LN-NBFC-1010 (already_paid -> L2) for rich demo
    case_1010 = db.query(RecoveryCase).filter(RecoveryCase.loan_account_number == "LN-NBFC-1010").first()
    if case_1010:
        case_1010.status = "disputed"
        score_and_route_case(db, case_1010, policy)
        db.add(
            DisputeTicket(
                case_id=case_1010.id,
                raised_by=tele1.id,
                category="already_paid",
                description="Borrower states cash receipt was paid at Abids branch last week; needs L2 reconciliation.",
                owner_role="l2_manager",
                owner_user_id=l2_mgr.id,
                status="open",
            )
        )
        db.commit()

    # 6. Create 1 initial LearningProposal for Manager review
    generate_learning_proposal(db, actor=l2_mgr)

    log_audit(
        db,
        actor_role="system",
        action="SEED_INITIALIZED",
        detail=f"Seeded {len(created_cases)} NBFC overdue accounts across 8 states, 7 RBAC users, and initial learning proposal.",
    )
    db.commit()
