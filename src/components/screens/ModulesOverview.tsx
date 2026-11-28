import React, { useState } from 'react';
import { ArrowRight, ArrowUpRight, Database, Layers, Lock, ShieldCheck } from 'lucide-react';
import { ApplicationTabId, NavViewId } from '../../data/types';
import { useCreditStore } from '../../store/useCreditStore';
import { canAccessRoute } from '../../services/permissions';

type ArchTab = 'modules' | 'layered' | 'entities' | 'stakeholders' | 'traceability';

interface ModuleDescriptor {
  num: string;
  name: string;
  group: 'Front Door' | 'Application Journey' | 'Running Alongside';
  summary: string;
  whoUses: string;
  needsFromBank: string;
  functions: string[];
  reads: string;
  writes: string;
  requirements: string;
  targetView: NavViewId;
  targetApp?: string;
  targetTab?: ApplicationTabId;
  suggestedUserId?: string;
  suggestedCustomer?: boolean;
}

const MODULES: ModuleDescriptor[] = [
  {
    num: '10',
    name: 'Customer Portal',
    group: 'Front Door',
    summary: 'Lets customers create an account, fill in the online application with checks, add documents, see what is missing, follow progress and read the decision.',
    whoUses: 'Loan customers',
    needsFromBank: 'Wording of messages and consent text; documents shown to customers',
    functions: ['registerCustomer', 'signInCustomer', 'saveDraft', 'submitOwnApplication', 'addOwnDocument', 'getMyStatus', 'readMessages', 'replyToBank'],
    reads: 'customer_account, own application, checklist_result (item status only), customer_message',
    writes: 'customer_account, application, document, customer_message',
    requirements: 'FR-21 to FR-26, NFR-11',
    targetView: 'customer_portal',
    suggestedCustomer: true,
  },
  {
    num: '01',
    name: 'Application Management',
    group: 'Application Journey',
    summary: 'Records who is applying and for how much, and gives the application a unique MCB-0000 reference.',
    whoUses: 'Customer or credit officer',
    needsFromBank: 'Nothing extra',
    functions: ['createApplication', 'updateBusiness'],
    reads: 'business, app_user',
    writes: 'business, application',
    requirements: 'FR-01, FR-02, FR-15',
    targetView: 'new_application',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '02',
    name: 'Document Management',
    group: 'Application Journey',
    summary: 'Keeps the documents and the figures typed in by hand (or imported via CSV).',
    whoUses: 'Customer or credit officer',
    needsFromBank: 'Nothing extra',
    functions: ['recordDocumentDetails', 'addTransaction', 'importCsvTransactions'],
    reads: 'application',
    writes: 'document, transaction',
    requirements: 'FR-03',
    targetView: 'application_detail',
    targetApp: 'MCB-0002',
    targetTab: 'documents',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '03',
    name: 'Completeness Checking',
    group: 'Application Journey',
    summary: 'Compares the application with the checklist and lists what is missing or unclear. Never rejects for missing items.',
    whoUses: 'System, then customer and credit officer',
    needsFromBank: 'The approved checklist',
    functions: ['runCompletenessCheck'],
    reads: 'checklist_item, document, transaction',
    writes: 'checklist_result, status via workflow',
    requirements: 'FR-05 to FR-07, NFR-01',
    targetView: 'application_detail',
    targetApp: 'MCB-0002',
    targetTab: 'checklist',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '04',
    name: 'Financial Assessment',
    group: 'Application Journey',
    summary: 'Arranges records into monthly cash-flow figures and labels how reliable each is.',
    whoUses: 'System, then credit officer',
    needsFromBank: 'The list of cash-flow categories',
    functions: ['buildCashflow', 'detectCashflowDiscrepancies'],
    reads: 'transaction',
    writes: 'cashflow_summary',
    requirements: 'FR-08, FR-09, FR-11',
    targetView: 'application_detail',
    targetApp: 'MCB-0003',
    targetTab: 'financials',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '05',
    name: 'Risk Evidence',
    group: 'Application Journey',
    summary: 'Shows points that may need attention, with the proof behind each. Never outputs a credit score.',
    whoUses: 'Credit officer, risk and compliance staff',
    needsFromBank: 'The risk indicators and their limits',
    functions: ['computeIndicators'],
    reads: 'cashflow_summary, transaction, indicator_rule, external_request',
    writes: 'risk_indicator',
    requirements: 'FR-10, NFR-06, NFR-09',
    targetView: 'application_detail',
    targetApp: 'MCB-0003',
    targetTab: 'risk_evidence',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '06',
    name: 'Decision Management',
    group: 'Application Journey',
    summary: 'Lets an authorised person record the decision, the credit limit and the reasons (with mandatory override reasons).',
    whoUses: 'Credit officer, SME Credit Manager',
    needsFromBank: 'Who may decide, and up to what amount',
    functions: ['recordDecision'],
    reads: 'application, risk_indicator',
    writes: 'decision, override_record, status via workflow',
    requirements: 'FR-12 to FR-14',
    targetView: 'application_detail',
    targetApp: 'MCB-0003',
    targetTab: 'decision',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '07',
    name: 'Workflow and Notifications',
    group: 'Running Alongside',
    summary: 'Shows the stage of every application across the 10 statuses and sends simulated reminders.',
    whoUses: 'System',
    needsFromBank: 'Wording of reminders',
    functions: ['transitionStatus', 'sendReminder'],
    reads: 'application, checklist_result',
    writes: 'status_history, notification',
    requirements: 'FR-19, FR-20',
    targetView: 'work_queue',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '08',
    name: 'Reporting and Audit',
    group: 'Running Alongside',
    summary: 'Keeps the permanent append-only audit record and produces turnaround, completeness and outcome reports.',
    whoUses: 'SME Credit Manager, risk and compliance, internal audit',
    needsFromBank: 'Which reports are needed',
    functions: ['getReportsData', 'getAuditView'],
    reads: 'all tables (scoped by role)',
    writes: 'none',
    requirements: 'FR-15 to FR-18, NFR-04',
    targetView: 'reports',
    suggestedUserId: 'usr-nana',
  },
  {
    num: '09',
    name: 'Integration Component',
    group: 'Running Alongside',
    summary: 'Links to bank systems such as core banking and the credit bureau (simulated sample data in the prototype).',
    whoUses: 'System',
    needsFromBank: 'Approved ways to connect (sample data until then)',
    functions: ['getExternal'],
    reads: 'sample data',
    writes: 'external_request, transaction',
    requirements: 'FR-04, NFR-10',
    targetView: 'integrations',
    suggestedUserId: 'usr-efua',
  },
];

const ENTITY_CATALOG = [
  { name: 'role', key: 'roles', cols: 'role_id (PK), role_name, decision_limit', note: 'Four roles: credit_officer, credit_manager, risk_compliance, it_admin' },
  { name: 'app_user', key: 'app_users', cols: 'user_id (PK), role_id (FK), full_name, active', note: 'Created by the administrator' },
  { name: 'business', key: 'businesses', cols: 'business_id (PK), legal_name, registration_no, tin, sector, owner_name, owner_ghana_card, owner_customer_id', note: 'Personal identifiers masked on screen' },
  { name: 'application (A)', key: 'applications', cols: 'application_ref (PK MCB-0000), business_id (FK), product_type, requested_amount, purpose, submitted_at, current_status, captured_by, assigned_officer, source', note: 'Hub entity; status changes only through transitionStatus' },
  { name: 'status_history (A)', key: 'status_history', cols: 'history_id (PK), application_ref (FK), from_status, to_status, changed_by, changed_at, note', note: 'Insert only' },
  { name: 'checklist_item', key: 'checklist_items', cols: 'item_id (PK), application_type, description, required, version', note: 'Approved by the bank (v3)' },
  { name: 'checklist_result (A)', key: 'checklist_results', cols: 'result_id (PK), application_ref (FK), item_id (FK), state, checked_at, note', note: 'One row per item per run' },
  { name: 'document (A)', key: 'documents', cols: 'document_id (PK), application_ref (FK), doc_type, source, file_path, uploaded_by, uploaded_at', note: 'Metadata recorded in prototype; private bucket in production' },
  { name: 'transaction (A)', key: 'transactions', cols: 'transaction_id (PK), application_ref (FK), document_id, txn_date, amount (>0), direction, category, source, quality_label, entered_by', note: 'quality_label is required (BR-04)' },
  { name: 'cashflow_summary', key: 'cashflow_summaries', cols: 'summary_id (PK), application_ref (FK), month, total_inflow, total_outflow, net_cash_flow, quality_label, quality_note, generated_at', note: 'net = inflow minus outflow' },
  { name: 'indicator_rule (A)', key: 'indicator_rules', cols: 'rule_id (PK), indicator_type, parameter, value, version, approved_by', note: 'Thresholds are data, approved by risk and compliance' },
  { name: 'risk_indicator (A)', key: 'risk_indicators', cols: 'indicator_id (PK), application_ref (FK), rule_id (FK), indicator_type, measured_value, supporting_info, raised_at, review_state, reviewed_by', note: 'Supporting evidence is mandatory (NFR-06)' },
  { name: 'decision (A)', key: 'decisions', cols: 'decision_id (PK), application_ref (FK unique), decision, credit_limit, reasons, decided_by, decided_at', note: 'Written only by recordDecision' },
  { name: 'override_record (A)', key: 'override_records', cols: 'override_id (PK), indicator_id (FK), decision_id (FK), officer_id (FK), reason, recorded_at', note: 'One per overridden flag' },
  { name: 'notification', key: 'notifications', cols: 'notification_id (PK), application_ref (FK), recipient_type, message_type, sent_at, delivery_state (simulated)', note: 'No real messages sent' },
  { name: 'external_request', key: 'external_requests', cols: 'request_id (PK), application_ref (FK), target, requested_at, response_state, simulated, payload', note: 'Every exchange logged (ACC-12)' },
  { name: 'audit_event', key: 'audit_events', cols: 'event_id (PK), entity_type, entity_id, action, old_value, new_value, user_id, event_time', note: 'Append only; no update or delete rights' },
  { name: 'customer_account', key: 'customer_accounts', cols: 'customer_id (PK), full_name, mobile_no, email, consent_version, consented_at, failed_attempts, locked_until, created_at', note: 'Passwords hashed; never stored in readable form' },
  { name: 'customer_message', key: 'customer_messages', cols: 'message_id (PK), application_ref (FK), direction, body, created_at, read_at', note: 'Reminders, requests, replies, and decision notice. Append only' },
] as const;

const DECISIONS_NEEDED = [
  ['1', 'Confirm the list of documents on the checklist', 'The system checks every application against it', 'SME Credit Manager, credit officers'],
  ['2', 'Confirm the categories used to group money in and out', 'Cash-flow figures depend on them', 'Credit officers, risk and compliance'],
  ['3', 'Agree the risk indicators and the limits that raise a warning', 'Without Meridian’s limits, the prototype uses clearly marked sample values', 'Risk and compliance, SME Credit Manager'],
  ['4', 'Confirm who may record decisions and up to what amount', 'Controls who can decide', 'SME Credit Manager, senior management'],
  ['5', 'Confirm the ten application stages', 'They show where each application stands', 'SME Credit Manager, credit officers'],
  ['6', 'Confirm what customers are told and when', 'Customers should hear the same clear message each time', 'SME Credit Manager, branch staff'],
  ['7', 'Set how long records are kept', 'Required for privacy and audit', 'Risk and compliance, internal audit'],
  ['8', 'Agree where the real system will be hosted and how staff sign in', 'Needed before real use', 'IT and operations, senior management'],
  ['9', 'Approve funding of running costs after the first year (about GHS 65,000 a year)', 'Without it the system cannot continue', 'Senior management'],
  ['10', 'Confirm that loan customers outside SME lending are out of scope for now', 'Keeps the project within its limits', 'SME Credit Manager, senior management'],
  ['11', 'Take part in trying the prototype and give feedback', 'Confirms the design suits real work', 'Credit officers, SME Credit Manager, risk and compliance'],
  ['12', 'Confirm that customers may apply online, and which file types and sizes they may upload', 'Decides what the customer portal accepts', 'SME Credit Manager, risk and compliance'],
  ['13', 'Confirm the wording customers agree to and how customers prove who they are (Ghana Card, phone code)', 'Needed for data protection and know-your-customer rules', 'Risk and compliance, IT and operations'],
  ['14', 'Confirm what customers are told about a decision and when it appears in the portal', 'Customers should hear one clear message', 'SME Credit Manager, branch staff'],
];

const TRACEABILITY_ROWS = [
  ['FR-01', 'Application Management', 'New application; reference number MCB-0000', 'TC-01'],
  ['FR-02', 'Application Management', 'New application form and validation', 'TC-01, TC-11'],
  ['FR-03', 'Document Management', 'Documents tab; manual transaction entry; CSV import', 'TC-01'],
  ['FR-04', 'Integration Component', 'getExternal; simulated bureau and core banking', 'TC-02'],
  ['FR-05', 'Completeness Checking', 'Checklist tab; runCompletenessCheck', 'TC-03'],
  ['FR-06', 'Completeness Checking', 'Missing items list', 'TC-03'],
  ['FR-07', 'Completeness Checking', 'Unclear flag and Financials banner', 'TC-04'],
  ['FR-08', 'Financial Assessment', 'Transactions table by date, category and source', 'TC-04'],
  ['FR-09', 'Financial Assessment', 'Monthly cash-flow table and chart; buildCashflow', 'TC-04'],
  ['FR-10', 'Risk Evidence', 'Risk evidence tab; computeIndicators', 'TC-04'],
  ['FR-11', 'Financial Assessment', 'Data-quality labels (Verified, Estimated, Unverified, Incomplete)', 'TC-04'],
  ['FR-12', 'Decision Management', 'Decision tab; recordDecision', 'TC-05'],
  ['FR-13', 'Decision Management', 'Officer, date and reasons stored', 'TC-05'],
  ['FR-14', 'Decision Management', 'Followed or overridden per flag; override reason', 'TC-05'],
  ['FR-15', 'Reporting and Audit', 'Audit log; History tab; Corrections with reason', 'TC-06, TC-12'],
  ['FR-16', 'Reporting and Audit', 'Assessment and decision events', 'TC-06'],
  ['FR-17', 'Reporting and Audit', 'Audit viewer with role filters', 'TC-06, TC-09'],
  ['FR-18', 'Reporting', 'Reports screen; turnaround, completeness, outcomes', 'TC-07'],
  ['FR-19', 'Workflow and Notifications', 'Send reminder; reminder log (simulated)', 'TC-03'],
  ['FR-20', 'Workflow and Notifications', 'Ten statuses, badges, timeline, transitionStatus', 'TC-08'],
  ['FR-21', 'Customer Portal', 'Customer sign-up and sign-in; agreement recorded', 'TC-16'],
  ['FR-22', 'Customer Portal', 'Online application in three steps; draft and submit', 'TC-17, TC-18'],
  ['FR-23', 'Customer Portal', 'Entry checks and duplicate open application rule', 'TC-17'],
  ['FR-24', 'Customer Portal', 'Checklist before submit; file rules; stated sales comparison', 'TC-18'],
  ['FR-25', 'Customer Portal & Workflow', 'My applications; progress bar; messages; decision shown after recorded', 'TC-18, TC-20'],
  ['FR-26', 'Customer Portal & Access', 'Ownership check on every customer function; no staff screens', 'TC-19'],
  ['NFR-01', 'Completeness Checking', 'Single function over in-memory/indexed tables (< 5s)', 'TC-10'],
  ['NFR-03', 'Security', 'Central permission module; route guards; role-aware screens', 'TC-09'],
  ['NFR-04', 'Reporting and Audit', 'Append-only audit_event', 'TC-06'],
  ['NFR-05', 'Interface', 'Appendix B.2 interface standards', 'TC-14'],
  ['NFR-06', 'Risk Evidence', 'Mandatory evidence link on every indicator', 'TC-04'],
  ['NFR-07', 'Security', 'Masking; synthetic data only; Act 843 minimisation', 'TC-09'],
  ['NFR-09', 'Risk Evidence', 'Versioned rule table; fairness review (no personal attributes)', 'TC-15'],
  ['NFR-10', 'Integration Component', 'Adapter and logged external_request table', 'TC-02'],
  ['NFR-11', 'Customer Portal', 'Password rule, 5-attempt 15m lockout, 15m auto sign-out', 'TC-16'],
];

export const ModulesOverview: React.FC = () => {
  const { db, session, navigateTo, signInAsStaff, signInAsCustomerSession } = useCreditStore();
  const [archTab, setArchTab] = useState<ArchTab>('modules');
  const [confirmedIds, setConfirmedIds] = useState<Record<string, boolean>>({});

  if (!session) return null;

  const openModule = (m: ModuleDescriptor, switchIfNeeded: boolean) => {
    const allowed = canAccessRoute(session.role, m.targetView);
    if (!allowed && switchIfNeeded) {
      if (m.suggestedCustomer) {
        const cust = db.customer_accounts[0];
        if (cust) {
          signInAsCustomerSession(cust.customer_id, cust.full_name, cust.email);
          return;
        }
      } else if (m.suggestedUserId) {
        signInAsStaff(m.suggestedUserId);
      }
    }
    navigateTo(m.targetView, m.targetApp, m.targetTab);
  };

  const journeyModules = MODULES.filter((m) => m.group === 'Application Journey');

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            System modules architecture
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-3xl">
            Complete system blueprint from Sections 4, 6, 7, 11 and Appendices A, C, D, E &amp; G — mapped directly to live interactive modules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#111827] border border-slate-800 shrink-0">
          {(
            [
              { id: 'modules', label: '10 Modules & Flow' },
              { id: 'layered', label: 'Layered Architecture' },
              { id: 'entities', label: '19 Entities Data Model' },
              { id: 'stakeholders', label: 'Stakeholders & Decisions' },
              { id: 'traceability', label: 'Traceability & Act 843' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setArchTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                archTab === t.id
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: 10 MODULES & FIGURE 1 PIPELINE */}
      {archTab === 'modules' && (
        <div className="space-y-8">
          {/* Interactive Figure 1 Pipeline Diagram */}
          <section className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Figure 1 · The ten modules and how an application moves through them
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click any module in the diagram below to jump straight to its live interface.
                </p>
              </div>
              <span className="text-xs text-slate-400">
                Active role: <strong className="text-sky-400">{session.roleLabel}</strong>
              </span>
            </div>

            {/* Front Door: Module 10 */}
            <div className="rounded-lg border border-sky-800/60 bg-sky-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="font-mono text-xs text-sky-400">The Front Door · Module 10</span>
                <p className="text-sm font-semibold text-slate-100 mt-0.5">Customer Portal</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Customers create an account, fill in the online application, add documents, see what is missing and follow status. Every application (online or staff-entered) joins the same journey below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openModule(MODULES[0], true)}
                className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Customer Portal
              </button>
            </div>

            {/* Journey of One Application: Modules 1 -> 6 */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-300">
                The journey of one application (Modules 1 to 6 · A person makes the final decision)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                {journeyModules.map((m, idx) => (
                  <button
                    key={m.num}
                    type="button"
                    onClick={() => openModule(m, true)}
                    className="text-left rounded-lg border border-slate-800 bg-[#0B111E] hover:border-sky-500/60 p-3 transition-colors cursor-pointer flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-sky-400">
                          {m.num}
                        </span>
                        {idx < journeyModules.length - 1 && (
                          <ArrowRight className="h-3.5 w-3.5 text-slate-600 hidden lg:block" />
                        )}
                      </div>
                      <p className="text-xs font-semibold text-slate-100 mt-1.5">{m.name}</p>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-3">{m.summary}</p>
                    </div>
                    <p className="text-[11px] text-sky-400 mt-2 font-medium">Open →</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Running Alongside + Connections & Protection */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-800">
              {MODULES.filter((m) => m.group === 'Running Alongside').map((m) => (
                <button
                  key={m.num}
                  type="button"
                  onClick={() => openModule(m, true)}
                  className="text-left rounded-lg border border-slate-800 bg-[#0B111E] hover:border-sky-500/60 p-3 transition-colors cursor-pointer"
                >
                  <span className="font-mono text-xs text-sky-400">Module {m.num}</span>
                  <p className="text-xs font-semibold text-slate-100 mt-1">{m.name}</p>
                  <p className="text-[11px] text-slate-400 mt-1">{m.summary}</p>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  if (!canAccessRoute(session.role, 'administration')) signInAsStaff('usr-kwesi');
                  navigateTo('administration');
                }}
                className="text-left rounded-lg border border-slate-800 bg-[#0B111E] hover:border-sky-500/60 p-3 transition-colors cursor-pointer"
              >
                <span className="font-mono text-xs text-emerald-400">Protection · Appendix E.1</span>
                <p className="text-xs font-semibold text-slate-100 mt-1">
                  Access control (all modules)
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Customers see only their own application. Staff see only what their role permits.
                </p>
              </button>
            </div>
          </section>

          {/* Detailed Module Cards (1-10) */}
          {(['Front Door', 'Application Journey', 'Running Alongside'] as const).map((groupName) => {
            const items = MODULES.filter((m) => m.group === groupName);
            return (
              <section key={groupName} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-slate-300">{groupName}</h2>
                  <span className="text-xs text-slate-500">
                    {items.length} {items.length === 1 ? 'module' : 'modules'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {items.map((m) => {
                    const permitted = canAccessRoute(session.role, m.targetView);
                    return (
                      <div
                        key={m.num}
                        className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 flex flex-col justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs text-sky-400">
                              Module {m.num} · {m.requirements}
                            </span>
                            <span className="text-xs text-slate-400 truncate">{m.whoUses}</span>
                          </div>

                          <h3 className="mt-1.5 font-display text-base font-semibold text-slate-100">
                            {m.name}
                          </h3>
                          <p className="mt-2 text-xs text-slate-400 leading-relaxed">{m.summary}</p>

                          <div className="mt-4 pt-3 border-t border-slate-800/80 space-y-1.5 text-[11px]">
                            <div className="text-slate-400">
                              <span className="text-slate-500">Service:</span>{' '}
                              <span className="font-mono text-slate-300">
                                {m.functions.join(', ')}
                              </span>
                            </div>
                            <div className="text-slate-400">
                              <span className="text-slate-500">Reads:</span>{' '}
                              <span className="text-slate-300">{m.reads}</span>
                            </div>
                            <div className="text-slate-400">
                              <span className="text-slate-500">Writes:</span>{' '}
                              <span className="text-slate-300">{m.writes}</span>
                            </div>
                            <div className="text-slate-400">
                              <span className="text-slate-500">Bank confirmation:</span>{' '}
                              <span className="text-slate-300">{m.needsFromBank}</span>
                            </div>
                          </div>
                        </div>

                        <div className="pt-2">
                          {permitted ? (
                            <button
                              type="button"
                              onClick={() => openModule(m, false)}
                              className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-sky-600 text-slate-100 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              Open {m.name}
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openModule(m, true)}
                              className="w-full py-2 px-3 rounded-lg border border-slate-800 bg-[#0B111E] hover:border-sky-500/50 text-slate-300 hover:text-sky-300 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              Switch role to preview
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* TAB 2: LAYERED SYSTEM ARCHITECTURE (Section 7 Figure 2 & Appendix A Figure A1) */}
      {archTab === 'layered' && (
        <div className="space-y-6">
          {/* Figure 2 & Figure A1: Three Simple Parts / Layered Web Architecture */}
          <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-6 space-y-5">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-sky-400" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Section 7 &amp; Appendix A · Three-tier layered architecture
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              Screens never write data directly. Every screen calls the TypeScript service layer, which enforces the permission module and business rules before updating the data store and writing an append-only audit event.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-4 space-y-2">
                <span className="font-mono text-xs text-sky-400">1. Interface layer (Screens)</span>
                <h3 className="text-sm font-semibold text-slate-100">What people see and use</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Role-aware navigation, sign-in gates (staff &amp; customer portal), work queue, 6 application detail tabs, decision form, reports, audit viewer, and administration.
                </p>
                <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-800">
                  Each person sees only the screens permitted for their role.
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-4 space-y-2">
                <span className="font-mono text-xs text-sky-400">2. Service layer (Rules)</span>
                <h3 className="text-sm font-semibold text-slate-100">What the system checks</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Central permission matrix (`permissions.ts`), entry checks (`validation.ts`), `runCompletenessCheck`, `buildCashflow`, `computeIndicators`, `recordDecision`, `transitionStatus`, and `getExternal`.
                </p>
                <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-800">
                  Every rule sits in one place so it applies the same way for staff and customers.
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-4 space-y-2">
                <span className="font-mono text-xs text-sky-400">3. Data store (Records)</span>
                <h3 className="text-sm font-semibold text-slate-100">What the system keeps</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  19 collections persisted in browser `localStorage` with synthetic seed data (`seed.ts`) and an append-only `audit_event` log. Maps 1:1 to PostgreSQL in production.
                </p>
                <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-800">
                  Audit rows can be added to, never edited or deleted.
                </p>
              </div>
            </div>
          </div>

          {/* Appendix A.2 Technology Choices */}
          <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Appendix A.2 · Architecture &amp; technology rationale (prototype vs production)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-[#0E1525]">
                    <th className="py-2.5 px-4 font-medium">Decision</th>
                    <th className="py-2.5 px-4 font-medium">Choice for the prototype</th>
                    <th className="py-2.5 px-4 font-medium">What changes for real production use</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {[
                    ['Architecture style', 'Layered web app: screens, service layer, browser store', 'Application server + PostgreSQL database behind same service contracts'],
                    ['Access control', 'Central permission module checked by every function + route guard', 'Bank single sign-on (SSO) + server & database row-level security'],
                    ['Audit log', 'Service layer appends every change; no edit or delete functions', 'Database triggers and restricted DB permissions (append-only)'],
                    ['Rules & analysis', 'Transparent versioned rules evaluated in TypeScript; no hidden scoring', 'Same rules; bank confirms thresholds in Section 11'],
                    ['External systems', 'Adapter functions (getExternal) returning sample data', 'Approved live Core Banking, Credit Bureau, and Ghana Card links'],
                    ['Customer sign-in', 'Separate portal with 10-char password, consent & 5-attempt lockout', 'Customer identity service + SMS one-time verification code'],
                  ].map(([dec, proto, prod]) => (
                    <tr key={dec}>
                      <td className="py-2.5 px-4 font-medium text-slate-200 whitespace-nowrap">{dec}</td>
                      <td className="py-2.5 px-4 text-slate-300">{proto}</td>
                      <td className="py-2.5 px-4 text-slate-400">{prod}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: 19 ENTITIES DATA DESIGN (Appendix C) */}
      {archTab === 'entities' && (
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
          <div className="p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-sky-400" />
              <div>
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Appendix C · 19-entity data model &amp; live browser store counts
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  `application` is the hub entity. `(A)` denotes audited entities whose changes write to `audit_event`.
                </p>
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 bg-[#0E1525]">
                  <th className="py-2.5 px-4 font-medium">Entity</th>
                  <th className="py-2.5 px-4 font-medium text-right">Live rows</th>
                  <th className="py-2.5 px-4 font-medium">Columns (Appendix C.2)</th>
                  <th className="py-2.5 px-4 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {ENTITY_CATALOG.map((ent) => {
                  const arr = db[ent.key] as unknown[];
                  return (
                    <tr key={ent.name} className="hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-mono text-sky-300 whitespace-nowrap">
                        {ent.name}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-100">
                        {arr?.length ?? 0}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-300">
                        {ent.cols}
                      </td>
                      <td className="py-2.5 px-4 text-slate-400">{ent.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: STAKEHOLDERS, GOALS & SECTION 11 DECISIONS NEEDED */}
      {archTab === 'stakeholders' && (
        <div className="space-y-6">
          {/* Section 2 Goals */}
          <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Section 2 · Target operational improvements
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-[#0E1525]">
                    <th className="py-2.5 px-4 font-medium">Measure</th>
                    <th className="py-2.5 px-4 font-medium">Today (estimate)</th>
                    <th className="py-2.5 px-4 font-medium">Goal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {[
                    ['Officer time on non-assessment work per application', 'About 10 hours', '5 hours or less'],
                    ['Time from application to decision', 'About 21 working days', '12 working days or less'],
                    ['Applications that arrive incomplete', 'About 65%', '30% or less'],
                    ['Applications with a standard cash-flow summary and evidence', 'None', 'All of them'],
                    ['Decisions recorded with officer name, date and reasons', 'Not standard', 'All of them'],
                    ['Cost to build', '—', 'No more than GHS 350,000, within 15 weeks'],
                  ].map(([m, today, goal]) => (
                    <tr key={m}>
                      <td className="py-2.5 px-4 text-slate-200 font-medium">{m}</td>
                      <td className="py-2.5 px-4 text-slate-400">{today}</td>
                      <td className="py-2.5 px-4 text-emerald-300 font-medium">{goal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 4.2 Influence & Interest Matrix */}
          <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Section 4.2 · Stakeholder influence and interest grid
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#0B111E] p-4">
                <p className="font-semibold text-slate-200">Higher influence · Lower interest (Keep satisfied)</p>
                <p className="text-slate-400 mt-1">
                  Bank of Ghana, Ghana Revenue Authority, senior management
                </p>
              </div>
              <div className="rounded-lg border border-sky-800/60 bg-sky-950/25 p-4">
                <p className="font-semibold text-sky-200">Higher influence · Higher interest (Work with closely)</p>
                <p className="text-slate-300 mt-1">
                  SME Credit Manager, credit officers, risk and compliance staff, internal audit, IT and operations
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0B111E] p-4">
                <p className="font-semibold text-slate-200">Lower influence · Lower interest (Keep an eye on)</p>
                <p className="text-slate-400 mt-1">
                  Credit bureaus, mobile money operators, external auditors
                </p>
              </div>
              <div className="rounded-lg border border-amber-800/50 bg-amber-950/20 p-4">
                <p className="font-semibold text-amber-200">Lower influence · Higher interest (Keep informed)</p>
                <p className="text-slate-300 mt-1">
                  Loan customers (SME owners), branch staff — special duty to keep the system simple, fair, and transparent.
                </p>
              </div>
            </div>
          </div>

          {/* Section 11 Decisions & Confirmations Needed */}
          <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-100">
                  Section 11 · 14 Decisions and confirmations needed from Meridian
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Stakeholders can check off items during review walkthroughs.
                </p>
              </div>
              <span className="font-mono text-xs text-sky-400">
                {Object.values(confirmedIds).filter(Boolean).length}/14 reviewed
              </span>
            </div>
            <div className="divide-y divide-slate-800/70 text-xs">
              {DECISIONS_NEEDED.map(([num, what, why, who]) => {
                const checked = Boolean(confirmedIds[num]);
                return (
                  <label
                    key={num}
                    className="p-3.5 flex items-start gap-3 hover:bg-slate-800/30 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setConfirmedIds((p) => ({ ...p, [num]: !checked }))
                      }
                      className="mt-0.5"
                    />
                    <div className="flex-1">
                      <p className={`font-medium ${checked ? 'text-emerald-300' : 'text-slate-200'}`}>
                        {num}. {what}
                      </p>
                      <p className="text-slate-400 mt-0.5">
                        {why} · <span className="text-slate-300">{who}</span>
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: TRACEABILITY & DATA PROTECTION ACT 843 */}
      {archTab === 'traceability' && (
        <div className="space-y-6">
          {/* Appendix E.3 Act 843 Privacy Principles */}
          <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Appendix E.3 · Privacy under Ghana&apos;s Data Protection Act, 2012 (Act 843)
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {[
                ['Purpose and lawfulness', 'Data collected only to assess the credit application; purpose recorded on the application.'],
                ['Minimisation', 'Only fields in Appendix C.2; nothing on family, religion, health, or unrelated traits.'],
                ['Accuracy', 'Corrections require a written reason; old value remains in audit; outputs recomputed.'],
                ['Security safeguards', 'Role-based access, masked Ghana Card/TIN, customer isolation, private storage in production.'],
                ['Accountability', 'Append-only audit trail of who accessed or changed what, including refused attempts.'],
                ['Participation & Retention', 'Customers see their own application and request corrections; retention period pending risk sign-off.'],
              ].map(([title, desc]) => (
                <div key={title} className="rounded-lg border border-slate-800 bg-[#0B111E] p-3">
                  <p className="font-semibold text-slate-200">{title}</p>
                  <p className="text-slate-400 mt-1">{desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Appendix G.1 Requirements Traceability Matrix */}
          <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
            <div className="p-4 border-b border-slate-800">
              <h2 className="font-display text-sm font-semibold text-slate-100">
                Appendix G.1 · Requirements traceability matrix (FR-01 to FR-26, NFR-01 to NFR-11)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-[#0E1525]">
                    <th className="py-2.5 px-4 font-medium">Requirement</th>
                    <th className="py-2.5 px-4 font-medium">Module / Design element</th>
                    <th className="py-2.5 px-4 font-medium">Implemented feature</th>
                    <th className="py-2.5 px-4 font-medium">Test ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {TRACEABILITY_ROWS.map(([req, elem, feat, tc]) => (
                    <tr key={req} className="hover:bg-slate-800/30">
                      <td className="py-2 px-4 font-mono text-sky-300 whitespace-nowrap">{req}</td>
                      <td className="py-2 px-4 text-slate-200 whitespace-nowrap">{elem}</td>
                      <td className="py-2 px-4 text-slate-300">{feat}</td>
                      <td className="py-2 px-4 font-mono text-slate-400 whitespace-nowrap">{tc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
