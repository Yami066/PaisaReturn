# RecoverIQ — AI-Powered NBFC Debt Collections Platform

**One case. One trail. Full visibility.**

RecoverIQ is a mobile-first, auditable, compliance-aware debt recovery platform for Banks and NBFCs built by synthesizing the strongest patterns from the reference repositories in `../reference/` and implementing every RecoverIQ FinTech requirement.

## Features Implemented

- **Case Intake (Zero Duplicates):** Single-account creation and bulk CSV upload (`sample_accounts.csv`) deduplicating strictly by `loan_account_number`.
- **Dynamic Explainable Risk Scoring & Channel Decision:** Configurable missed-EMI default rule (`default_missed_emis_threshold`), DPD bucketing (`1-30`, `31-60`, `61-90`, `90+`), plain-English score breakdown, and automated routing (`field_agent` vs `telecall_digital` vs `digital_self_cure`).
- **Pin-Code & Workload-Balanced Allocation:** Auto-allocates cases by channel specialty, pin-code proximity, DPD bucket, agent performance score, and remaining capacity, with manager reassignment.
- **Mobile-First Agent App + GPS Check-in + Offline Sync:** Prioritised worklist, case history, browser Geolocation GPS + timestamp check-in, and offline capture queue (`localStorage`) with idempotent batch sync (`POST /api/cases/sync/batch`).
- **Multi-Language Voice & Typed Borrower Note Capture:** Live dictation (Web Speech API) and server-side audio transcription (`POST /api/notes/transcribe` via Groq Whisper) across 8 Indian languages (`en-IN`, `hi-IN`, `mr-IN`, `ta-IN`, `te-IN`, `kn-IN`, `bn-IN`, `gu-IN`) saved verbatim with timestamps and sentiment/reason extraction.
- **City & State Sentiment View:** Individual, city-level, and state-level repayment mood aggregation.
- **Digital Nudges with Compliance Guardrails:** SMS, WhatsApp, and Email nudges enforcing opt-out holds, daily/weekly frequency caps, and IST quiet hours.
- **Gateway-Confirmed Payments & Instant Digital Receipts:** Payment links (`/pay/{token}`) and on-spot captures remain `pending_gateway` until an HMAC-SHA256 signed gateway webhook (`/api/payments/webhook`) confirms the transaction, preventing double posting and issuing instant receipts (`/receipts/{receipt_number}`).
- **Promise-to-Pay (PTP) Tracking, Escalations & Disputes:** Tracks every PTP, auto-flags overdue broken promises to L1/L2 Managers, and routes disputes by category.
- **4-Tier RBAC, PII Masking, Encryption & Retention:** `agent`, `l1_manager`, `l2_manager`, and `executive` roles, Fernet PII encryption at rest, audit-logged PII reveal, and retention anonymization.
- **Agent Motivation Leaderboard & Explainable Learning Loop:** Real DB-computed rankings (no fabricated scores) and manager-reviewed risk weight calibration proposals.

## Quick Start (Local)

### 1. Backend (`http://127.0.0.1:8000`)
```powershell
cd recoveriq\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000 --reload
```

### 2. Frontend (`http://localhost:5173`)
```powershell
cd recoveriq\frontend
npm run dev
```

### Demo Accounts (Password: `Recover@123`)
- **Field Agent (Mumbai/Pune):** `agent1@recoveriq.in`
- **Field Agent (Bengaluru):** `agent2@recoveriq.in`
- **Field Agent (Delhi NCR):** `agent3@recoveriq.in`
- **Telecaller:** `telecaller1@recoveriq.in`
- **Level-1 Manager:** `l1@recoveriq.in`
- **Level-2 Manager:** `l2@recoveriq.in`
- **Executive:** `exec@recoveriq.in`

## Tests
```powershell
cd recoveriq\backend
.\.venv\Scripts\python.exe -m pytest tests\test_recoveriq.py -v
```
