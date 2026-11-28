import React from 'react';
import { ArrowUpRight, Lock } from 'lucide-react';
import { ApplicationTabId, NavViewId } from '../../data/types';
import { useCreditStore } from '../../store/useCreditStore';
import { canAccessRoute } from '../../services/permissions';

interface ModuleDescriptor {
  num: string;
  name: string;
  group: 'Front Door' | 'Application Journey' | 'Running Alongside';
  summary: string;
  whoUses: string;
  functions: string[];
  reads: string;
  writes: string;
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
    functions: ['registerCustomer', 'signInCustomer', 'saveDraft', 'submitOwnApplication', 'addOwnDocument', 'replyToBank'],
    reads: 'customer_account, own application, checklist_result, customer_message',
    writes: 'customer_account, application, document, customer_message',
    targetView: 'customer_portal',
    suggestedCustomer: true,
  },
  {
    num: '01',
    name: 'Application Management',
    group: 'Application Journey',
    summary: 'Records who is applying and for how much, gives the application a unique MCB-0000 reference, and handles corrections with written reasons.',
    whoUses: 'Customer or Credit officer',
    functions: ['createApplication', 'updateBusiness'],
    reads: 'business, app_user',
    writes: 'business, application',
    targetView: 'new_application',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '02',
    name: 'Document Management',
    group: 'Application Journey',
    summary: 'Keeps uploaded document metadata (PDF, JPG, PNG, CSV up to 5 MB) and transaction rows typed manually or imported from CSV.',
    whoUses: 'Customer or Credit officer',
    functions: ['recordDocumentDetails', 'addTransaction', 'importCsvTransactions'],
    reads: 'application',
    writes: 'document, transaction',
    targetView: 'application_detail',
    targetApp: 'MCB-0002',
    targetTab: 'documents',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '03',
    name: 'Completeness Checking',
    group: 'Application Journey',
    summary: 'Compares the application with the approved 6-item checklist and marks items Complete, Missing or Unclear. Never rejects for missing items.',
    whoUses: 'System, then customer & credit officer',
    functions: ['runCompletenessCheck'],
    reads: 'checklist_item, document, transaction',
    writes: 'checklist_result, status via workflow',
    targetView: 'application_detail',
    targetApp: 'MCB-0002',
    targetTab: 'checklist',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '04',
    name: 'Financial Assessment',
    group: 'Application Journey',
    summary: 'Arranges records into monthly cash-flow figures, assigns the weakest data-quality label per month, and warns when sources disagree.',
    whoUses: 'System, then credit officer',
    functions: ['buildCashflow', 'detectCashflowDiscrepancies'],
    reads: 'transaction',
    writes: 'cashflow_summary',
    targetView: 'application_detail',
    targetApp: 'MCB-0003',
    targetTab: 'financials',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '05',
    name: 'Risk Evidence',
    group: 'Application Journey',
    summary: 'Computes points that may need attention, each backed by mandatory transaction, document or bureau evidence. Never outputs a credit score.',
    whoUses: 'Credit officer, Risk & compliance',
    functions: ['computeIndicators'],
    reads: 'cashflow_summary, transaction, indicator_rule, external_request',
    writes: 'risk_indicator',
    targetView: 'application_detail',
    targetApp: 'MCB-0003',
    targetTab: 'risk_evidence',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '06',
    name: 'Decision Management',
    group: 'Application Journey',
    summary: 'Lets an authorised officer or manager mark each risk flag Followed or Overridden (with written reason) and record Approve, Reject and credit limit.',
    whoUses: 'Credit officer, SME Credit Manager',
    functions: ['recordDecision'],
    reads: 'application, risk_indicator',
    writes: 'decision, override_record, status via workflow',
    targetView: 'application_detail',
    targetApp: 'MCB-0003',
    targetTab: 'decision',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '07',
    name: 'Workflow and Notifications',
    group: 'Running Alongside',
    summary: 'Enforces the 10-stage workflow transitions, maintains insert-only status history, and logs simulated missing-item reminders.',
    whoUses: 'System & credit staff',
    functions: ['transitionStatus', 'sendReminder'],
    reads: 'application, checklist_result',
    writes: 'status_history, notification',
    targetView: 'work_queue',
    suggestedUserId: 'usr-efua',
  },
  {
    num: '08',
    name: 'Reporting and Audit',
    group: 'Running Alongside',
    summary: 'Maintains the append-only audit trail (including refused access attempts) and produces turnaround, completeness and outcome reports.',
    whoUses: 'SME Credit Manager, Risk & compliance, Internal audit',
    functions: ['getReportsData', 'getAuditView'],
    reads: 'all tables (scoped by role)',
    writes: 'none (read-only views)',
    targetView: 'reports',
    suggestedUserId: 'usr-nana',
  },
  {
    num: '09',
    name: 'Integration Component',
    group: 'Running Alongside',
    summary: 'Adapter layer linking to Core Banking and Credit Bureau using simulated sample responses and logging every exchange in external_request.',
    whoUses: 'System & credit staff',
    functions: ['getExternal'],
    reads: 'sample data',
    writes: 'external_request, transaction',
    targetView: 'integrations',
    suggestedUserId: 'usr-efua',
  },
];

export const ModulesOverview: React.FC = () => {
  const { db, session, navigateTo, signInAsStaff, signInAsCustomerSession } = useCreditStore();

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

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            System Modules Architecture (1–10)
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-3xl">
            Every module in Section 6 & Appendix D.1 is implemented against a shared TypeScript service layer and Appendix E.1 permission matrix. Select any module to open its live interface.
          </p>
        </div>
        <div className="text-xs text-slate-400 shrink-0">
          Signed in as <span className="text-slate-100 font-medium">{session.fullName}</span> ·{' '}
          <span className="text-sky-400">{session.roleLabel}</span>
        </div>
      </div>

      {(['Front Door', 'Application Journey', 'Running Alongside'] as const).map((groupName) => {
        const items = MODULES.filter((m) => m.group === groupName);
        return (
          <section key={groupName} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-300">
                {groupName}
              </h2>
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
                          Module {m.num}
                        </span>
                        <span className="text-xs text-slate-400 truncate">
                          {m.whoUses}
                        </span>
                      </div>

                      <h3 className="mt-1.5 font-display text-base font-semibold text-slate-100">
                        {m.name}
                      </h3>

                      <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                        {m.summary}
                      </p>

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
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2">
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

      {/* Access Control & Governance Banner */}
      <section className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-100">
            Access Control, Governance & Automated Verification
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Applies across all 10 modules. Inspect the Appendix E.1 role-permission matrix, risk rule approvals, or run live TC-01 to TC-20 self-checks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!canAccessRoute(session.role, 'administration')) {
              signInAsStaff('usr-kwesi');
            }
            navigateTo('administration');
          }}
          className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Open Admin & Self-Check Suite
        </button>
      </section>
    </div>
  );
};
