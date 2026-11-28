import { NavViewId, SessionRole, StaffRoleName } from '../data/types';

export type TableName =
  | 'business'
  | 'application'
  | 'document'
  | 'transaction'
  | 'checklist_result'
  | 'cashflow_summary'
  | 'risk_indicator'
  | 'decision'
  | 'override_record'
  | 'status_history'
  | 'indicator_rule'
  | 'checklist_item'
  | 'app_user'
  | 'role'
  | 'audit_event'
  | 'customer_account'
  | 'customer_message'
  | 'external_request';

export type CrudAction = 'C' | 'R' | 'U' | 'D';

// Exact permission matrix from Appendix E.1
const STAFF_MATRIX: Record<StaffRoleName, Record<TableName, CrudAction[]>> = {
  credit_officer: {
    business: ['C', 'R', 'U'], // own and assigned
    application: ['C', 'R', 'U'],
    document: ['C', 'R', 'U'],
    transaction: ['C', 'R', 'U'],
    checklist_result: ['R'], // written by functions
    cashflow_summary: ['R'],
    risk_indicator: ['R'],
    decision: ['R'], // written only by recordDecision
    override_record: ['R'],
    status_history: ['R'],
    indicator_rule: ['R'],
    checklist_item: ['R'],
    app_user: ['R'], // own
    role: ['R'],
    audit_event: ['R'], // own actions
    customer_account: [],
    customer_message: ['C', 'R'],
    external_request: ['C', 'R'],
  },
  credit_manager: {
    business: ['R'],
    application: ['R'],
    document: ['R'],
    transaction: ['R'],
    checklist_result: ['R'],
    cashflow_summary: ['R'],
    risk_indicator: ['R'],
    decision: ['R'], // written by recordDecision
    override_record: ['R'],
    status_history: ['R'],
    indicator_rule: ['R'], // approves changes
    checklist_item: ['R'],
    app_user: ['R'],
    role: ['R'],
    audit_event: ['R'], // all
    customer_account: ['R'],
    customer_message: ['R'],
    external_request: ['R'],
  },
  risk_compliance: {
    business: ['R'],
    application: ['R'],
    document: ['R'],
    transaction: ['R'],
    checklist_result: ['R'],
    cashflow_summary: ['R'],
    risk_indicator: ['R'],
    decision: ['R'],
    override_record: ['R'],
    status_history: ['R'],
    indicator_rule: ['R', 'U'], // approve changes
    checklist_item: ['R', 'U'],
    app_user: ['R'], // own
    role: ['R'],
    audit_event: ['R'], // all
    customer_account: [],
    customer_message: [],
    external_request: ['R'],
  },
  it_admin: {
    // Administrator has NO access to applicant data (Appendix E.1)
    business: [],
    application: [],
    document: [],
    transaction: [],
    checklist_result: [],
    cashflow_summary: [],
    risk_indicator: [],
    decision: [],
    override_record: [],
    status_history: [],
    indicator_rule: ['C', 'U'], // changes need approval
    checklist_item: ['C', 'U'], // changes need approval
    app_user: ['C', 'R', 'U'],
    role: ['C', 'R', 'U'],
    audit_event: ['R'], // technical events only
    customer_account: ['R', 'U'], // can lock or unlock, cannot see applications
    customer_message: [],
    external_request: [],
  },
};

const CUSTOMER_ALLOWED_TABLES: Record<TableName, CrudAction[]> = {
  business: ['C', 'R'], // own only
  application: ['C', 'R', 'U'], // own only, U until submitted
  document: ['C', 'R'], // own only
  transaction: ['C', 'R'], // own only
  checklist_result: ['R'], // item status only for own
  cashflow_summary: [], // NEVER visible to customer
  risk_indicator: [], // NEVER visible to customer
  decision: ['R'], // own only, after recorded
  override_record: [], // NEVER visible to customer
  status_history: ['R'], // own only in plain words
  indicator_rule: [], // NEVER visible to customer
  checklist_item: ['R'],
  app_user: [],
  role: [],
  audit_event: [], // NEVER visible to customer
  customer_account: ['C', 'R'],
  customer_message: ['C', 'R'], // own only
  external_request: [],
};

export function hasTablePermission(
  role: SessionRole,
  table: TableName,
  action: CrudAction
): boolean {
  if (role === 'customer') {
    return CUSTOMER_ALLOWED_TABLES[table].includes(action);
  }
  return STAFF_MATRIX[role][table].includes(action);
}

export function canAccessApplicantData(role: SessionRole): boolean {
  return role !== 'it_admin';
}

export function canDecideRole(role: SessionRole): boolean {
  return role === 'credit_officer' || role === 'credit_manager';
}

export function canDecisionAmount(role: SessionRole, requestedAmount: number): boolean {
  if (role === 'credit_manager') return requestedAmount <= 500000;
  if (role === 'credit_officer') return requestedAmount <= 150000;
  return false;
}

export function canApproveRules(role: SessionRole): boolean {
  return role === 'risk_compliance' || role === 'credit_manager';
}

export function canViewReports(role: SessionRole): boolean {
  return role === 'credit_officer' || role === 'credit_manager' || role === 'risk_compliance';
}

export function canViewAudit(role: SessionRole): boolean {
  return role !== 'customer';
}

export function canAccessRoute(role: SessionRole, view: NavViewId): boolean {
  if (view === 'modules_overview') return true;
  if (role === 'customer') {
    return view === 'customer_portal';
  }
  switch (view) {
    case 'work_queue':
      return role !== 'it_admin';
    case 'new_application':
      return role === 'credit_officer';
    case 'application_detail':
      return role !== 'it_admin';
    case 'my_decisions':
      return role === 'credit_officer' || role === 'credit_manager';
    case 'reports':
      return canViewReports(role);
    case 'audit_viewer':
      return canViewAudit(role);
    case 'integrations':
      return role === 'credit_officer' || role === 'credit_manager' || role === 'risk_compliance';
    case 'administration':
      return role === 'it_admin' || role === 'risk_compliance' || role === 'credit_manager';
    case 'customer_portal':
      return false; // Staff cannot sign in as customer without switching to Customer Portal
    default:
      return false;
  }
}

export const ROLE_DISPLAY: Record<SessionRole, string> = {
  credit_officer: 'Credit Officer',
  credit_manager: 'SME Credit Manager',
  risk_compliance: 'Risk & Compliance',
  it_admin: 'IT Administrator',
  customer: 'Loan Customer',
};
