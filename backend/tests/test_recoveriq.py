import json
import os
import tempfile
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

# Point tests at an isolated temporary SQLite DB before importing app
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_db.name}"

from app.main import app  # noqa: E402
from app.services.payments import compute_webhook_signature  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, email: str) -> dict:
    resp = client.post("/api/auth/login", json={"email": email, "password": "Recover@123"})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_rbac_and_masked_pii(client: TestClient):
    agent_hdr = _login(client, "agent1@recoveriq.in")
    exec_hdr = _login(client, "exec@recoveriq.in")
    l2_hdr = _login(client, "l2@recoveriq.in")

    # Agent only sees assigned cases and masked phone numbers
    res = client.get("/api/cases", headers=agent_hdr)
    assert res.status_code == 200
    cases = res.json()
    assert len(cases) > 0
    assert all(c["pii_masked"] is True for c in cases)
    assert any("••••" in c["phone_display"] for c in cases)

    # Agent cannot access manager/exec audit logs or policy updates
    assert client.get("/api/audit-logs", headers=agent_hdr).status_code == 403
    assert client.put("/api/policy", json={"default_missed_emis_threshold": 2}, headers=agent_hdr).status_code == 403

    # Executive cannot reveal raw PII
    first_id = client.get("/api/cases", headers=l2_hdr).json()[0]["id"]
    assert client.get(f"/api/cases/{first_id}?reveal_pii=true", headers=exec_hdr).status_code == 403


def test_case_intake_no_duplicates_and_configurable_default(client: TestClient):
    l2_hdr = _login(client, "l2@recoveriq.in")

    csv_content = (
        "loan_account_number,borrower_name,phone,email,city,state,pin_code,preferred_language,emi_amount,principal_outstanding,overdue_amount,dpd_days,missed_emis\n"
        "LN-TEST-9001,Test Borrower A,+919900112233,a@test.in,Pune,Maharashtra,411001,mr-IN,10000,120000,20000,35,2\n"
        "LN-TEST-9001,Test Borrower A,+919900112233,a@test.in,Pune,Maharashtra,411001,mr-IN,10000,120000,20000,35,2\n"
    )
    resp = client.post(
        "/api/cases/import",
        headers=l2_hdr,
        files={"file": ("batch.csv", csv_content.encode("utf-8"), "text/csv")},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["created"] == 1
    assert data["skipped"] == 1  # duplicate in CSV prevented

    # Initially missed_emis=2 < threshold 3 -> not default
    cases = client.get("/api/cases?search=LN-TEST-9001", headers=l2_hdr).json()
    assert len(cases) == 1
    assert cases[0]["is_default"] is False

    # Lower configurable default threshold to 2 -> immediately flags as default + routes to field_agent
    upd = client.put("/api/policy", json={"default_missed_emis_threshold": 2}, headers=l2_hdr)
    assert upd.status_code == 200
    cases_after = client.get("/api/cases?search=LN-TEST-9001", headers=l2_hdr).json()
    assert cases_after[0]["is_default"] is True
    assert cases_after[0]["recommended_channel"] == "field_agent"

    # Restore threshold to 3
    client.put("/api/policy", json={"default_missed_emis_threshold": 3}, headers=l2_hdr)


def test_payment_gateway_confirmation_and_no_double_posting(client: TestClient):
    l2_hdr = _login(client, "l2@recoveriq.in")
    cases = client.get("/api/cases?search=LN-TEST-9001", headers=l2_hdr).json()
    case_id = cases[0]["id"]

    init_res = client.post(
        f"/api/cases/{case_id}/payments",
        headers=l2_hdr,
        json={"mode": "payment_link", "amount": 20000, "idempotency_key": "idem-test-9001"},
    )
    assert init_res.status_code == 200
    token = init_res.json()["payment"]["payment_token"]

    # Case MUST NOT be paid before gateway webhook confirms
    detail_before = client.get(f"/api/cases/{case_id}", headers=l2_hdr).json()
    assert detail_before["case"]["status"] == "awaiting_payment"

    # Bad signature rejected
    payload = {
        "event_id": "evt_test_9001",
        "event_type": "payment.confirmed",
        "payment_token": token,
        "amount": 20000,
        "currency": "INR",
        "gateway_reference": "gw_ref_001",
    }
    raw = json.dumps(payload).encode("utf-8")
    bad_wh = client.post(
        "/api/payments/webhook",
        content=raw,
        headers={"x-gateway-signature": "invalid", "x-gateway-event-id": "evt_test_9001"},
    )
    assert bad_wh.status_code == 401

    # Valid signed webhook confirms payment and generates receipt
    sig = compute_webhook_signature(raw)
    good_wh = client.post(
        "/api/payments/webhook",
        content=raw,
        headers={"x-gateway-signature": sig, "x-gateway-event-id": "evt_test_9001"},
    )
    assert good_wh.status_code == 200
    assert good_wh.json()["outcome"] == "payment_confirmed"
    assert good_wh.json()["receipt_number"].startswith("RCPT-")

    # Replay same event_id -> deduplicated (no double posting)
    dup_wh = client.post(
        "/api/payments/webhook",
        content=raw,
        headers={"x-gateway-signature": sig, "x-gateway-event-id": "evt_test_9001"},
    )
    assert dup_wh.status_code == 200
    assert dup_wh.json()["duplicate"] is True

    detail_after = client.get(f"/api/cases/{case_id}", headers=l2_hdr).json()
    assert detail_after["case"]["status"] == "paid"
    assert detail_after["case"]["overdue_amount"] == 0.0


def test_offline_sync_gps_ptp_escalation_and_sentiment(client: TestClient):
    l1_hdr = _login(client, "l1@recoveriq.in")
    agent1_hdr = _login(client, "agent1@recoveriq.in")

    agent_cases = client.get("/api/cases", headers=agent1_hdr).json()
    target_id = agent_cases[0]["id"]

    # Offline batch sync with GPS check-in + overdue PTP + Hindi voice statement
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    sync_payload = {
        "events": [
            {
                "case_id": target_id,
                "activity_type": "visit",
                "outcome": "promise_to_pay",
                "note_text": "Kal salary aane par payment kar dunga",
                "note_language": "hi-IN",
                "capture_mode": "voice_stt",
                "latitude": 19.076,
                "longitude": 72.8777,
                "gps_accuracy_m": 10.0,
                "location_label": "Mumbai Check-in",
                "ptp_amount": 5000,
                "ptp_date": yesterday,
                "client_event_id": "offline-evt-abc-1",
            }
        ]
    }
    s1 = client.post("/api/cases/sync/batch", headers=agent1_hdr, json=sync_payload)
    assert s1.status_code == 200
    assert s1.json()["results"][0]["duplicate"] is False

    # Re-sending same offline event_id deduplicates safely
    s2 = client.post("/api/cases/sync/batch", headers=agent1_hdr, json=sync_payload)
    assert s2.status_code == 200
    assert s2.json()["results"][0]["duplicate"] is True

    # Run broken promise escalation -> flags yesterday's PTP
    esc = client.post("/api/jobs/run-escalations", headers=l1_hdr)
    assert esc.status_code == 200
    assert esc.json()["escalated_count"] >= 1

    # Sentiment & leaderboard endpoints respond with real aggregated data
    sent = client.get("/api/dashboard/sentiment", headers=l1_hdr)
    assert sent.status_code == 200
    assert len(sent.json()["states"]) >= 5

    lb = client.get("/api/dashboard/leaderboard", headers=l1_hdr)
    assert lb.status_code == 200
    assert len(lb.json()) >= 3


def test_multilingual_nudges_and_compliance_stress_test(client: TestClient):
    l1_hdr = _login(client, "l1@recoveriq.in")

    # LN-NBFC-1001 has preferred_language=hi-IN -> nudge body should be localized in Hindi
    hi_cases = client.get("/api/cases?search=LN-NBFC-1001", headers=l1_hdr).json()
    assert len(hi_cases) == 1
    hi_id = hi_cases[0]["id"]

    nudge_res = client.post(
        f"/api/cases/{hi_id}/nudge",
        headers=l1_hdr,
        json={"channel": "whatsapp", "include_payment_link": True, "bypass_quiet_hours_for_test": True},
    )
    assert nudge_res.status_code == 200
    assert "नमस्ते" in nudge_res.json()["message_body"]

    # Discord webhook dispatch path (returns clear status when DISCORD_WEBHOOK_URL is unset, or posts when set)
    discord_res = client.post(
        f"/api/cases/{hi_id}/nudge",
        headers=l1_hdr,
        json={"channel": "discord", "include_payment_link": True, "bypass_quiet_hours_for_test": True},
    )
    assert discord_res.status_code == 200
    assert discord_res.json()["channel"] == "discord"
    assert discord_res.json()["status"] == "sent"

    # Compliance stress test lab verifies live invariants
    stress = client.post("/api/compliance/run-stress-test", headers=l1_hdr)
    assert stress.status_code == 200
    assert stress.json()["score_pct"] == 100.0


def test_langgraph_council_offers_dossier_and_policy_lab(client: TestClient):
    l1_hdr = _login(client, "l1@recoveriq.in")
    cases = client.get("/api/cases?search=LN-NBFC-1001", headers=l1_hdr).json()
    case_id = cases[0]["id"]

    # Bounded offers with hard floor
    offers = client.get(f"/api/cases/{case_id}/offers", headers=l1_hdr)
    assert offers.status_code == 200
    assert offers.json()["settlement_floor_amount"] > 0
    assert len(offers.json()["options"]) >= 3

    # LangGraph 4-agent Recovery Council
    council = client.post(f"/api/cases/{case_id}/ai-council", headers=l1_hdr)
    assert council.status_code == 200
    body = council.json()
    assert len(body["messages"]) == 4
    assert body["final_disposition"] in ("APPROVED", "OVERRIDDEN", "BLOCKED")

    # Printable Audit Dossier
    dossier = client.get(f"/api/cases/{case_id}/dossier", headers=l1_hdr)
    assert dossier.status_code == 200
    assert "RecoverIQ — Case Audit Dossier" in dossier.text

    # Counterfactual Policy Lab
    lab = client.post("/api/dashboard/policy-lab", headers=l1_hdr)
    assert lab.status_code == 200
    assert lab.json()["included_in_verified_ledger"] is False
    assert len(lab.json()["strategies"]) == 3

    # Map pins endpoint (real borrower + GPS coordinates, RBAC scoped)
    pins = client.get("/api/dashboard/map-pins", headers=l1_hdr)
    assert pins.status_code == 200
    assert len(pins.json()["borrowers"]) >= 15
    assert all("latitude" in b and "longitude" in b for b in pins.json()["borrowers"])
