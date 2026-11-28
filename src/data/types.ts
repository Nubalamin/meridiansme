export type StaffRoleName =
  | 'credit_officer'
  | 'credit_manager'
  | 'risk_compliance'
  | 'it_admin';

export type SessionRole = StaffRoleName | 'customer';

export type AppStatus =
  | 'draft'
  | 'submitted'
  | 'incomplete'
  | 'under_review'
  | 'financial_assessment'
  | 'risk_review'
  | 'pending_decision'
  | 'approved'
  | 'rejected'
  | 'withdrawn_or_closed';

export type QualityLabel = 'verified' | 'estimated' | 'unverified' | 'incomplete';

export type ChecklistState = 'complete' | 'missing' | 'unclear';

export type DocSource = 'cash_book' | 'mobile_money' | 'bank' | 'registration' | 'other';

export type IndicatorType =
  | 'income_decline'
  | 'expense_ratio'
  | 'debt_commitments'
  | 'pattern_change'
  | 'data_gaps';

export interface Role {
  role_id: string;
  role_name: StaffRoleName;
  display_name: string;
  decision_limit: number | null;
}

export interface AppUser {
  user_id: string;
  role_id: string;
  role_name: StaffRoleName;
  full_name: string;
  email: string;
  active: boolean;
}

export interface Business {
  business_id: string;
  legal_name: string;
  registration_no: string;
  tin: string | null;
  sector: string;
  owner_name: string;
  owner_ghana_card: string;
  owner_customer_id: string | null;
}

export interface Application {
  application_ref: string;
  business_id: string;
  product_type: string;
  requested_amount: number;
  purpose: string;
  submitted_at: string | null;
  current_status: AppStatus;
  captured_by: string;
  assigned_officer: string | null;
  source: 'customer_portal' | 'staff_entry';
  stated_yearly_sales?: number;
  days_open?: number;
}

export interface StatusHistory {
  history_id: string;
  application_ref: string;
  from_status: AppStatus | null;
  to_status: AppStatus;
  changed_by: string;
  changed_by_label: string;
  changed_at: string;
  note: string;
}

export interface ChecklistItem {
  item_id: string;
  application_type: string;
  description: string;
  required: boolean;
  version: number;
  match_source: DocSource | 'tin_or_reg' | 'ghana_card';
  approved: boolean;
  pending_description?: string;
}

export interface ChecklistResult {
  result_id: string;
  application_ref: string;
  item_id: string;
  state: ChecklistState;
  checked_at: string;
  note: string;
}

export interface DocumentRecord {
  document_id: string;
  application_ref: string;
  doc_type: string;
  source: DocSource;
  file_path: string;
  file_size_mb: number;
  file_ext: string;
  uploaded_by: string;
  uploaded_at: string;
  unclear_note?: string;
}

export interface Transaction {
  transaction_id: string;
  application_ref: string;
  document_id: string | null;
  txn_date: string;
  amount: number;
  direction: 'inflow' | 'outflow';
  category: string;
  source: DocSource;
  quality_label: QualityLabel;
  entered_by: string;
}

export interface CashflowSummary {
  summary_id: string;
  application_ref: string;
  month: string; // YYYY-MM
  month_label: string;
  total_inflow: number;
  total_outflow: number;
  net_cash_flow: number;
  quality_label: QualityLabel;
  quality_note: string;
  generated_at: string;
}

export interface IndicatorRule {
  rule_id: string;
  indicator_type: IndicatorType;
  title: string;
  parameter: string;
  value: number;
  unit: string;
  version: number;
  approved_by: string;
  pending_value?: number;
  pending_proposed_by?: string;
}

export interface RiskIndicator {
  indicator_id: string;
  application_ref: string;
  rule_id: string;
  indicator_type: IndicatorType;
  title: string;
  measured_value: number;
  measured_display: string;
  supporting_info: string[]; // transaction_ids or document_ids or external_request_ids
  evidence_summary: string;
  raised_at: string;
  review_state: 'open' | 'reviewed';
  reviewed_by: string | null;
  is_simulated_unverified?: boolean;
}

export interface Decision {
  decision_id: string;
  application_ref: string;
  decision: 'approved' | 'rejected';
  credit_limit: number;
  reasons: string;
  decided_by: string;
  decided_by_name: string;
  decided_at: string;
}

export interface OverrideRecord {
  override_id: string;
  indicator_id: string;
  decision_id: string | null;
  officer_id: string;
  action: 'followed' | 'overridden';
  reason: string;
  recorded_at: string;
}

export interface NotificationRecord {
  notification_id: string;
  application_ref: string;
  recipient_type: 'applicant' | 'staff';
  message_type: string;
  items_summary: string;
  sent_by: string;
  sent_at: string;
  delivery_state: 'simulated';
}

export interface ExternalRequest {
  request_id: string;
  application_ref: string;
  target: 'core_banking' | 'credit_bureau';
  requested_at: string;
  response_state: 'ok' | 'unavailable';
  simulated: true;
  payload: Record<string, unknown>;
}

export interface AuditEvent {
  event_id: number;
  entity_type: string;
  entity_id: string;
  action: string;
  old_value: unknown;
  new_value: unknown;
  user_id: string;
  user_label: string;
  event_time: string;
  detail: string;
  is_technical?: boolean;
}

export interface CustomerAccount {
  customer_id: string;
  full_name: string;
  mobile_no: string;
  email: string;
  password_hash: string;
  consent_version: string;
  consented_at: string;
  failed_attempts: number;
  locked_until: string | null;
  locked_by_admin: boolean;
  created_at: string;
}

export interface CustomerMessage {
  message_id: string;
  application_ref: string;
  direction: 'to_customer' | 'from_customer';
  sender_label: string;
  stage_label: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

export interface CreditDatabase {
  roles: Role[];
  app_users: AppUser[];
  businesses: Business[];
  applications: Application[];
  status_history: StatusHistory[];
  checklist_items: ChecklistItem[];
  checklist_results: ChecklistResult[];
  documents: DocumentRecord[];
  transactions: Transaction[];
  cashflow_summaries: CashflowSummary[];
  indicator_rules: IndicatorRule[];
  risk_indicators: RiskIndicator[];
  decisions: Decision[];
  override_records: OverrideRecord[];
  notifications: NotificationRecord[];
  external_requests: ExternalRequest[];
  audit_events: AuditEvent[];
  customer_accounts: CustomerAccount[];
  customer_messages: CustomerMessage[];
}

export interface ActiveSession {
  kind: 'staff' | 'customer';
  userId: string;
  role: SessionRole;
  fullName: string;
  roleLabel: string;
  email: string;
  lastActivityAt: number;
}

export type NavViewId =
  | 'modules_overview'
  | 'work_queue'
  | 'new_application'
  | 'application_detail'
  | 'my_decisions'
  | 'reports'
  | 'audit_viewer'
  | 'integrations'
  | 'administration'
  | 'customer_portal';

export type ApplicationTabId =
  | 'checklist'
  | 'documents'
  | 'financials'
  | 'risk_evidence'
  | 'decision'
  | 'history';
