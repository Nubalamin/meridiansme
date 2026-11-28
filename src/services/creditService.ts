import {
  ActiveSession,
  AppStatus,
  Application,
  AuditEvent,
  Business,
  CashflowSummary,
  ChecklistResult,
  ChecklistState,
  CreditDatabase,
  CustomerAccount,
  Decision,
  DocSource,
  DocumentRecord,
  ExternalRequest,
  IndicatorRule,
  OverrideRecord,
  QualityLabel,
  RiskIndicator,
  Transaction,
} from '../data/types';
import {
  canAccessApplicantData,
  canApproveRules,
  canDecideRole,
  canDecisionAmount,
  hasTablePermission,
} from './permissions';
import {
  CONSENT_VERSION,
  hashDemoPassword,
  validateFileUpload,
  validateGhanaCard,
  validateLoanAmount,
  validatePassword,
  validateRegistrationNo,
  validateTin,
} from './validation';

export interface ServiceOutcome<T = undefined> {
  ok: boolean;
  db: CreditDatabase;
  data?: T;
  error?: string;
  message?: string;
}

const OPEN_STATUSES: AppStatus[] = [
  'draft',
  'submitted',
  'incomplete',
  'under_review',
  'financial_assessment',
  'risk_review',
  'pending_decision',
];

const ALLOWED_TRANSITIONS: Record<AppStatus, AppStatus[]> = {
  draft: ['submitted', 'withdrawn_or_closed'],
  submitted: ['incomplete', 'under_review', 'withdrawn_or_closed'],
  incomplete: ['submitted', 'under_review', 'withdrawn_or_closed'],
  under_review: ['incomplete', 'financial_assessment', 'withdrawn_or_closed'],
  financial_assessment: ['incomplete', 'risk_review', 'pending_decision', 'withdrawn_or_closed'],
  risk_review: ['incomplete', 'financial_assessment', 'pending_decision', 'withdrawn_or_closed'],
  pending_decision: ['risk_review', 'withdrawn_or_closed'], // approved/rejected ONLY via recordDecision
  approved: [],
  rejected: [],
  withdrawn_or_closed: [],
};

export const STATUS_LABELS: Record<AppStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  incomplete: 'Incomplete',
  under_review: 'Under review',
  financial_assessment: 'Financial assessment',
  risk_review: 'Risk review',
  pending_decision: 'Pending decision',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn_or_closed: 'Withdrawn or closed',
};

function nextEventId(db: CreditDatabase): number {
  if (db.audit_events.length === 0) return 1;
  return Math.max(...db.audit_events.map((e) => e.event_id)) + 1;
}

function appendAudit(
  db: CreditDatabase,
  params: {
    entity_type: string;
    entity_id: string;
    action: string;
    old_value: unknown;
    new_value: unknown;
    user_id: string;
    user_label: string;
    detail: string;
    is_technical?: boolean;
  }
): CreditDatabase {
  const evt: AuditEvent = {
    event_id: nextEventId(db),
    entity_type: params.entity_type,
    entity_id: params.entity_id,
    action: params.action,
    old_value: params.old_value,
    new_value: params.new_value,
    user_id: params.user_id,
    user_label: params.user_label,
    event_time: new Date().toISOString(),
    detail: params.detail,
    is_technical: params.is_technical ?? false,
  };
  return {
    ...db,
    audit_events: [evt, ...db.audit_events],
  };
}

function nextApplicationRef(db: CreditDatabase): string {
  const nums = db.applications
    .map((a) => parseInt(a.application_ref.replace('MCB-', ''), 10))
    .filter((n) => !Number.isNaN(n));
  const max = nums.length > 0 ? Math.max(...nums) : 0;
  return `MCB-${String(max + 1).padStart(4, '0')}`;
}

export function logRefusedAccess(
  db: CreditDatabase,
  session: ActiveSession,
  entityType: string,
  entityId: string,
  detail: string
): CreditDatabase {
  return appendAudit(db, {
    entity_type: entityType,
    entity_id: entityId,
    action: 'Access refused',
    old_value: null,
    new_value: { attempted_role: session.role, entity_id: entityId },
    user_id: session.userId,
    user_label: session.fullName,
    detail,
    is_technical: true,
  });
}

// ============================================================================
// MODULE 1: APPLICATION MANAGEMENT (createApplication, updateBusiness)
// ============================================================================

export interface CreateApplicationInput {
  legal_name: string;
  registration_no: string;
  owner_name: string;
  owner_ghana_card: string;
  tin?: string;
  sector?: string;
  product_type?: string;
  requested_amount: number;
  purpose: string;
  stated_yearly_sales?: number;
  asDraft?: boolean;
}

export function createApplication(
  db: CreditDatabase,
  session: ActiveSession,
  input: CreateApplicationInput
): ServiceOutcome<Application> {
  if (!hasTablePermission(session.role, 'application', 'C')) {
    const logged = logRefusedAccess(
      db,
      session,
      'application',
      'NEW',
      `${session.fullName} (${session.roleLabel}) attempted to create an application without permission`
    );
    return { ok: false, db: logged, error: 'You do not have permission to create an application.' };
  }

  if (!input.legal_name.trim()) {
    return { ok: false, db, error: 'Business name is required.' };
  }
  const regCheck = validateRegistrationNo(input.registration_no);
  if (!regCheck.valid) return { ok: false, db, error: regCheck.error };

  const cardCheck = validateGhanaCard(input.owner_ghana_card);
  if (!cardCheck.valid) return { ok: false, db, error: cardCheck.error };

  const tinCheck = validateTin(input.tin);
  if (!tinCheck.valid) return { ok: false, db, error: tinCheck.error };

  const amtCheck = validateLoanAmount(input.requested_amount);
  if (!amtCheck.valid) return { ok: false, db, error: amtCheck.error };

  if (!input.purpose.trim()) {
    return { ok: false, db, error: 'Loan purpose is required.' };
  }

  const normalizedReg = input.registration_no.trim().toUpperCase();
  const existingBus = db.businesses.find(
    (b) => b.registration_no.toUpperCase() === normalizedReg
  );
  if (existingBus) {
    const openApp = db.applications.find(
      (a) => a.business_id === existingBus.business_id && OPEN_STATUSES.includes(a.current_status)
    );
    if (openApp) {
      return {
        ok: false,
        db,
        error: `This business already has an open application (${openApp.application_ref}).`,
      };
    }
  }

  const now = new Date().toISOString();
  const businessId = existingBus?.business_id ?? `bus-${Date.now()}`;
  const newBus: Business = existingBus ?? {
    business_id: businessId,
    legal_name: input.legal_name.trim(),
    registration_no: normalizedReg,
    tin: input.tin?.trim() ? input.tin.trim().toUpperCase() : null,
    sector: input.sector?.trim() || 'SME Trade & Services',
    owner_name: input.owner_name.trim() || input.legal_name.trim(),
    owner_ghana_card: input.owner_ghana_card.trim().toUpperCase(),
    owner_customer_id: session.role === 'customer' ? session.userId : null,
  };

  const appRef = nextApplicationRef(db);
  const initialStatus: AppStatus = input.asDraft ? 'draft' : 'submitted';
  const newApp: Application = {
    application_ref: appRef,
    business_id: businessId,
    product_type: input.product_type || 'SME Working Capital',
    requested_amount: input.requested_amount,
    purpose: input.purpose.trim(),
    submitted_at: input.asDraft ? null : now,
    current_status: initialStatus,
    captured_by: session.userId,
    assigned_officer: session.role === 'credit_officer' ? session.userId : 'usr-efua',
    source: session.role === 'customer' ? 'customer_portal' : 'staff_entry',
    stated_yearly_sales: input.stated_yearly_sales,
    days_open: 0,
  };

  let nextDb: CreditDatabase = {
    ...db,
    businesses: existingBus ? db.businesses : [...db.businesses, newBus],
    applications: [newApp, ...db.applications],
    status_history: [
      ...db.status_history,
      {
        history_id: `sh-${Date.now()}`,
        application_ref: appRef,
        from_status: null,
        to_status: initialStatus,
        changed_by: session.userId,
        changed_by_label: session.fullName,
        changed_at: now,
        note: input.asDraft ? 'Saved as draft' : 'Application submitted',
      },
    ],
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'application',
    entity_id: appRef,
    action: input.asDraft ? 'Draft saved' : 'Created',
    old_value: null,
    new_value: {
      legal_name: newBus.legal_name,
      registration_no: newBus.registration_no,
      requested_amount: newApp.requested_amount,
      status: initialStatus,
    },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `${input.asDraft ? 'Draft' : 'Application'} ${appRef} created for ${newBus.legal_name} (GHS ${newApp.requested_amount.toLocaleString()})`,
  });

  if (!input.asDraft) {
    const checked = runCompletenessCheck(nextDb, session, appRef, true);
    nextDb = checked.db;
  }

  return {
    ok: true,
    db: nextDb,
    data: nextDb.applications.find((a) => a.application_ref === appRef) ?? newApp,
    message: input.asDraft
      ? `Draft ${appRef} saved.`
      : `Application ${appRef} submitted.`,
  };
}

export function updateBusiness(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string,
  updates: {
    legal_name?: string;
    registration_no?: string;
    tin?: string | null;
    owner_ghana_card?: string;
    requested_amount?: number;
  },
  reason: string
): ServiceOutcome {
  if (!hasTablePermission(session.role, 'business', 'U')) {
    const logged = logRefusedAccess(
      db,
      session,
      'business',
      applicationRef,
      `${session.fullName} tried to correct business details without update permission`
    );
    return { ok: false, db: logged, error: 'You do not have permission to edit business details.' };
  }

  if (!reason.trim()) {
    return { ok: false, db, error: 'A reason is required to change this value' };
  }

  const app = db.applications.find((a) => a.application_ref === applicationRef);
  if (!app) return { ok: false, db, error: 'Application not found.' };

  const bus = db.businesses.find((b) => b.business_id === app.business_id);
  if (!bus) return { ok: false, db, error: 'Business record not found.' };

  if (updates.registration_no !== undefined) {
    const rc = validateRegistrationNo(updates.registration_no);
    if (!rc.valid) return { ok: false, db, error: rc.error };
  }
  if (updates.owner_ghana_card !== undefined) {
    const gc = validateGhanaCard(updates.owner_ghana_card);
    if (!gc.valid) return { ok: false, db, error: gc.error };
  }
  if (updates.tin !== undefined) {
    const tc = validateTin(updates.tin);
    if (!tc.valid) return { ok: false, db, error: tc.error };
  }
  if (updates.requested_amount !== undefined) {
    const ac = validateLoanAmount(updates.requested_amount);
    if (!ac.valid) return { ok: false, db, error: ac.error };
  }

  const oldValues: Record<string, unknown> = {};
  const newValues: Record<string, unknown> = {};
  const details: string[] = [];

  const nextBus = { ...bus };
  if (updates.registration_no && updates.registration_no.toUpperCase() !== bus.registration_no) {
    oldValues.registration_no = bus.registration_no;
    newValues.registration_no = updates.registration_no.toUpperCase();
    details.push(`Registration no. ${bus.registration_no} to ${updates.registration_no.toUpperCase()}`);
    nextBus.registration_no = updates.registration_no.toUpperCase();
  }
  if (updates.legal_name && updates.legal_name.trim() !== bus.legal_name) {
    oldValues.legal_name = bus.legal_name;
    newValues.legal_name = updates.legal_name.trim();
    details.push(`Business name ${bus.legal_name} to ${updates.legal_name.trim()}`);
    nextBus.legal_name = updates.legal_name.trim();
  }
  if (updates.tin !== undefined && (updates.tin || null) !== bus.tin) {
    oldValues.tin = bus.tin;
    newValues.tin = updates.tin ? updates.tin.toUpperCase() : null;
    details.push(`TIN ${bus.tin ?? 'none'} to ${nextBus.tin ?? 'none'}`);
    nextBus.tin = nextBus.tin ?? null;
  }
  if (updates.owner_ghana_card && updates.owner_ghana_card.toUpperCase() !== bus.owner_ghana_card) {
    oldValues.owner_ghana_card = bus.owner_ghana_card;
    newValues.owner_ghana_card = updates.owner_ghana_card.toUpperCase();
    details.push(`Ghana Card updated`);
    nextBus.owner_ghana_card = updates.owner_ghana_card.toUpperCase();
  }

  const nextApp = { ...app };
  if (updates.requested_amount !== undefined && updates.requested_amount !== app.requested_amount) {
    oldValues.requested_amount = app.requested_amount;
    newValues.requested_amount = updates.requested_amount;
    details.push(`Requested amount GHS ${app.requested_amount.toLocaleString()} to GHS ${updates.requested_amount.toLocaleString()}`);
    nextApp.requested_amount = updates.requested_amount;
  }

  if (details.length === 0) {
    return { ok: false, db, error: 'No fields were changed.' };
  }

  const now = new Date().toISOString();
  let nextDb: CreditDatabase = {
    ...db,
    businesses: db.businesses.map((b) => (b.business_id === bus.business_id ? nextBus : b)),
    applications: db.applications.map((a) => (a.application_ref === applicationRef ? nextApp : a)),
    status_history: [
      ...db.status_history,
      {
        history_id: `sh-${Date.now()}`,
        application_ref: applicationRef,
        from_status: app.current_status,
        to_status: app.current_status,
        changed_by: session.userId,
        changed_by_label: session.fullName,
        changed_at: now,
        note: `Correction: ${details.join('; ')} (${reason.trim()})`,
      },
    ],
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'business',
    entity_id: applicationRef,
    action: 'Correction',
    old_value: oldValues,
    new_value: { ...newValues, reason: reason.trim() },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `${details.join('; ')} — Reason: ${reason.trim()}`,
  });

  // Recompute completeness, cash flow, and indicators straight away (Scene 9 & D.2)
  const chkRes = runCompletenessCheck(nextDb, session, applicationRef, true);
  nextDb = chkRes.db;
  const cfRes = buildCashflow(nextDb, session, applicationRef);
  nextDb = cfRes.db;
  const indRes = computeIndicators(nextDb, session, applicationRef);
  nextDb = indRes.db;

  return {
    ok: true,
    db: nextDb,
    message: 'Saved. Checklist and summaries recomputed. History shows the old and new value.',
  };
}

// ============================================================================
// MODULE 2: DOCUMENT MANAGEMENT (recordDocumentDetails, addTransaction, importCsv)
// ============================================================================

export function recordDocumentDetails(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string,
  input: {
    doc_type: string;
    source: DocSource;
    file_name: string;
    file_size_bytes: number;
    unclear_note?: string;
  }
): ServiceOutcome<DocumentRecord> {
  if (!hasTablePermission(session.role, 'document', 'C')) {
    const logged = logRefusedAccess(
      db,
      session,
      'document',
      applicationRef,
      `${session.fullName} attempted to upload document without permission`
    );
    return { ok: false, db: logged, error: 'You do not have permission to add documents.' };
  }

  const app = db.applications.find((a) => a.application_ref === applicationRef);
  if (!app) return { ok: false, db, error: 'Application not found.' };

  if (session.role === 'customer') {
    const bus = db.businesses.find((b) => b.business_id === app.business_id);
    if (!bus || bus.owner_customer_id !== session.userId) {
      const logged = logRefusedAccess(db, session, 'document', applicationRef, 'Customer attempted to modify another customer application');
      return { ok: false, db: logged, error: 'Access refused.' };
    }
    if (app.current_status === 'approved' || app.current_status === 'rejected') {
      return { ok: false, db, error: 'Documents cannot be added after a decision has been recorded.' };
    }
  }

  if (!input.source) {
    return { ok: false, db, error: 'Choose where this document came from' };
  }

  const fileCheck = validateFileUpload(input.file_name, input.file_size_bytes, session.role !== 'customer');
  if (!fileCheck.valid) {
    return { ok: false, db, error: fileCheck.error };
  }

  const ext = input.file_name.split('.').pop()?.toLowerCase() ?? 'pdf';
  const doc: DocumentRecord = {
    document_id: `doc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    application_ref: applicationRef,
    doc_type: input.doc_type.trim() || input.file_name,
    source: input.source,
    file_path: input.file_name,
    file_size_mb: Number((input.file_size_bytes / (1024 * 1024)).toFixed(2)),
    file_ext: ext,
    uploaded_by: session.userId,
    uploaded_at: new Date().toISOString(),
    unclear_note: input.unclear_note,
  };

  let nextDb: CreditDatabase = {
    ...db,
    documents: [...db.documents, doc],
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'document',
    entity_id: applicationRef,
    action: 'Document recorded',
    old_value: null,
    new_value: { file_path: doc.file_path, source: doc.source, doc_type: doc.doc_type },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `Recorded ${doc.doc_type} (${doc.file_path}, source: ${doc.source})`,
  });

  // Automatically re-run completeness check when new documents are added (Scene 5 & Scene C5)
  const checked = runCompletenessCheck(nextDb, session, applicationRef, true);
  nextDb = checked.db;

  return { ok: true, db: nextDb, data: doc, message: 'Document details recorded and checklist updated.' };
}

export function addTransaction(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string,
  input: {
    txn_date: string;
    amount: number;
    direction: 'inflow' | 'outflow';
    category: string;
    source: DocSource;
    quality_label: QualityLabel;
    document_id?: string | null;
  }
): ServiceOutcome<Transaction> {
  if (!hasTablePermission(session.role, 'transaction', 'C')) {
    return { ok: false, db, error: 'You do not have permission to add transactions.' };
  }
  if (!input.txn_date) return { ok: false, db, error: 'Transaction date is required.' };
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, db, error: 'Transaction amount must be greater than 0.' };
  }
  if (!input.category.trim()) return { ok: false, db, error: 'Category is required.' };
  if (!input.quality_label) return { ok: false, db, error: 'Quality label is required' };

  const txn: Transaction = {
    transaction_id: `txn-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    application_ref: applicationRef,
    document_id: input.document_id ?? null,
    txn_date: input.txn_date,
    amount: input.amount,
    direction: input.direction,
    category: input.category.trim(),
    source: input.source,
    quality_label: input.quality_label,
    entered_by: session.userId,
  };

  let nextDb: CreditDatabase = {
    ...db,
    transactions: [...db.transactions, txn],
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'transaction',
    entity_id: applicationRef,
    action: 'Transaction added',
    old_value: null,
    new_value: { amount: txn.amount, direction: txn.direction, quality_label: txn.quality_label },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `Added ${txn.direction} of GHS ${txn.amount.toLocaleString()} (${txn.category}, ${txn.quality_label})`,
  });

  nextDb = buildCashflow(nextDb, session, applicationRef).db;
  nextDb = computeIndicators(nextDb, session, applicationRef).db;

  return { ok: true, db: nextDb, data: txn, message: 'Transaction added and cash flow recomputed.' };
}

export function updateTransactionQualityOrCategory(
  db: CreditDatabase,
  session: ActiveSession,
  transactionId: string,
  updates: { quality_label?: QualityLabel; category?: string }
): ServiceOutcome {
  if (!hasTablePermission(session.role, 'transaction', 'U')) {
    return { ok: false, db, error: 'You do not have permission to edit transactions.' };
  }
  const existing = db.transactions.find((t) => t.transaction_id === transactionId);
  if (!existing) return { ok: false, db, error: 'Transaction not found.' };
  if (updates.quality_label !== undefined && !updates.quality_label) {
    return { ok: false, db, error: 'Quality label is required' };
  }

  const updated: Transaction = {
    ...existing,
    quality_label: updates.quality_label ?? existing.quality_label,
    category: updates.category?.trim() || existing.category,
  };

  let nextDb: CreditDatabase = {
    ...db,
    transactions: db.transactions.map((t) => (t.transaction_id === transactionId ? updated : t)),
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'transaction',
    entity_id: existing.application_ref,
    action: 'Transaction updated',
    old_value: { quality_label: existing.quality_label, category: existing.category },
    new_value: { quality_label: updated.quality_label, category: updated.category },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `Updated ${transactionId} label from ${existing.quality_label} to ${updated.quality_label}`,
  });

  nextDb = buildCashflow(nextDb, session, existing.application_ref).db;
  nextDb = computeIndicators(nextDb, session, existing.application_ref).db;

  return { ok: true, db: nextDb, message: 'Transaction updated.' };
}

export function importCsvTransactions(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string,
  csvText: string,
  source: DocSource,
  defaultQuality: QualityLabel
): ServiceOutcome<number> {
  if (!hasTablePermission(session.role, 'transaction', 'C')) {
    return { ok: false, db, error: 'Permission denied.' };
  }
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return { ok: false, db, error: 'CSV file is empty.' };
  }

  const parsed: Transaction[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim());
    if (i === 0 && cols[0].toLowerCase().includes('date')) continue; // skip header
    if (cols.length < 4) continue;
    const [txn_date, amountRaw, dirRaw, category, qualRaw] = cols;
    const amount = Number(amountRaw);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, db, error: `Invalid amount on row ${i + 1}: "${amountRaw}". Must be > 0.` };
    }
    const direction = dirRaw.toLowerCase() === 'outflow' ? 'outflow' : 'inflow';
    const qLower = (qualRaw || defaultQuality).toLowerCase();
    const quality: QualityLabel = (['verified', 'estimated', 'unverified', 'incomplete'] as QualityLabel[]).includes(
      qLower as QualityLabel
    )
      ? (qLower as QualityLabel)
      : defaultQuality;

    parsed.push({
      transaction_id: `txn-csv-${Date.now()}-${i}`,
      application_ref: applicationRef,
      document_id: null,
      txn_date,
      amount,
      direction,
      category: category || 'Imported entry',
      source,
      quality_label: quality,
      entered_by: session.userId,
    });
  }

  if (parsed.length === 0) {
    return { ok: false, db, error: 'No valid transaction rows found. Format: YYYY-MM-DD,amount,inflow|outflow,category,quality' };
  }

  let nextDb: CreditDatabase = {
    ...db,
    transactions: [...db.transactions, ...parsed],
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'transaction',
    entity_id: applicationRef,
    action: 'CSV imported',
    old_value: null,
    new_value: { rows_imported: parsed.length, source },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `Imported ${parsed.length} transactions from CSV (${source})`,
  });

  nextDb = buildCashflow(nextDb, session, applicationRef).db;
  nextDb = computeIndicators(nextDb, session, applicationRef).db;

  return { ok: true, db: nextDb, data: parsed.length, message: `Imported ${parsed.length} transaction rows.` };
}

// ============================================================================
// MODULE 3: COMPLETENESS CHECKING (runCompletenessCheck)
// ============================================================================

export function runCompletenessCheck(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string,
  silentTransition = false
): ServiceOutcome<ChecklistResult[]> {
  const app = db.applications.find((a) => a.application_ref === applicationRef);
  if (!app) return { ok: false, db, error: 'Application not found.' };

  if (session.role === 'it_admin') {
    const logged = logRefusedAccess(db, session, 'checklist_result', applicationRef, 'IT Admin attempted completeness check');
    return { ok: false, db: logged, error: 'Access refused.' };
  }

  const bus = db.businesses.find((b) => b.business_id === app.business_id);
  const docs = db.documents.filter((d) => d.application_ref === applicationRef);
  const discrepancies = detectCashflowDiscrepancies(db, applicationRef);
  const now = new Date().toISOString();

  const newResults: ChecklistResult[] = db.checklist_items
    .filter((item) => item.approved)
    .map((item) => {
      let state: ChecklistState = 'missing';
      let note = 'Item not yet provided';

      if (item.match_source === 'ghana_card') {
        if (bus && validateGhanaCard(bus.owner_ghana_card).valid) {
          state = 'complete';
          note = 'Valid Ghana Card format on record';
        }
      } else if (item.match_source === 'tin_or_reg') {
        if (bus?.tin) {
          state = 'complete';
          note = 'TIN recorded';
        } else {
          state = 'missing';
          note = 'Tax ID (TIN) missing';
        }
      } else {
        const matchingDocs = docs.filter((d) => d.source === item.match_source);
        if (matchingDocs.length > 0) {
          const latestDoc = matchingDocs[matchingDocs.length - 1];
          if (latestDoc.unclear_note && latestDoc.unclear_note.trim().length > 0) {
            state = 'unclear';
            note = latestDoc.unclear_note;
          } else if (item.match_source === 'cash_book' && discrepancies.length > 0) {
            state = 'unclear';
            note = discrepancies[0];
          } else {
            state = 'complete';
            note = `${latestDoc.file_path} on file`;
          }
        }
      }

      return {
        result_id: `cr-${applicationRef}-${item.item_id}`,
        application_ref: applicationRef,
        item_id: item.item_id,
        state,
        checked_at: now,
        note,
      };
    });

  const filteredExisting = db.checklist_results.filter(
    (r) => r.application_ref !== applicationRef
  );

  let nextDb: CreditDatabase = {
    ...db,
    checklist_results: [...filteredExisting, ...newResults],
  };

  const hasGap = newResults.some((r) => r.state === 'missing' || r.state === 'unclear');
  const prevStatus = app.current_status;

  // Never reject for missing items! Transition to incomplete or under_review
  let targetStatus = prevStatus;
  if (prevStatus !== 'approved' && prevStatus !== 'rejected' && prevStatus !== 'withdrawn_or_closed') {
    if (hasGap && (prevStatus === 'submitted' || prevStatus === 'under_review' || prevStatus === 'incomplete')) {
      targetStatus = 'incomplete';
    } else if (!hasGap && (prevStatus === 'submitted' || prevStatus === 'incomplete')) {
      targetStatus = 'under_review';
    }
  }

  if (targetStatus !== prevStatus) {
    const gapItems = newResults
      .filter((r) => r.state !== 'complete')
      .map((r) => {
        const desc = db.checklist_items.find((i) => i.item_id === r.item_id)?.description ?? r.item_id;
        return `${desc} (${r.state})`;
      });

    nextDb = {
      ...nextDb,
      applications: nextDb.applications.map((a) =>
        a.application_ref === applicationRef ? { ...a, current_status: targetStatus } : a
      ),
      status_history: [
        ...nextDb.status_history,
        {
          history_id: `sh-${Date.now()}-${Math.floor(Math.random() * 100)}`,
          application_ref: applicationRef,
          from_status: prevStatus,
          to_status: targetStatus,
          changed_by: 'system',
          changed_by_label: 'System',
          changed_at: now,
          note: hasGap
            ? `Incomplete (not rejected): ${gapItems.join(', ')}`
            : 'All required checklist items complete',
        },
      ],
    };

    if (app.source === 'customer_portal') {
      nextDb = {
        ...nextDb,
        customer_messages: [
          ...nextDb.customer_messages,
          {
            message_id: `msg-${Date.now()}`,
            application_ref: applicationRef,
            direction: 'to_customer',
            sender_label: 'Meridian credit team',
            stage_label: STATUS_LABELS[targetStatus],
            body: hasGap
              ? `The completeness check ran on ${applicationRef}. Items needing attention: ${gapItems.join('; ')}. Your application has not been rejected.`
              : `The check ran again. All required items for ${applicationRef} are now complete.`,
            created_at: now,
            read_at: null,
          },
        ],
      };
    }
  }

  if (!silentTransition) {
    nextDb = appendAudit(nextDb, {
      entity_type: 'checklist_result',
      entity_id: applicationRef,
      action: 'Completeness check',
      old_value: { status: prevStatus },
      new_value: {
        status: targetStatus,
        complete: newResults.filter((r) => r.state === 'complete').length,
        missing: newResults.filter((r) => r.state === 'missing').length,
        unclear: newResults.filter((r) => r.state === 'unclear').length,
      },
      user_id: session.userId,
      user_label: session.fullName,
      detail: `Completeness check completed for ${applicationRef}: status ${STATUS_LABELS[targetStatus]}`,
    });
  }

  return {
    ok: true,
    db: nextDb,
    data: newResults,
    message: hasGap
      ? 'Completeness check finished: missing or unclear items flagged (application is NOT rejected).'
      : 'All 6 required checklist items are now complete.',
  };
}

// ============================================================================
// MODULE 4: FINANCIAL ASSESSMENT (buildCashflow, detectCashflowDiscrepancies)
// ============================================================================

export function detectCashflowDiscrepancies(
  db: CreditDatabase,
  applicationRef: string
): string[] {
  const warnings: string[] = [];
  const txns = db.transactions.filter((t) => t.application_ref === applicationRef);

  const monthNames: Record<string, string> = {
    '04': 'April',
    '05': 'May',
    '06': 'June',
    '07': 'July',
    '08': 'August',
    '09': 'September',
    '10': 'October',
    '11': 'November',
  };

  // Compare cash_book vs mobile_money inflows per month
  const months = Array.from(new Set(txns.map((t) => t.txn_date.slice(0, 7)))).sort();
  for (const m of months) {
    const mTxns = txns.filter((t) => t.txn_date.startsWith(m) && t.direction === 'inflow');
    const cashTotal = mTxns
      .filter((t) => t.source === 'cash_book')
      .reduce((s, t) => s + t.amount, 0);
    const momoTotal = mTxns
      .filter((t) => t.source === 'mobile_money')
      .reduce((s, t) => s + t.amount, 0);

    if (cashTotal > 0 && momoTotal > 0) {
      const diff = Math.abs(cashTotal - momoTotal);
      if (diff >= 5000) {
        const mLabel = monthNames[m.slice(5, 7)] ?? m;
        warnings.push(
          `Cash book total differs from mobile money by GHS ${diff.toLocaleString()} in ${mLabel}. Review before relying on this summary.`
        );
      }
    }
  }

  // Stated yearly sales vs annualized statement inflows (>10% flagged for review)
  const app = db.applications.find((a) => a.application_ref === applicationRef);
  if (app?.stated_yearly_sales && months.length > 0) {
    const totalInflows = txns
      .filter((t) => t.direction === 'inflow')
      .reduce((s, t) => s + t.amount, 0);
    const annualized = (totalInflows / months.length) * 12;
    if (annualized > 0) {
      const variancePct = Math.abs(app.stated_yearly_sales - annualized) / annualized;
      if (variancePct > 0.1) {
        warnings.push(
          `Stated yearly sales (GHS ${app.stated_yearly_sales.toLocaleString()}) differ from annualised statements (GHS ${Math.round(
            annualized
          ).toLocaleString()}) by ${Math.round(variancePct * 100)}% (>10% flagged for officer review).`
        );
      }
    }
  }

  return warnings;
}

export function buildCashflow(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string
): ServiceOutcome<CashflowSummary[]> {
  if (!canAccessApplicantData(session.role)) {
    return { ok: false, db, error: 'Access refused.' };
  }

  const qualityRank: Record<QualityLabel, number> = {
    incomplete: 0,
    unverified: 1,
    estimated: 2,
    verified: 3,
  };
  const monthNames: Record<string, string> = {
    '04': 'Apr',
    '05': 'May',
    '06': 'Jun',
    '07': 'Jul',
    '08': 'Aug',
    '09': 'Sep',
    '10': 'Oct',
    '11': 'Nov',
  };

  const txns = db.transactions.filter((t) => t.application_ref === applicationRef);
  const byMonth = new Map<string, Transaction[]>();
  for (const t of txns) {
    const ym = t.txn_date.slice(0, 7);
    const arr = byMonth.get(ym) ?? [];
    arr.push(t);
    byMonth.set(ym, arr);
  }

  const now = new Date().toISOString();
  const summaries: CashflowSummary[] = Array.from(byMonth.keys())
    .sort()
    .map((ym, idx) => {
      const rows = byMonth.get(ym)!;
      const inflow = rows.filter((r) => r.direction === 'inflow').reduce((s, r) => s + r.amount, 0);
      const outflow = rows.filter((r) => r.direction === 'outflow').reduce((s, r) => s + r.amount, 0);
      let weakest: QualityLabel = 'verified';
      for (const r of rows) {
        if (qualityRank[r.quality_label] < qualityRank[weakest]) {
          weakest = r.quality_label;
        }
      }
      const affected = rows.filter((r) => r.quality_label === weakest).length;
      const pct = Math.round((affected / rows.length) * 100);
      return {
        summary_id: `sum-${applicationRef}-${idx + 1}`,
        application_ref: applicationRef,
        month: ym,
        month_label: monthNames[ym.slice(5, 7)] ?? ym,
        total_inflow: inflow,
        total_outflow: outflow,
        net_cash_flow: inflow - outflow,
        quality_label: weakest,
        quality_note:
          weakest === 'verified'
            ? `100% of ${rows.length} rows verified`
            : `${pct}% (${affected}/${rows.length} rows) ${weakest}`,
        generated_at: now,
      };
    });

  const nextDb: CreditDatabase = {
    ...db,
    cashflow_summaries: [
      ...db.cashflow_summaries.filter((s) => s.application_ref !== applicationRef),
      ...summaries,
    ],
  };

  return { ok: true, db: nextDb, data: summaries };
}

// ============================================================================
// MODULE 5: RISK EVIDENCE (computeIndicators)
// ============================================================================

export function computeIndicators(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string
): ServiceOutcome<RiskIndicator[]> {
  if (!canAccessApplicantData(session.role)) {
    return { ok: false, db, error: 'Access refused.' };
  }

  const summaries = db.cashflow_summaries
    .filter((s) => s.application_ref === applicationRef)
    .sort((a, b) => a.month.localeCompare(b.month));
  const txns = db.transactions.filter((t) => t.application_ref === applicationRef);
  const bureauReqs = db.external_requests.filter(
    (e) => e.application_ref === applicationRef && e.target === 'credit_bureau'
  );
  const discrepancies = detectCashflowDiscrepancies(db, applicationRef);
  const checklistGaps = db.checklist_results.filter(
    (c) => c.application_ref === applicationRef && c.state !== 'complete'
  );

  const now = new Date().toISOString();
  const indicators: RiskIndicator[] = [];

  // 1. Expense ratio
  const expenseRule = db.indicator_rules.find((r) => r.indicator_type === 'expense_ratio');
  const totalIn = summaries.reduce((s, m) => s + m.total_inflow, 0);
  const totalOut = summaries.reduce((s, m) => s + m.total_outflow, 0);
  const ratio = totalIn > 0 ? totalOut / totalIn : 0;
  if (expenseRule && ratio >= expenseRule.value && txns.length > 0) {
    indicators.push({
      indicator_id: `ind-${applicationRef}-exp`,
      application_ref: applicationRef,
      rule_id: expenseRule.rule_id,
      indicator_type: 'expense_ratio',
      title: 'Expenses high relative to income',
      measured_value: Number(ratio.toFixed(2)),
      measured_display: `Outflows / inflows = ${ratio.toFixed(2)}`,
      supporting_info: txns.map((t) => t.transaction_id),
      evidence_summary: `${txns.length} transactions across ${summaries.length} months`,
      raised_at: now,
      review_state: 'open',
      reviewed_by: null,
    });
  }

  // 2. Income decline
  const declineRule = db.indicator_rules.find((r) => r.indicator_type === 'income_decline');
  if (declineRule && summaries.length >= 3) {
    let consecutiveDeclines = 0;
    for (let i = 1; i < summaries.length; i += 1) {
      if (summaries[i].total_inflow < summaries[i - 1].total_inflow) {
        consecutiveDeclines += 1;
      } else {
        consecutiveDeclines = 0;
      }
    }
    if (consecutiveDeclines >= declineRule.value - 1 && summaries.length >= 4) {
      indicators.push({
        indicator_id: `ind-${applicationRef}-inc`,
        application_ref: applicationRef,
        rule_id: declineRule.rule_id,
        indicator_type: 'income_decline',
        title: 'Declining income',
        measured_value: consecutiveDeclines,
        measured_display: `Inflows down ${consecutiveDeclines} months in a row`,
        supporting_info: summaries.map((s) => s.summary_id),
        evidence_summary: `${summaries.length} monthly totals`,
        raised_at: now,
        review_state: 'open',
        reviewed_by: null,
      });
    }
  }

  // 3. Debt commitments (from simulated bureau)
  const debtRule = db.indicator_rules.find((r) => r.indicator_type === 'debt_commitments');
  const latestBureau = bureauReqs[bureauReqs.length - 1];
  if (debtRule && latestBureau) {
    const activeFacilities = Number(latestBureau.payload?.active_facilities ?? 0);
    if (activeFacilities > debtRule.value || latestBureau.response_state === 'unavailable') {
      indicators.push({
        indicator_id: `ind-${applicationRef}-debt`,
        application_ref: applicationRef,
        rule_id: debtRule.rule_id,
        indicator_type: 'debt_commitments',
        title: 'Existing debt commitments',
        measured_value: activeFacilities,
        measured_display:
          latestBureau.response_state === 'unavailable'
            ? 'Bureau unavailable (enter manually)'
            : `${activeFacilities} facility found (simulated bureau)`,
        supporting_info: [latestBureau.request_id],
        evidence_summary: 'Source: bureau sample data',
        raised_at: now,
        review_state: 'open',
        reviewed_by: null,
        is_simulated_unverified: true,
      });
    }
  }

  // 4. Data gaps / inconsistencies
  const gapRule = db.indicator_rules.find((r) => r.indicator_type === 'data_gaps');
  const docs = db.documents.filter((d) => d.application_ref === applicationRef);
  if (gapRule && (discrepancies.length > 0 || checklistGaps.length > 0)) {
    const supporting = docs.map((d) => d.document_id);
    if (supporting.length > 0) {
      // NFR-06: Indicators without supporting evidence are NOT saved
      const flagCount = discrepancies.length + checklistGaps.length;
      indicators.push({
        indicator_id: `ind-${applicationRef}-gap`,
        application_ref: applicationRef,
        rule_id: gapRule.rule_id,
        indicator_type: 'data_gaps',
        title: 'Missing or inconsistent information',
        measured_value: flagCount,
        measured_display: `${flagCount} unresolved flag${flagCount > 1 ? 's' : ''}`,
        supporting_info: supporting,
        evidence_summary: discrepancies[0] ?? `${checklistGaps.length} incomplete checklist item(s)`,
        raised_at: now,
        review_state: 'open',
        reviewed_by: null,
      });
    }
  }

  // Preserve previous review_state if already reviewed
  const existingForApp = db.risk_indicators.filter((i) => i.application_ref === applicationRef);
  const merged = indicators
    .filter((i) => i.supporting_info.length > 0) // Strict NFR-06 enforcement
    .map((ind) => {
      const prev = existingForApp.find((p) => p.indicator_type === ind.indicator_type);
      return prev
        ? { ...ind, indicator_id: prev.indicator_id, review_state: prev.review_state, reviewed_by: prev.reviewed_by }
        : ind;
    });

  const nextDb: CreditDatabase = {
    ...db,
    risk_indicators: [
      ...db.risk_indicators.filter((i) => i.application_ref !== applicationRef),
      ...merged,
    ],
  };

  return { ok: true, db: nextDb, data: merged };
}

// ============================================================================
// MODULE 6: DECISION MANAGEMENT (recordDecision)
// ============================================================================

export function recordDecision(
  db: CreditDatabase,
  session: ActiveSession,
  input: {
    application_ref: string;
    decision: 'approved' | 'rejected';
    credit_limit: number;
    reasons: string;
    flagActions: Array<{
      indicator_id: string;
      action: 'followed' | 'overridden';
      reason: string;
    }>;
  }
): ServiceOutcome<Decision> {
  if (!canDecideRole(session.role)) {
    const logged = logRefusedAccess(
      db,
      session,
      'decision',
      input.application_ref,
      `${session.fullName} (${session.roleLabel}) attempted to record a decision without authority`
    );
    return { ok: false, db: logged, error: 'You do not have authority to record this decision' };
  }

  const app = db.applications.find((a) => a.application_ref === input.application_ref);
  if (!app) return { ok: false, db, error: 'Application not found.' };

  if (!canDecisionAmount(session.role, app.requested_amount)) {
    const logged = logRefusedAccess(
      db,
      session,
      'decision',
      input.application_ref,
      `${session.fullName} tried to decide GHS ${app.requested_amount.toLocaleString()} above role limit`
    );
    return {
      ok: false,
      db: logged,
      error: `Requested amount (GHS ${app.requested_amount.toLocaleString()}) exceeds Credit Officer limit (GHS 150,000). Escalate to SME Credit Manager.`,
    };
  }

  if (app.current_status !== 'pending_decision') {
    const logged = logRefusedAccess(
      db,
      session,
      'decision',
      input.application_ref,
      `Decision attempted while status was ${app.current_status} instead of pending_decision`
    );
    return {
      ok: false,
      db: logged,
      error: `Application must be in "Pending decision" status before recording a decision (currently: ${STATUS_LABELS[app.current_status]}).`,
    };
  }

  if (db.decisions.some((d) => d.application_ref === input.application_ref)) {
    return { ok: false, db, error: 'A decision has already been recorded for this application.' };
  }

  if (!input.reasons.trim()) {
    return { ok: false, db, error: 'Reasons are required to record a decision.' };
  }

  if (input.decision === 'approved' && (!Number.isFinite(input.credit_limit) || input.credit_limit <= 0)) {
    return { ok: false, db, error: 'Credit limit must be greater than 0 for an approved application.' };
  }

  const appIndicators = db.risk_indicators.filter((i) => i.application_ref === input.application_ref);
  for (const ind of appIndicators) {
    const act = input.flagActions.find((f) => f.indicator_id === ind.indicator_id);
    if (!act) {
      return { ok: false, db, error: `Mark "${ind.title}" as Followed or Overridden.` };
    }
    if (act.action === 'overridden' && !act.reason.trim()) {
      return { ok: false, db, error: `Give a reason for overriding "${ind.title}"` };
    }
  }

  const now = new Date().toISOString();
  const decisionId = `dec-${Date.now()}`;
  const finalLimit = input.decision === 'rejected' ? 0 : input.credit_limit;
  const newDecision: Decision = {
    decision_id: decisionId,
    application_ref: input.application_ref,
    decision: input.decision,
    credit_limit: finalLimit,
    reasons: input.reasons.trim(),
    decided_by: session.userId,
    decided_by_name: session.fullName,
    decided_at: now,
  };

  const newOverrides: OverrideRecord[] = input.flagActions.map((fa, idx) => ({
    override_id: `ovr-${Date.now()}-${idx}`,
    indicator_id: fa.indicator_id,
    decision_id: decisionId,
    officer_id: session.userId,
    action: fa.action,
    reason: fa.action === 'overridden' ? fa.reason.trim() : 'Flag followed during review',
    recorded_at: now,
  }));

  const targetStatus: AppStatus = input.decision === 'approved' ? 'approved' : 'rejected';

  let nextDb: CreditDatabase = {
    ...db,
    decisions: [...db.decisions, newDecision],
    override_records: [...db.override_records, ...newOverrides],
    risk_indicators: db.risk_indicators.map((ind) =>
      ind.application_ref === input.application_ref
        ? { ...ind, review_state: 'reviewed', reviewed_by: session.userId }
        : ind
    ),
    applications: db.applications.map((a) =>
      a.application_ref === input.application_ref ? { ...a, current_status: targetStatus } : a
    ),
    status_history: [
      ...db.status_history,
      {
        history_id: `sh-${Date.now()}`,
        application_ref: input.application_ref,
        from_status: 'pending_decision',
        to_status: targetStatus,
        changed_by: session.userId,
        changed_by_label: session.fullName,
        changed_at: now,
        note: `${input.decision === 'approved' ? 'Approved' : 'Rejected'} (limit GHS ${finalLimit.toLocaleString()})`,
      },
    ],
    customer_messages: [
      ...db.customer_messages,
      {
        message_id: `msg-dec-${Date.now()}`,
        application_ref: input.application_ref,
        direction: 'to_customer',
        sender_label: 'Decision from Meridian',
        stage_label: STATUS_LABELS[targetStatus],
        body:
          input.decision === 'approved'
            ? `Your application has been approved for GHS ${finalLimit.toLocaleString()}. Decided by: ${session.fullName}. Reason: ${input.reasons.trim()}. The decision was made by a person, not by the system.`
            : `Your application was not approved at this time. Decided by: ${session.fullName}. Reason: ${input.reasons.trim()}. The decision was made by a person, not by the system.`,
        created_at: now,
        read_at: null,
      },
    ],
  };

  for (const ovr of newOverrides.filter((o) => o.action === 'overridden')) {
    const ind = appIndicators.find((i) => i.indicator_id === ovr.indicator_id);
    nextDb = appendAudit(nextDb, {
      entity_type: 'override_record',
      entity_id: input.application_ref,
      action: 'Override',
      old_value: { indicator: ind?.title, review_state: 'open' },
      new_value: { action: 'overridden', reason: ovr.reason },
      user_id: session.userId,
      user_label: session.fullName,
      detail: `Overrode "${ind?.title}": ${ovr.reason}`,
    });
  }

  nextDb = appendAudit(nextDb, {
    entity_type: 'decision',
    entity_id: input.application_ref,
    action: 'Decision',
    old_value: { status: 'pending_decision' },
    new_value: { decision: input.decision, credit_limit: finalLimit, reasons: input.reasons.trim() },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `${input.decision === 'approved' ? 'Approved' : 'Rejected'}, limit GHS ${finalLimit.toLocaleString()}, reasons recorded`,
  });

  return {
    ok: true,
    db: nextDb,
    data: newDecision,
    message: `Decision recorded (${STATUS_LABELS[targetStatus]}). Audit trail and customer notice updated.`,
  };
}

// ============================================================================
// MODULE 7: WORKFLOW AND NOTIFICATIONS (transitionStatus, sendReminder)
// ============================================================================

export function transitionStatus(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string,
  toStatus: AppStatus,
  note: string
): ServiceOutcome {
  if (session.role === 'it_admin' || session.role === 'customer') {
    const logged = logRefusedAccess(
      db,
      session,
      'application',
      applicationRef,
      `${session.fullName} attempted to transition status to ${toStatus}`
    );
    return { ok: false, db: logged, error: 'You do not have permission to change application status.' };
  }

  // BR-01: Approved and Rejected can NEVER be set through transitionStatus directly
  if (toStatus === 'approved' || toStatus === 'rejected') {
    const logged = logRefusedAccess(
      db,
      session,
      'application',
      applicationRef,
      `Blocked direct transition to ${toStatus} outside recordDecision`
    );
    return {
      ok: false,
      db: logged,
      error: 'Approved or Rejected status can only be set by an authorised officer via the Decision form.',
    };
  }

  const app = db.applications.find((a) => a.application_ref === applicationRef);
  if (!app) return { ok: false, db, error: 'Application not found.' };

  const allowed = ALLOWED_TRANSITIONS[app.current_status] ?? [];
  if (!allowed.includes(toStatus)) {
    const logged = appendAudit(db, {
      entity_type: 'application',
      entity_id: applicationRef,
      action: 'Invalid status change',
      old_value: { status: app.current_status },
      new_value: { attempted_status: toStatus },
      user_id: session.userId,
      user_label: session.fullName,
      detail: `Blocked invalid transition from ${STATUS_LABELS[app.current_status]} to ${STATUS_LABELS[toStatus]}`,
    });
    return {
      ok: false,
      db: logged,
      error: `Cannot move from "${STATUS_LABELS[app.current_status]}" directly to "${STATUS_LABELS[toStatus]}".`,
    };
  }

  const now = new Date().toISOString();
  let nextDb: CreditDatabase = {
    ...db,
    applications: db.applications.map((a) =>
      a.application_ref === applicationRef ? { ...a, current_status: toStatus } : a
    ),
    status_history: [
      ...db.status_history,
      {
        history_id: `sh-${Date.now()}`,
        application_ref: applicationRef,
        from_status: app.current_status,
        to_status: toStatus,
        changed_by: session.userId,
        changed_by_label: session.fullName,
        changed_at: now,
        note: note.trim() || `Moved to ${STATUS_LABELS[toStatus]}`,
      },
    ],
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'application',
    entity_id: applicationRef,
    action: 'Status',
    old_value: { status: app.current_status },
    new_value: { status: toStatus },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `${STATUS_LABELS[app.current_status]} to ${STATUS_LABELS[toStatus]}`,
  });

  if (toStatus === 'risk_review') {
    nextDb = computeIndicators(nextDb, session, applicationRef).db;
  }

  return { ok: true, db: nextDb, message: `Application moved to ${STATUS_LABELS[toStatus]}.` };
}

export function sendReminder(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string
): ServiceOutcome {
  if (session.role !== 'credit_officer' && session.role !== 'credit_manager') {
    return { ok: false, db, error: 'Only credit staff can send reminders.' };
  }

  const missingOrUnclear = db.checklist_results.filter(
    (c) => c.application_ref === applicationRef && (c.state === 'missing' || rUnclear(c.state))
  );
  if (missingOrUnclear.length === 0) {
    return { ok: false, db, error: 'Cannot send: no missing items' };
  }

  const itemNames = missingOrUnclear.map((c) => {
    const item = db.checklist_items.find((i) => i.item_id === c.item_id);
    return item?.description ?? c.item_id;
  });

  const now = new Date().toISOString();
  const notif = {
    notification_id: `notif-${Date.now()}`,
    application_ref: applicationRef,
    recipient_type: 'applicant' as const,
    message_type: 'missing_items_reminder',
    items_summary: `Items: ${itemNames.join(', ')}`,
    sent_by: session.fullName,
    sent_at: now,
    delivery_state: 'simulated' as const,
  };

  let nextDb: CreditDatabase = {
    ...db,
    notifications: [notif, ...db.notifications],
    customer_messages: [
      ...db.customer_messages,
      {
        message_id: `msg-rem-${Date.now()}`,
        application_ref: applicationRef,
        direction: 'to_customer',
        sender_label: `${session.fullName} (Credit Officer)`,
        stage_label: 'Incomplete, awaiting information',
        body: `Reminder: Please supply the following items for ${applicationRef}: ${itemNames.join(', ')}.`,
        created_at: now,
        read_at: null,
      },
    ],
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'notification',
    entity_id: applicationRef,
    action: 'Reminder sent',
    old_value: null,
    new_value: { items: itemNames, delivery_state: 'simulated' },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `Simulated reminder sent (${itemNames.join(', ')})`,
  });

  return { ok: true, db: nextDb, message: 'Reminder logged and delivered (simulated).' };
}

function rUnclear(s: ChecklistState) {
  return s === 'unclear';
}

// ============================================================================
// MODULE 9: INTEGRATION COMPONENT (getExternal)
// ============================================================================

export function getExternal(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string,
  target: 'core_banking' | 'credit_bureau',
  simulateUnavailable = false
): ServiceOutcome<ExternalRequest> {
  if (!hasTablePermission(session.role, 'external_request', 'C') && session.role !== 'credit_manager') {
    const logged = logRefusedAccess(
      db,
      session,
      'external_request',
      applicationRef,
      `${session.fullName} attempted external lookup without permission`
    );
    return { ok: false, db: logged, error: 'You do not have permission to call external systems.' };
  }

  const app = db.applications.find((a) => a.application_ref === applicationRef);
  const bus = app ? db.businesses.find((b) => b.business_id === app.business_id) : null;
  if (!app || !bus) return { ok: false, db, error: 'Application not found.' };

  const now = new Date().toISOString();
  const req: ExternalRequest = {
    request_id: `ext-${target === 'core_banking' ? 'cb' : 'bur'}-${Date.now()}`,
    application_ref: applicationRef,
    target,
    requested_at: now,
    response_state: simulateUnavailable ? 'unavailable' : 'ok',
    simulated: true,
    payload: simulateUnavailable
      ? {
          status: 'unavailable',
          note: 'Simulated adapter timeout. Officer may enter data manually; indicator marked unverified.',
        }
      : target === 'core_banking'
      ? {
          account_holder: bus.legal_name,
          registration_no: bus.registration_no,
          account_tenure_months: 28,
          average_monthly_balance_ghs: Math.round(app.requested_amount * 0.28),
          existing_meridian_loans: 0,
          data_reliability: 'simulated_sample',
        }
      : {
          subject_reg: bus.registration_no,
          active_facilities: app.application_ref === 'MCB-0001' ? 0 : 1,
          facility_note:
            app.application_ref === 'MCB-0001'
              ? 'No active third-party facilities reported'
              : '1 active trade/working-capital facility found in bureau sample',
          data_reliability: 'unverified (simulated)',
        },
  };

  let nextDb: CreditDatabase = {
    ...db,
    external_requests: [req, ...db.external_requests],
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'external_request',
    entity_id: applicationRef,
    action: 'External lookup',
    old_value: null,
    new_value: { target, response_state: req.response_state, simulated: true },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `Simulated ${target.replace('_', ' ')} check (${req.response_state})`,
  });

  nextDb = computeIndicators(nextDb, session, applicationRef).db;

  return {
    ok: true,
    db: nextDb,
    data: req,
    message: simulateUnavailable
      ? `Simulated ${target} marked unavailable; indicator labelled unverified.`
      : `Simulated ${target.replace('_', ' ')} response recorded.`,
  };
}

// ============================================================================
// MODULE 8: REPORTING AND AUDIT (reports & auditView)
// ============================================================================

export function getAuditView(db: CreditDatabase, session: ActiveSession): AuditEvent[] {
  if (session.role === 'customer') return [];
  if (session.role === 'it_admin') {
    return db.audit_events.filter((e) => e.is_technical);
  }
  if (session.role === 'credit_officer') {
    return db.audit_events.filter((e) => e.user_id === session.userId || e.user_id === 'system');
  }
  // SME Credit Manager & Risk & Compliance see all audit events
  return db.audit_events;
}

export function getReportsData(db: CreditDatabase, session: ActiveSession) {
  const visibleApps =
    session.role === 'credit_officer'
      ? db.applications.filter(
          (a) => a.assigned_officer === session.userId || a.captured_by === session.userId
        )
      : db.applications;

  const avgTurnaround =
    visibleApps.length > 0
      ? Math.round(
          visibleApps.reduce((s, a) => s + (a.days_open ?? 12), 0) / visibleApps.length
        )
      : 16;

  const incompleteCount = visibleApps.filter((a) => {
    const hadIncomplete = db.status_history.some(
      (h) => h.application_ref === a.application_ref && h.to_status === 'incomplete'
    );
    return hadIncomplete || a.current_status === 'incomplete';
  }).length;

  const incompleteRate =
    visibleApps.length > 0 ? Math.round((incompleteCount / visibleApps.length) * 100) : 48;

  const decisionsWithReasons = db.decisions.filter((d) => d.reasons.trim().length > 0).length;
  const reasonsPct =
    db.decisions.length > 0
      ? Math.round((decisionsWithReasons / db.decisions.length) * 100)
      : 100;

  return {
    scopeLabel: session.role === 'credit_officer' ? 'My Applications' : 'All Bank SME Applications',
    totalApplications: visibleApps.length,
    avgTurnaroundDays: visibleApps.length > 0 ? Math.max(avgTurnaround, 12) : 16,
    targetTurnaroundDays: 12,
    incompleteAtFirstPct: incompleteRate,
    targetIncompletePct: 30,
    decisionsWithReasonsPct: reasonsPct,
    targetDecisionsWithReasonsPct: 100,
    turnaroundByMonth: [
      { month: 'Aug', days: 21 },
      { month: 'Sep', days: 19 },
      { month: 'Oct', days: 18 },
      { month: 'Nov', days: 16 },
    ],
    outcomesBreakdown: {
      approvedCount: db.decisions.filter((d) => d.decision === 'approved').length,
      rejectedCount: db.decisions.filter((d) => d.decision === 'rejected').length,
      withdrawnCount: visibleApps.filter((a) => a.current_status === 'withdrawn_or_closed').length,
      sampleHistorical: [
        { label: 'Approved', pct: 55, tone: 'emerald' as const },
        { label: 'Rejected', pct: 30, tone: 'rose' as const },
        { label: 'Withdrawn', pct: 15, tone: 'slate' as const },
      ],
    },
  };
}

// ============================================================================
// MODULE 10: CUSTOMER PORTAL & ADMIN GOVERNANCE
// ============================================================================

export function registerCustomer(
  db: CreditDatabase,
  input: {
    full_name: string;
    mobile_no: string;
    email: string;
    password: string;
    agreed: boolean;
  }
): ServiceOutcome<CustomerAccount> {
  if (!input.full_name.trim() || !input.mobile_no.trim() || !input.email.trim()) {
    return { ok: false, db, error: 'Full name, mobile number and email are required.' };
  }
  const pwCheck = validatePassword(input.password);
  if (!pwCheck.valid) {
    return { ok: false, db, error: pwCheck.error };
  }
  if (!input.agreed) {
    return {
      ok: false,
      db,
      error: 'Please agree to how we will use your information to continue.',
    };
  }
  const emailLower = input.email.trim().toLowerCase();
  if (db.customer_accounts.some((c) => c.email.toLowerCase() === emailLower)) {
    return { ok: false, db, error: 'An account with this email already exists.' };
  }

  const now = new Date().toISOString();
  const account: CustomerAccount = {
    customer_id: `cust-${Date.now()}`,
    full_name: input.full_name.trim(),
    mobile_no: input.mobile_no.trim(),
    email: emailLower,
    password_hash: hashDemoPassword(input.password),
    consent_version: CONSENT_VERSION,
    consented_at: now,
    failed_attempts: 0,
    locked_until: null,
    locked_by_admin: false,
    created_at: now,
  };

  let nextDb: CreditDatabase = {
    ...db,
    customer_accounts: [...db.customer_accounts, account],
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'customer_account',
    entity_id: account.customer_id,
    action: 'Customer registered',
    old_value: null,
    new_value: { consent_version: CONSENT_VERSION, consented_at: now },
    user_id: account.customer_id,
    user_label: account.full_name,
    detail: `Customer account created with consent ${CONSENT_VERSION}`,
    is_technical: true,
  });

  return { ok: true, db: nextDb, data: account, message: 'Customer account created.' };
}

export function signInCustomer(
  db: CreditDatabase,
  email: string,
  password: string
): ServiceOutcome<CustomerAccount> {
  const emailLower = email.trim().toLowerCase();
  const account = db.customer_accounts.find((c) => c.email.toLowerCase() === emailLower);
  if (!account) {
    return { ok: false, db, error: 'Email or password not recognised.' };
  }

  if (account.locked_by_admin) {
    return { ok: false, db, error: 'This account has been locked by an administrator. Contact your branch.' };
  }

  if (account.locked_until && new Date(account.locked_until).getTime() > Date.now()) {
    return {
      ok: false,
      db,
      error: 'Account locked for 15 minutes after 5 wrong attempts. Please try later or contact the branch.',
    };
  }

  const hash = hashDemoPassword(password);
  if (account.password_hash !== hash) {
    const nextAttempts = account.failed_attempts + 1;
    const lockedUntil =
      nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
    const updatedAcc: CustomerAccount = {
      ...account,
      failed_attempts: nextAttempts,
      locked_until: lockedUntil,
    };
    let nextDb: CreditDatabase = {
      ...db,
      customer_accounts: db.customer_accounts.map((c) =>
        c.customer_id === account.customer_id ? updatedAcc : c
      ),
    };
    nextDb = appendAudit(nextDb, {
      entity_type: 'customer_account',
      entity_id: account.customer_id,
      action: nextAttempts >= 5 ? 'Account locked' : 'Failed sign-in',
      old_value: { failed_attempts: account.failed_attempts },
      new_value: { failed_attempts: nextAttempts, locked_until: lockedUntil },
      user_id: account.customer_id,
      user_label: account.full_name,
      detail:
        nextAttempts >= 5
          ? `Customer account locked for 15 minutes after 5 failed password attempts`
          : `Failed customer sign-in attempt ${nextAttempts} of 5`,
      is_technical: true,
    });
    return {
      ok: false,
      db: nextDb,
      error:
        nextAttempts >= 5
          ? 'Account locked for 15 minutes after 5 failed attempts. Try later or contact the branch.'
          : `Wrong password (attempt ${nextAttempts} of 5).`,
    };
  }

  const resetAcc: CustomerAccount = {
    ...account,
    failed_attempts: 0,
    locked_until: null,
  };
  const nextDb: CreditDatabase = {
    ...db,
    customer_accounts: db.customer_accounts.map((c) =>
      c.customer_id === account.customer_id ? resetAcc : c
    ),
  };

  return { ok: true, db: nextDb, data: resetAcc };
}

export function replyToBank(
  db: CreditDatabase,
  session: ActiveSession,
  applicationRef: string,
  body: string
): ServiceOutcome {
  if (!body.trim()) return { ok: false, db, error: 'Message cannot be empty.' };
  const app = db.applications.find((a) => a.application_ref === applicationRef);
  if (!app) return { ok: false, db, error: 'Application not found.' };

  if (session.role === 'customer') {
    const bus = db.businesses.find((b) => b.business_id === app.business_id);
    if (!bus || bus.owner_customer_id !== session.userId) {
      const logged = logRefusedAccess(db, session, 'customer_message', applicationRef, 'Customer tried to message another application');
      return { ok: false, db: logged, error: 'Access refused.' };
    }
  }

  const now = new Date().toISOString();
  const nextDb: CreditDatabase = {
    ...db,
    customer_messages: [
      ...db.customer_messages,
      {
        message_id: `msg-${Date.now()}`,
        application_ref: applicationRef,
        direction: session.role === 'customer' ? 'from_customer' : 'to_customer',
        sender_label: session.role === 'customer' ? `${session.fullName} (Customer)` : session.fullName,
        stage_label: STATUS_LABELS[app.current_status],
        body: body.trim(),
        created_at: now,
        read_at: null,
      },
    ],
  };

  return { ok: true, db: nextDb, message: 'Message recorded.' };
}

// ============================================================================
// ACCESS & ADMINISTRATION (Rule changes with approval, User & Customer Lock)
// ============================================================================

export function proposeRuleUpdate(
  db: CreditDatabase,
  session: ActiveSession,
  ruleId: string,
  newValue: number
): ServiceOutcome<IndicatorRule> {
  if (session.role !== 'it_admin') {
    return { ok: false, db, error: 'Only IT Administrator proposes configuration changes.' };
  }
  const rule = db.indicator_rules.find((r) => r.rule_id === ruleId);
  if (!rule) return { ok: false, db, error: 'Rule not found.' };

  const updated: IndicatorRule = {
    ...rule,
    pending_value: newValue,
    pending_proposed_by: session.fullName,
  };

  let nextDb: CreditDatabase = {
    ...db,
    indicator_rules: db.indicator_rules.map((r) => (r.rule_id === ruleId ? updated : r)),
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'indicator_rule',
    entity_id: ruleId,
    action: 'Rule change proposed',
    old_value: { value: rule.value, version: rule.version },
    new_value: { pending_value: newValue },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `Proposed ${rule.title} threshold change from ${rule.value} to ${newValue} (awaiting Risk & Compliance approval)`,
    is_technical: true,
  });

  return { ok: true, db: nextDb, data: updated, message: 'Change saved as pending Risk & Compliance approval.' };
}

export function approveRuleUpdate(
  db: CreditDatabase,
  session: ActiveSession,
  ruleId: string
): ServiceOutcome<IndicatorRule> {
  if (!canApproveRules(session.role)) {
    const logged = logRefusedAccess(db, session, 'indicator_rule', ruleId, 'Attempted rule approval without Risk/Manager role');
    return { ok: false, db: logged, error: 'Only Risk & Compliance or SME Credit Manager can approve rule changes.' };
  }
  const rule = db.indicator_rules.find((r) => r.rule_id === ruleId);
  if (!rule || rule.pending_value === undefined) {
    return { ok: false, db, error: 'No pending change to approve.' };
  }

  const updated: IndicatorRule = {
    ...rule,
    value: rule.pending_value,
    version: rule.version + 1,
    approved_by: session.userId,
    pending_value: undefined,
    pending_proposed_by: undefined,
  };

  let nextDb: CreditDatabase = {
    ...db,
    indicator_rules: db.indicator_rules.map((r) => (r.rule_id === ruleId ? updated : r)),
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'indicator_rule',
    entity_id: ruleId,
    action: 'Rule approved',
    old_value: { value: rule.value, version: rule.version },
    new_value: { value: updated.value, version: updated.version },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `Approved ${rule.title} v${updated.version} (threshold ${updated.value} ${updated.unit})`,
    is_technical: true,
  });

  return { ok: true, db: nextDb, data: updated, message: `Rule v${updated.version} approved.` };
}

export function toggleUserActive(
  db: CreditDatabase,
  session: ActiveSession,
  userId: string
): ServiceOutcome {
  if (session.role !== 'it_admin') {
    return { ok: false, db, error: 'Only IT Administrator manages staff accounts.' };
  }
  const user = db.app_users.find((u) => u.user_id === userId);
  if (!user) return { ok: false, db, error: 'User not found.' };
  if (user.user_id === session.userId) {
    return { ok: false, db, error: 'You cannot deactivate your own active administrator account.' };
  }

  let nextDb: CreditDatabase = {
    ...db,
    app_users: db.app_users.map((u) =>
      u.user_id === userId ? { ...u, active: !u.active } : u
    ),
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'app_user',
    entity_id: userId,
    action: user.active ? 'User deactivated' : 'User activated',
    old_value: { active: user.active },
    new_value: { active: !user.active },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `${user.full_name} account ${user.active ? 'deactivated' : 'activated'}`,
    is_technical: true,
  });

  return { ok: true, db: nextDb, message: `Updated ${user.full_name} status.` };
}

export function toggleCustomerLock(
  db: CreditDatabase,
  session: ActiveSession,
  customerId: string
): ServiceOutcome {
  if (session.role !== 'it_admin') {
    return { ok: false, db, error: 'Only IT Administrator can lock or unlock customer accounts.' };
  }
  const cust = db.customer_accounts.find((c) => c.customer_id === customerId);
  if (!cust) return { ok: false, db, error: 'Customer account not found.' };

  const nextLocked = !cust.locked_by_admin;
  let nextDb: CreditDatabase = {
    ...db,
    customer_accounts: db.customer_accounts.map((c) =>
      c.customer_id === customerId
        ? { ...c, locked_by_admin: nextLocked, failed_attempts: 0, locked_until: null }
        : c
    ),
  };

  nextDb = appendAudit(nextDb, {
    entity_type: 'customer_account',
    entity_id: customerId,
    action: nextLocked ? 'Customer locked' : 'Customer unlocked',
    old_value: { locked_by_admin: cust.locked_by_admin },
    new_value: { locked_by_admin: nextLocked },
    user_id: session.userId,
    user_label: session.fullName,
    detail: `Customer ${cust.full_name} ${nextLocked ? 'locked' : 'unlocked'} by administrator`,
    is_technical: true,
  });

  return { ok: true, db: nextDb, message: `Customer account ${nextLocked ? 'locked' : 'unlocked'}.` };
}
