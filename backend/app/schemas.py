from datetime import date, datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str
    password: str


class CaseCreateRequest(BaseModel):
    loan_account_number: str
    borrower_name: str
    phone: str
    email: Optional[str] = None
    address: Optional[str] = None
    city: str
    state: str
    pin_code: str
    preferred_language: str = "en-IN"
    emi_amount: float = Field(gt=0)
    principal_outstanding: float = Field(gt=0)
    overdue_amount: float = Field(gt=0)
    dpd_days: int = Field(ge=0)
    missed_emis: int = Field(ge=0, default=1)
    due_date: Optional[date] = None


class AssignCaseRequest(BaseModel):
    agent_id: str
    reason: Optional[str] = "Manual manager assignment"


class NoteAndActivityRequest(BaseModel):
    activity_type: str = "visit"  # visit | call | note
    channel: Optional[str] = None
    outcome: Optional[str] = None
    note_text: str
    note_language: str = "en-IN"
    capture_mode: str = "typed"  # typed | voice_stt
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    gps_accuracy_m: Optional[float] = None
    location_label: Optional[str] = None
    ptp_amount: Optional[float] = None
    ptp_date: Optional[date] = None
    dispute_category: Optional[str] = None
    client_event_id: Optional[str] = None
    is_offline_captured: bool = False
    captured_at: Optional[datetime] = None


class SyncBatchRequest(BaseModel):
    events: List[dict]


class NudgeRequest(BaseModel):
    channel: str  # sms | whatsapp | email
    custom_message: Optional[str] = None
    include_payment_link: bool = True
    bypass_quiet_hours_for_test: bool = False


class PaymentInitiateRequest(BaseModel):
    mode: str = "payment_link"  # payment_link | field_upi | field_cash | bank_transfer
    amount: float = Field(gt=0)
    idempotency_key: Optional[str] = None


class DisputeCreateRequest(BaseModel):
    category: str  # billing_mismatch | already_paid | harassment | fraud
    description: str


class DisputeResolveRequest(BaseModel):
    status: str = "resolved"  # investigating | resolved
    resolution_notes: str


class PolicyUpdateRequest(BaseModel):
    default_missed_emis_threshold: Optional[int] = Field(default=None, ge=1, le=24)
    high_risk_threshold: Optional[float] = Field(default=None, ge=10, le=95)
    medium_risk_threshold: Optional[float] = Field(default=None, ge=5, le=80)
    quiet_hours_start: Optional[int] = Field(default=None, ge=0, le=23)
    quiet_hours_end: Optional[int] = Field(default=None, ge=0, le=23)
    max_nudges_per_day: Optional[int] = Field(default=None, ge=1, le=20)
    max_nudges_per_week: Optional[int] = Field(default=None, ge=1, le=50)
    data_retention_days: Optional[int] = Field(default=None, ge=30, le=3650)


class LearningReviewRequest(BaseModel):
    decision: str  # approved | rejected
    review_note: Optional[str] = ""
