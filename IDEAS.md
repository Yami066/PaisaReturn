# PaisaReturn / RecoverIQ — Initial Architecture & Design Ideas

## Vision
**One case. One trail. Full visibility.**  
An AI-powered, auditable, mobile-first debt recovery platform tailored for Banks and NBFCs, bridging risk-based prioritisation, field + digital recovery execution, compliance guardrails, and executive visibility.

## Core Design Principles
1. **Single Shared Source of Truth:** One case per overdue loan account (`loan_account_number` unique constraint + CSV deduplication). Agents, Level-1 Managers, Level-2 Managers, and Executives view consistent status from separate sessions.
2. **Gateway-Verified Payments Only:** Cases never flip to `paid` or `closed` on user/agent click—only after a signed HMAC-SHA256 payment gateway webhook confirms the transaction, preventing double posting and issuing an instant digital receipt.
3. **Explainable Scoring & Routing:** Every case gets a transparent risk score with plain-English factor reasons (`DPD`, `missed EMIs`, `overdue amount`, `broken PTPs`, `sentiment`) and routes high-risk/default cases to Field Agents and low-risk cases to Digital Self-Cure.
4. **Field-Ready Execution:** Pin-code + DPD + workload-balanced allocation, GPS + timestamp check-ins, offline capture queue with idempotent sync, and multi-language voice-to-text borrower note capture.
5. **Governance & Regional Mood:** 4-tier RBAC with masked PII, Fernet encryption at rest, configurable missed-EMI default rules, quiet hours + frequency caps, manager-approved learning loop, and City & State Sentiment aggregation.
