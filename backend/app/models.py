import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.db import Base


def gen_uuid() -> str:
    return str(uuid.uuid4())


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    email = Column(String(255), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    # Roles: agent | l1_manager | l2_manager | executive
    role = Column(String(32), nullable=False, index=True)
    # Channel specialty for agents: field | telecaller | supervisor
    agent_type = Column(String(32), nullable=False, default="field")
    assigned_pincodes = Column(Text, nullable=False, default="[]")  # JSON list of pin codes
    city = Column(String(100), nullable=True)
    state = Column(String(100), nullable=True)
    max_capacity = Column(Integer, nullable=False, default=25)
    performance_score = Column(Float, nullable=False, default=75.0)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class PolicyConfig(Base):
    __tablename__ = "policy_configs"

    id = Column(Integer, primary_key=True, default=1)
    # Configurable default classification rule
    default_missed_emis_threshold = Column(Integer, nullable=False, default=3)
    # Channel routing thresholds
    high_risk_threshold = Column(Float, nullable=False, default=65.0)
    medium_risk_threshold = Column(Float, nullable=False, default=40.0)
    # Quiet hours (IST 24h) & nudge caps
    quiet_hours_start = Column(Integer, nullable=False, default=19)
    quiet_hours_end = Column(Integer, nullable=False, default=8)
    max_nudges_per_day = Column(Integer, nullable=False, default=2)
    max_nudges_per_week = Column(Integer, nullable=False, default=5)
    # Data retention (days after closure before anonymization/archival)
    data_retention_days = Column(Integer, nullable=False, default=365)
    # Explainable learning weights (JSON)
    risk_weights_json = Column(
        Text,
        nullable=False,
        default='{"dpd_weight": 0.35, "missed_emi_weight": 0.25, "amount_weight": 0.15, "broken_ptp_weight": 0.15, "sentiment_weight": 0.10}',
    )
    updated_by = Column(String(255), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class RecoveryCase(Base):
    __tablename__ = "recovery_cases"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    # Exactly one case per overdue account
    loan_account_number = Column(String(100), unique=True, nullable=False, index=True)
    borrower_name = Column(String(255), nullable=False)
    phone_encrypted = Column(Text, nullable=False)
    email_encrypted = Column(Text, nullable=True)
    address_encrypted = Column(Text, nullable=True)

    city = Column(String(100), nullable=False, index=True)
    state = Column(String(100), nullable=False, index=True)
    pin_code = Column(String(12), nullable=False, index=True)
    preferred_language = Column(String(32), nullable=False, default="en-IN")

    emi_amount = Column(Float, nullable=False)
    principal_outstanding = Column(Float, nullable=False)
    overdue_amount = Column(Float, nullable=False)
    total_paid = Column(Float, nullable=False, default=0.0)
    dpd_days = Column(Integer, nullable=False, index=True)
    dpd_bucket = Column(String(20), nullable=False, index=True)  # 1-30, 31-60, 61-90, 90+
    missed_emis = Column(Integer, nullable=False, default=1)
    is_default = Column(Boolean, nullable=False, default=False, index=True)
    due_date = Column(Date, nullable=True)

    # Dynamic scoring & routing
    risk_score = Column(Float, nullable=False, default=50.0, index=True)
    risk_tier = Column(String(16), nullable=False, default="medium")  # high | medium | low
    risk_reasons_json = Column(Text, nullable=False, default="[]")
    recommended_channel = Column(String(32), nullable=False, default="digital_self_cure")  # field_agent | telecall_digital | digital_self_cure
    next_best_action = Column(String(64), nullable=False, default="send_digital_nudge")

    # Shared lifecycle status: active | promise_to_pay | broken_promise | disputed | awaiting_payment | paid | closed | archived
    status = Column(String(32), nullable=False, default="active", index=True)
    opted_out = Column(Boolean, nullable=False, default=False)

    # Allocation
    assigned_agent_id = Column(String(36), ForeignKey("users.id"), nullable=True, index=True)
    allocation_reason = Column(Text, nullable=True)
    assigned_at = Column(DateTime(timezone=True), nullable=True)

    # Latest sentiment from borrower interactions/notes
    sentiment_label = Column(String(16), nullable=False, default="neutral")  # positive | neutral | negative
    sentiment_score = Column(Float, nullable=False, default=0.0)  # -1.0 to 1.0

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
    closed_at = Column(DateTime(timezone=True), nullable=True)

    assigned_agent = relationship("User", foreign_keys=[assigned_agent_id])
    activities = relationship("CaseActivity", back_populates="case", cascade="all, delete-orphan")
    promises = relationship("PromiseToPay", back_populates="case", cascade="all, delete-orphan")
    payments = relationship("PaymentRecord", back_populates="case", cascade="all, delete-orphan")
    disputes = relationship("DisputeTicket", back_populates="case", cascade="all, delete-orphan")


class CaseActivity(Base):
    __tablename__ = "case_activities"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    case_id = Column(String(36), ForeignKey("recovery_cases.id"), nullable=False, index=True)
    actor_id = Column(String(36), ForeignKey("users.id"), nullable=True)
    # call | visit | note | nudge | payment | ptp | escalation | dispute | system
    activity_type = Column(String(32), nullable=False, index=True)
    channel = Column(String(32), nullable=True)
    outcome = Column(String(64), nullable=True)

    # Borrower statement / note capture (typed or voice STT)
    note_text = Column(Text, nullable=True)
    note_language = Column(String(32), nullable=True)
    capture_mode = Column(String(16), nullable=False, default="typed")  # typed | voice_stt
    sentiment_label = Column(String(16), nullable=True)
    sentiment_score = Column(Float, nullable=True)
    extracted_reason = Column(String(128), nullable=True)

    # Visit GPS & timestamp check-in
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    gps_accuracy_m = Column(Float, nullable=True)
    location_label = Column(String(255), nullable=True)
    checked_in_at = Column(DateTime(timezone=True), nullable=True)

    # Offline sync idempotency
    client_event_id = Column(String(64), unique=True, nullable=True, index=True)
    is_offline_captured = Column(Boolean, nullable=False, default=False)
    synced_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    case = relationship("RecoveryCase", back_populates="activities")
    actor = relationship("User")


class PromiseToPay(Base):
    __tablename__ = "promises_to_pay"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    case_id = Column(String(36), ForeignKey("recovery_cases.id"), nullable=False, index=True)
    created_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    promised_amount = Column(Float, nullable=False)
    promised_date = Column(Date, nullable=False, index=True)
    # active | kept | broken
    status = Column(String(24), nullable=False, default="active", index=True)
    escalated_to_role = Column(String(32), nullable=True)
    escalation_reason = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    resolved_at = Column(DateTime(timezone=True), nullable=True)

    case = relationship("RecoveryCase", back_populates="promises")


class DisputeTicket(Base):
    __tablename__ = "dispute_tickets"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    case_id = Column(String(36), ForeignKey("recovery_cases.id"), nullable=False, index=True)
    raised_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    category = Column(String(64), nullable=False)  # billing_mismatch | already_paid | harassment | fraud
    description = Column(Text, nullable=False)
    owner_role = Column(String(32), nullable=False)  # l1_manager | l2_manager
    owner_user_id = Column(String(36), ForeignKey("users.id"), nullable=True)
    status = Column(String(24), nullable=False, default="open")  # open | investigating | resolved
    resolution_notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    resolved_at = Column(DateTime(timezone=True), nullable=True)

    case = relationship("RecoveryCase", back_populates="disputes")


class NudgeLog(Base):
    __tablename__ = "nudge_logs"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    case_id = Column(String(36), ForeignKey("recovery_cases.id"), nullable=False, index=True)
    channel = Column(String(24), nullable=False)  # sms | whatsapp | email
    recipient_masked = Column(String(128), nullable=False)
    message_body = Column(Text, nullable=False)
    payment_link = Column(String(512), nullable=True)
    # sent | deferred_quiet_hours | blocked_cap | blocked_opt_out
    status = Column(String(32), nullable=False, index=True)
    block_reason = Column(Text, nullable=True)
    scheduled_for = Column(DateTime(timezone=True), nullable=True)
    cost_inr = Column(Float, nullable=False, default=1.5)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class PaymentRecord(Base):
    __tablename__ = "payment_records"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    case_id = Column(String(36), ForeignKey("recovery_cases.id"), nullable=False, index=True)
    collected_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    payment_token = Column(String(64), unique=True, nullable=False, index=True)
    idempotency_key = Column(String(128), unique=True, nullable=False, index=True)
    # payment_link | field_upi | field_cash | bank_transfer
    mode = Column(String(32), nullable=False)
    amount = Column(Float, nullable=False)
    currency = Column(String(8), nullable=False, default="INR")
    # pending_gateway | gateway_confirmed | failed | quarantined
    status = Column(String(32), nullable=False, default="pending_gateway", index=True)
    gateway_reference = Column(String(128), nullable=True)
    receipt_number = Column(String(64), unique=True, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)

    case = relationship("RecoveryCase", back_populates="payments")


class GatewayWebhookEvent(Base):
    __tablename__ = "gateway_webhook_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_id = Column(String(128), unique=True, nullable=False, index=True)
    event_type = Column(String(64), nullable=False)
    payment_token = Column(String(64), nullable=True, index=True)
    signature_valid = Column(Boolean, nullable=False)
    payload_sha256 = Column(String(64), nullable=False)
    outcome = Column(String(64), nullable=False)
    error = Column(Text, nullable=True)
    raw_payload = Column(Text, nullable=False)
    received_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class LearningProposal(Base):
    __tablename__ = "learning_proposals"

    id = Column(String(36), primary_key=True, default=gen_uuid)
    title = Column(String(255), nullable=False)
    rationale = Column(Text, nullable=False)
    evidence_summary = Column(Text, nullable=False)
    current_weights_json = Column(Text, nullable=False)
    proposed_weights_json = Column(Text, nullable=False)
    # pending_review | approved | rejected
    status = Column(String(24), nullable=False, default="pending_review", index=True)
    reviewed_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    review_note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    actor_id = Column(String(36), nullable=True, index=True)
    actor_role = Column(String(32), nullable=True)
    case_id = Column(String(36), nullable=True, index=True)
    action = Column(String(64), nullable=False, index=True)
    detail = Column(Text, nullable=False)
    old_value = Column(Text, nullable=True)
    new_value = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
