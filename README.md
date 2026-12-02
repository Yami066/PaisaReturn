# RecoverIQ (PaisaReturn) — AI-Powered NBFC Debt Collections & Field Recovery Platform

**One case. One trail. Full visibility.**

RecoverIQ is an end-to-end, compliance-first, mobile-ready debt recovery operating system built for **Banks and NBFCs**. It unifies explainable delinquency risk scoring, workload-balanced allocation, field agent mobile execution with GPS & 8-language voice capture, digital self-cure nudges, **a 4-agent LangGraph AI Recovery Council**, gateway-verified payments, and executive governance inside a single auditable platform.

---

## Why RecoverIQ Stands Out — Core USPs

1. **Single Shared Source of Truth (Zero Duplicate Cases)**
   - Enforces a strict **one active case per `loan_account_number`** invariant across manual intake, bulk CSV upload (`sample_accounts.csv`), field execution, telecalling, and executive reporting.
   - Field Agents, Telecallers, Level-1 Managers, Level-2 Managers, and Executives always read and mutate the exact same case record with an immutable audit trail.

2. **4-Agent LangGraph AI Council + Deterministic Compliance Guard**
   - Unlike naive LLM wrappers that hallucinate illegal threats or unauthorized discounts, RecoverIQ orchestrates a sequential **`StateGraph` multi-agent council** (`Risk Analyst` → `Empathy & Sentiment Agent` → `Resolution Strategist` → `Deterministic Compliance Guard`).
   - Creative reasoning (Groq LLM + Gemini Flash, with deterministic offline fallbacks) is **strictly gated** by non-bypassable policy code: settlement floors cannot be breached, and opt-outs, active disputes, or quiet-hours restrictions automatically trigger `BLOCKED` or `OVERRIDDEN` dispositions.

3. **Gateway-Verified Financial Truth (Zero Premature Closure)**
   - Agents and borrowers **never** flip a loan case to `paid` or `closed` by clicking a button.
   - Every payment link (`/pay/{token}`) and on-spot field capture stays in `pending_gateway` until an **HMAC-SHA256 signed payment gateway webhook** (`POST /api/payments/webhook`) confirms settlement, rejects duplicate webhook replays idempotently, and issues an instant digital receipt (`/receipts/{receipt_number}`).

4. **8-Language Indian Vernacular Voice + Sentiment Intelligence**
   - Supports **English (`en-IN`), Hindi (`hi-IN`), Marathi (`mr-IN`), Tamil (`ta-IN`), Telugu (`te-IN`), Kannada (`kn-IN`), Bengali (`bn-IN`), and Gujarati (`gu-IN`)**.
   - Agents dictate live in the browser (Web Speech API) or upload recorded audio (`POST /api/notes/transcribe` via Groq Whisper), capturing verbatim transcripts alongside automatic hardship/repayment sentiment extraction and localized SMS/WhatsApp/Email payment nudges.

5. **Explainable Risk Scoring + Human-Approved Learning Loop**
   - Every risk score (`0–100`), DPD bucket (`1-30`, `31-60`, `61-90`, `90+`), and channel decision (`digital_self_cure`, `telecall_digital`, `field_agent`) comes with plain-English factor reasons and a configurable missed-EMI default rule.
   - Instead of silent black-box self-modification, the **Learning Loop** computes recovery outcome evidence and creates calibration proposals that require explicit **Level-2 Manager approval** before changing production weights.

6. **Privacy-by-Design Governance & Live Compliance Stress-Test**
   - **4-Tier RBAC** (`agent`, `l1_manager`, `l2_manager`, `executive`), **Fernet PII encryption at rest**, masked phone/account numbers in default views, audit-logged PII reveal, configurable retention anonymization, and a **5-probe live Compliance Stress-Test Suite** (`POST /api/compliance/run-stress-test`) that continuously validates regulatory invariants against live data.

---

## Unique & Differentiating Capabilities

| Capability | How RecoverIQ Delivers It |
| :--- | :--- |
| **Multi-Model LangGraph Council** | Uses Groq (`openai/gpt-oss-120b`) for Risk & Resolution Strategy + Gemini (`gemini-3-flash-preview`) for Multilingual Empathy, inspected live in the UI as an inter-agent transcript before hitting the hard Policy Guard. |
| **Policy Counterfactual Lab** | `POST /api/dashboard/policy-lab` runs baseline vs. aggressive vs. conservative DPD/missed-EMI thresholds on live portfolio cases to forecast reallocation shifts before managers edit rules. |
| **Bounded Settlement Offer Engine** | Dynamically computes 3 compliant recovery options (`Full Recovery`, `EMI Restructuring Plan`, `One-Time Settlement Floor`) locked to deterministic discount caps and manager-approval flags. |
| **Compliant Call Console & Dossier** | Opens a printable borrower briefing dossier (`GET /api/cases/{id}/dossier`) alongside an interactive call script in 8 Indian languages with TTS playback and a 6-point RBI Fair Practices live checklist. |
| **Real OpenStreetMap Geo Portfolio** | Interactive `Leaflet` + OpenStreetMap map (`IndiaGeoMap`) plotting borrower risk pins, city delinquency hotspots, and 1-tap navigation links for field agents. |
| **City & State Mood Analytics** | Aggregates positive/neutral/negative borrower sentiment across individuals, cities, and states to identify regional stress clusters early. |
| **No-Fluff Performance Leaderboard** | Agent rankings computed purely from confirmed gateway recoveries, GPS-verified visits, and kept PTPs—zero synthetic or hardcoded scores. |

---

## Complete Feature Breakdown (Implemented Today)

### 1. Case Intake, Scoring & Intelligent Allocation
- **Single-Account & Bulk CSV Intake:** Create individual overdue accounts (`POST /api/cases`) or upload CSVs (`POST /api/cases/import`) with strict deduplication on `loan_account_number` and a ready-to-test [`sample_accounts.csv`](./sample_accounts.csv).
- **Dynamic Risk Scoring & Channel Routing:** Computes score and channel (`digital_self_cure`, `telecall_digital`, `field_agent`) using overdue amount, DPD days, missed EMIs vs. configurable default threshold, broken promises, and borrower sentiment.
- **Pin-Code & Capacity-Balanced Allocation:** `POST /api/cases/auto-allocate` matches cases to agents by channel specialty, pin-code prefix/city proximity, performance score, and active workload capacity; L1/L2 Managers can manually reassign anytime.

### 2. Field Agent Mobile Workspace
- **Prioritised Daily Worklist:** Sorted by risk score and DPD severity with search, channel filter pills, and one-tap **Navigate** (Google Maps coordinates/address link).
- **Customer Loan, PTP & Payment History:** Complete modal view of overdue metrics, EMI counts, masked/revealed PII, activity feed, promise-to-pay tracker, disputes, and digital receipts.
- **GPS-Tagged Visits & Offline Capture Queue:** Captures browser Geolocation (`latitude`, `longitude`) + client timestamps (`occurred_at`). When offline (`!navigator.onLine`), notes, GPS visits, and PTPs queue safely in `localStorage` and sync idempotently via `POST /api/cases/sync/batch` on reconnect.
- **Voice & Text Notes in 8 Languages:** Live Web Speech API dictation or server-side audio transcription (`POST /api/notes/transcribe`), persisted verbatim with automatic sentiment polarity and hardship reason tagging.
- **1-Click Payment Link & On-Spot Capture:** Agents generate tokenized payment URLs (`/pay/{token}`), copy/share them with borrowers in 1 tap, or initiate on-spot capture pending gateway confirmation.

### 3. AI Orchestration, Calling & Digital Nudges
- **4-Agent LangGraph Recovery Council (`POST /api/cases/{id}/ai-council`):** Streams structured reasoning across Risk Analyst, Empathy Agent, Resolution Strategist, and Deterministic Policy Guard with offer pre-fill.
- **Compliant Call Console:** Guides telecallers through right-party verification, lender identity disclosure, exact balance readout, vernacular voice prompts, and RBI Fair Practices compliance verification.
- **Multilingual Digital Nudges (`POST /api/cases/{id}/nudge`):** Generates localized WhatsApp, SMS, or Email messages with embedded payment links; enforces **IST quiet hours** (default `19:00–08:00`), **daily/weekly frequency caps**, and **opt-out holds**, with optional live dispatch via Discord webhook and Gmail SMTP.

### 4. Payments, Promises, Disputes & Escalations
- **Signed Webhook Payment Engine:** Branded payment checkout page (`/pay/{token}`), HMAC-SHA256 webhook verification (`POST /api/payments/webhook`), idempotent replay protection, automatic case closure on full settlement, and printable digital receipts (`/receipts/{receipt_number}`).
- **Promise-to-Pay (PTP) & Escalations:** Agents log promised amount and due date; `POST /api/jobs/run-escalations` flags overdue broken promises, increments `broken_ptp_count`, escalates risk/channel, and surfaces alerts to L1/L2 Managers.
- **Dispute Management:** Track disputes (`wrong_amount`, `already_paid`, `harassment_complaint`, `fraud_claim`, etc.), pause aggressive nudges where required, and route resolution to managers.

### 5. Analytics, Governance & Security
- **Executive Overview & India Geo Map:** Portfolio recovery rate, confirmed recovered ₹ vs. total overdue ₹, active PTP conversion, risk tier breakdown, OpenStreetMap borrower map, and recent GPS visits.
- **Agent Leaderboard:** Live agent performance metrics (recoveries, recovered ₹, GPS visits, PTP kept %) across field and telecall teams.
- **City & State Sentiment View:** Macro regional mood cards paired with individual borrower sentiment drill-downs.
- **Policy Configuration, Retention & Audit Trail:** Configurable default threshold, risk cutoffs, quiet hours, nudge caps, and data retention days, plus an immutable append-only audit log (`GET /api/audit-logs`).

---

## Planned Roadmap — High-Impact Features for Selection & Scale

These targeted next-phase enhancements are designed to maximize hackathon selection impact and enterprise NBFC readiness on top of our existing foundation:

1. **Automated Batch Nudge Scheduler (`POST /api/jobs/run-auto-nudges`)**
   - Scheduled background sweep across all `digital_self_cure`, `telecall_digital`, and T-1 upcoming-PTP accounts, generating payment links and honoring quiet hours, opt-out flags, and caps automatically without manual manager clicks.
2. **30-Day Predictive Recovery & Default Forecast Engine**
   - Cohort and DPD-bucket cure-probability modeling projecting expected 30-day cash recovery (₹), early-warning roll-forward alerts (`31-60` → `61-90` DPD), and prioritized save-list targeting.
3. **Installable Service-Worker Offline-First PWA**
   - Full `manifest.webmanifest` + Service Worker (`sw.js`) app-shell precaching on top of our existing `localStorage` offline action queue so field agents in zero-network rural zones can boot and operate the full app from a cold launch.
4. **1-Click Regulatory Audit & Compliance CSV/PDF Export**
   - Instant downloadable compliance packs combining audit logs, blocked late-night nudge proofs, broken PTP escalations, dispute SLAs, and stress-test scorecards for RBI/internal auditors.
5. **Live Autonomous Inbound/Outbound Voice Agent (SIP / WebRTC)**
   - Sub-second vernacular voice calling for early-bucket (`1–15 DPD`) reminders with real-time barge-in detection and automated post-call compliance grading.
6. **Account Aggregator (AA) Cashflow-Aware "Payday Nudge" & UPI AutoPay / e-NACH**
   - Consented bank-statement salary-credit detection to time payment links when borrower liquidity peaks, paired with 1-tap UPI AutoPay / e-NACH mandate registration for restructured EMIs.

---

## System Architecture

```mermaid
flowchart LR
    UI["React 19 + TypeScript + Tailwind v4<br/>Mobile Field UI & Exec Dashboards<br/>Leaflet OSM + Web Speech + Offline Queue"]
    API["FastAPI Backend + RBAC + Fernet PII<br/>Case Intake, Scoring, Allocation, Nudges"]
    LG["LangGraph 4-Agent Recovery Council<br/>Groq LLM Risk & Strategy -> Gemini Empathy<br/>-> Bounded Offer Engine -> Deterministic Policy Guard"]
    GW["Payment Checkout & HMAC-SHA256 Webhook<br/>Pending Until Signed Gateway Confirmation -> Receipt"]
    DB["SQLAlchemy ORM (SQLite / PostgreSQL)<br/>Cases, Activities, PTPs, Payments, Audits, Policy"]

    UI <-->|"JWT Bearer REST API + Batch Sync"| API
    API <--> LG
    API <--> GW
    API <--> DB
    LG -->|"Strict Compliance Gate"| DB
    GW -->|"Only Truth Source for Paid Status"| DB
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python 3.11+, FastAPI `0.115.6`, Uvicorn `0.34.0`, SQLAlchemy `2.0.36`, Pydantic v2, `httpx` |
| **Multi-Agent AI & Speech** | LangGraph (`StateGraph`), Groq API (`openai/gpt-oss-120b` LLM & `whisper-large-v3-turbo` STT), Google Gemini (`gemini-3-flash-preview`), Web Speech API (STT & TTS) |
| **Security & Crypto** | JWT (`PyJWT`), `bcrypt`, `cryptography` (Fernet symmetric PII encryption), HMAC-SHA256 webhook verification |
| **Frontend** | React `19`, TypeScript `5.7`, Vite `6.2`, Tailwind CSS `v4`, `lucide-react`, `leaflet` + OpenStreetMap |
| **Database & Testing** | SQLite (`data/recoveriq.db`, configurable to PostgreSQL via `DATABASE_URL`), `pytest` + FastAPI `TestClient` |

---

## 4-Tier Role-Based Access Control (RBAC)

| Capability | `agent` (Field / Telecaller) | `l1_manager` | `l2_manager` | `executive` |
| :--- | :---: | :---: | :---: | :---: |
| View cases | Assigned only (masked PII) | All cases | All cases | All cases (masked PII) |
| Reveal unmasked PII (audited) | Limited / audited | Yes | Yes | Masked by policy |
| Log GPS visits, voice notes & PTPs | Yes | Yes | Yes | Read-only oversight |
| Upload CSV & create cases | — | Yes | Yes | — |
| Auto-allocate & reassign agents | — | Yes | Yes | — |
| Resolve disputes & policy rules | — | Disputes | Disputes + Policy | — |
| Approve Learning Loop weights | — | — | Yes | — |
| Run Compliance Stress-Test & Policy Lab | — | Yes | Yes | Yes |

---

## Project Structure

```text
recoveriq/
├── sample_accounts.csv                 # Sample delinquency accounts for CSV bulk import
├── .env.example                        # Environment variable template (never commit .env)
├── backend/
│   ├── requirements.txt                # Python dependencies
│   ├── tests/
│   │   └── test_recoveriq.py           # 6 end-to-end compliance, RBAC, AI, & payment tests
│   └── app/
│       ├── main.py                     # FastAPI entrypoint, CORS, lifespan seeding, /api/health
│       ├── db.py                       # SQLAlchemy engine & session management
│       ├── models.py                   # ORM schema (Cases, Activities, PTPs, Payments, Audits, Policy)
│       ├── schemas.py                  # Pydantic request/response contracts
│       ├── seed.py                     # Realistic demo NBFC portfolio, agents & managers
│       ├── core/
│       │   ├── config.py               # Pydantic settings (AI keys, JWT, Fernet, IST quiet hours)
│       │   └── security.py             # JWT auth, bcrypt hashing, RBAC guards, Fernet masking
│       ├── api/
│       │   ├── auth_routes.py          # /api/auth/login, /me, /demo-accounts
│       │   ├── case_routes.py          # Case CRUD, CSV import, sync/batch, AI council, offers, dossier
│       │   ├── payment_routes.py       # /pay/{token}, signed webhook, receipts
│       │   └── analytics_routes.py     # Overview, leaderboard, sentiment, map-pins, policy lab, stress-test
│       └── services/
│           ├── langgraph_council.py    # 4-agent LangGraph StateGraph + deterministic compliance guard
│           ├── offer_engine.py         # Bounded settlement & EMI restructuring options
│           ├── policy_lab.py           # Counterfactual policy threshold simulator
│           ├── scoring.py              # Explainable risk scoring & channel routing
│           ├── allocation.py           # Pin-code + specialty + capacity-balanced assignment
│           ├── nudges.py               # 8-language templates, quiet hours, caps, Discord/SMTP dispatch
│           ├── nlp_stt.py              # Multilingual sentiment/reason extraction & Groq Whisper STT
│           ├── payments.py             # Payment intents, HMAC-SHA256 webhook verification & receipts
│           ├── learning.py             # Broken PTP escalations, learning proposals & data retention
│           ├── audit.py                # Append-only compliance audit writer
│           └── serializer.py           # Role-aware & PII-masked response serialization
└── frontend/
    ├── package.json
    └── src/
        ├── App.tsx                     # App shell, role-adaptive navigation, offline/sync banner, worklist
        ├── types.ts                    # Shared TypeScript interfaces
        ├── lib/
        │   ├── api.ts                  # Typed authenticated fetch wrapper
        │   └── offline.ts              # LocalStorage case cache & offline visit/note/PTP queue
        └── components/
            ├── LoginView.tsx           # Auth screen with 1-click demo role selector
            ├── AddCaseModal.tsx        # Single account intake + CSV bulk upload drawer
            ├── CaseDetailModal.tsx     # Full case view: GPS check-in, 8-lang voice, nudges, payments, PTP
            ├── AiCouncilPanel.tsx      # Interactive 4-agent LangGraph deliberation & offer selector
            ├── CompliantCallConsole.tsx# 8-language compliant telecalling script, TTS & 6-rule checker
            ├── DashboardsView.tsx      # Overview, Leaderboard, Sentiment, Governance & Stress-Test panels
            └── IndiaGeoMap.tsx         # Leaflet + OpenStreetMap delinquency map & pin tooltips
```

---

## Key API Endpoints

- **Auth:** `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/auth/demo-accounts`
- **Cases & Field Execution:** `GET /api/cases`, `POST /api/cases`, `POST /api/cases/import`, `POST /api/cases/auto-allocate`, `GET /api/cases/{id}`, `POST /api/cases/{id}/assign`, `POST /api/cases/{id}/activities`, `POST /api/cases/sync/batch`, `POST /api/cases/{id}/nudge`, `POST /api/cases/{id}/disputes`, `POST /api/cases/disputes/{id}/resolve`
- **AI Council, Offers & Dossier:** `GET /api/cases/{id}/offers`, `POST /api/cases/{id}/ai-council`, `GET /api/cases/{id}/dossier`, `POST /api/notes/transcribe`
- **Payments & Receipts:** `POST /api/cases/{id}/payments`, `GET /pay/{payment_token}`, `POST /pay/{payment_token}/gateway-confirm`, `POST /api/payments/webhook`, `GET /receipts/{receipt_number}`, `GET /api/payments/receipts/{receipt_number}`
- **Dashboards & Governance:** `GET /api/dashboard/overview`, `GET /api/dashboard/leaderboard`, `GET /api/dashboard/sentiment`, `GET /api/dashboard/map-pins`, `POST /api/dashboard/policy-lab`, `POST /api/compliance/run-stress-test`, `POST /api/jobs/run-escalations`, `GET/PUT /api/policy`, `POST /api/policy/retention/run`, `GET /api/learning/proposals`, `POST /api/learning/generate`, `POST /api/learning/proposals/{id}/review`, `GET /api/audit-logs`

---

## Quick Start (Local Development)

### 1. Configure Environment
Copy `.env.example` to `.env` inside `recoveriq/` and fill in keys as needed (deterministic fallbacks work out of the box even without external LLM keys):
```env
JWT_SECRET=your-jwt-secret
FERNET_KEY=your-fernet-base64-key
GATEWAY_WEBHOOK_SECRET=your-hmac-webhook-secret
GROQ_API_KEY=optional-groq-api-key
GEMINI_API_KEY=optional-gemini-api-key
DISCORD_WEBHOOK_URL=optional-discord-webhook
SMTP_USER=optional-gmail-address
SMTP_PASSWORD=optional-gmail-app-password
```

### 2. Run Backend (`http://127.0.0.1:8000`)
```powershell
cd recoveriq\backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000 --reload
```

### 3. Run Frontend (`http://localhost:5173`)
```powershell
cd recoveriq\frontend
npm install
npm run dev
```

### 4. Demo Accounts (Password: `Recover@123`)
| Role | Email | Territory / Scope |
| :--- | :--- | :--- |
| **Field Agent** | `agent1@recoveriq.in` | Mumbai / Pune |
| **Field Agent** | `agent2@recoveriq.in` | Bengaluru |
| **Field Agent** | `agent3@recoveriq.in` | Delhi NCR |
| **Telecaller** | `telecaller1@recoveriq.in` | Digital & Telecall Queue |
| **Level-1 Manager** | `l1@recoveriq.in` | Allocations, Disputes & Escalations |
| **Level-2 Manager** | `l2@recoveriq.in` | Policy Rules & Learning Approval |
| **Executive** | `exec@recoveriq.in` | Portfolio KPIs, Geo Map & Compliance |

---

## Verification & Automated Tests

Run the backend end-to-end test suite (covers RBAC & PII masking, duplicate prevention, configurable defaults, signed webhook idempotency & no double-posting, offline batch sync + GPS + PTP escalation + sentiment, multilingual nudges + stress-test, and LangGraph council + offers + policy lab):

```powershell
cd recoveriq\backend
.\.venv\Scripts\python.exe -m pytest tests\test_recoveriq.py -v
```

Run the frontend TypeScript & Vite production build check:

```powershell
cd recoveriq\frontend
npm run build
```
