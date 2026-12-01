export type UserRole = "agent" | "l1_manager" | "l2_manager" | "executive";

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  agent_type: string;
  city?: string;
  state?: string;
}

export interface RecoveryCase {
  id: string;
  loan_account_number: string;
  raw_loan_account_number?: string | null;
  borrower_name: string;
  phone_display: string;
  email_display: string;
  address_display: string;
  pii_masked: boolean;
  city: string;
  state: string;
  pin_code: string;
  preferred_language: string;
  emi_amount: number;
  principal_outstanding: number;
  overdue_amount: number;
  total_paid: number;
  dpd_days: number;
  dpd_bucket: string;
  missed_emis: number;
  is_default: boolean;
  due_date: string | null;
  risk_score: number;
  risk_tier: "high" | "medium" | "low";
  risk_reasons: string[];
  recommended_channel: "field_agent" | "telecall_digital" | "digital_self_cure";
  next_best_action: string;
  status: string;
  opted_out: boolean;
  assigned_agent_id: string | null;
  assigned_agent_name: string | null;
  allocation_reason: string | null;
  sentiment_label: "positive" | "neutral" | "negative";
  sentiment_score: number;
  created_at: string;
  updated_at: string;
}

export interface CaseActivity {
  id: string;
  case_id: string;
  actor_id: string | null;
  actor_name: string;
  activity_type: string;
  channel: string | null;
  outcome: string | null;
  note_text: string | null;
  note_language: string | null;
  capture_mode: string;
  sentiment_label: string | null;
  sentiment_score: number | null;
  extracted_reason: string | null;
  latitude: number | null;
  longitude: number | null;
  gps_accuracy_m: number | null;
  location_label: string | null;
  checked_in_at: string | null;
  is_offline_captured: boolean;
  synced_at: string | null;
  created_at: string;
}

export interface PromiseToPay {
  id: string;
  case_id: string;
  promised_amount: number;
  promised_date: string;
  status: "active" | "kept" | "broken";
  escalated_to_role: string | null;
  escalation_reason: string | null;
  notes: string | null;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  case_id: string;
  payment_token: string;
  mode: string;
  amount: number;
  currency: string;
  status: "pending_gateway" | "gateway_confirmed" | "failed" | "quarantined";
  gateway_reference: string | null;
  receipt_number: string | null;
  created_at: string;
  confirmed_at: string | null;
}

export interface DisputeTicket {
  id: string;
  case_id: string;
  category: string;
  description: string;
  owner_role: string;
  status: string;
  resolution_notes: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface NudgeLog {
  id: string;
  case_id: string;
  channel: string;
  recipient_masked: string;
  message_body: string;
  payment_link: string | null;
  status: string;
  block_reason: string | null;
  scheduled_for: string | null;
  cost_inr: number;
  created_at: string;
}

export interface CaseDetailPayload {
  case: RecoveryCase;
  activities: CaseActivity[];
  promises: PromiseToPay[];
  payments: PaymentRecord[];
  disputes: DisputeTicket[];
  nudges: NudgeLog[];
}

export interface OfflineQueuedEvent {
  client_event_id: string;
  case_id: string;
  borrower_name: string;
  activity_type: string;
  outcome: string;
  note_text: string;
  note_language: string;
  capture_mode: string;
  latitude?: number;
  longitude?: number;
  gps_accuracy_m?: number;
  location_label?: string;
  ptp_amount?: number;
  ptp_date?: string;
  dispute_category?: string;
  captured_at: string;
}
