import React, { useState } from 'react';
import { CheckCircle2, Play, ShieldCheck, XCircle } from 'lucide-react';
import { useCreditStore } from '../../store/useCreditStore';
import {
  approveRuleUpdate,
  proposeRuleUpdate,
  toggleCustomerLock,
  toggleUserActive,
} from '../../services/creditService';
import { canApproveRules, ROLE_DISPLAY } from '../../services/permissions';
import { runSelfCheckSuite, TestCaseResult } from '../../services/testSuite';

export const AdminRulesScreen: React.FC = () => {
  const { db, setDb, session, notify } = useCreditStore();
  const [ruleEdits, setRuleEdits] = useState<Record<string, string>>({});
  const [testResults, setTestResults] = useState<TestCaseResult[] | null>(null);

  if (!session) return null;

  const isItAdmin = session.role === 'it_admin';
  const canApprove = canApproveRules(session.role);

  const handlePropose = (ruleId: string, currentVal: number) => {
    const val = Number(ruleEdits[ruleId] ?? currentVal);
    const res = proposeRuleUpdate(db, session, ruleId, val);
    setDb(res.db);
    notify(res.ok ? 'success' : 'error', res.message ?? res.error ?? 'Failed');
  };

  const handleApprove = (ruleId: string) => {
    const res = approveRuleUpdate(db, session, ruleId);
    setDb(res.db);
    notify(res.ok ? 'success' : 'error', res.message ?? res.error ?? 'Failed');
  };

  const handleRunTests = () => {
    setTestResults(runSelfCheckSuite());
    notify('success', 'Automated verification checks completed.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            Access, rules & self-checks
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Appendix E.1 governance · IT Admin proposes configuration changes; Risk & Compliance or SME Credit Manager approves. No applicant data is exposed to IT Admin.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunTests}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Play className="h-3.5 w-3.5" />
          Run Appendix G.2 self-checks
        </button>
      </div>

      {/* Self-Check Results (Appendix F.5 Step 6) */}
      {testResults && (
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Self-check test suite ({testResults.filter((t) => t.passed).length}/
              {testResults.length} passed)
            </h2>
            <span className="text-xs text-slate-400">Runs directly against service layer</span>
          </div>
          <div className="divide-y divide-slate-800/70 text-xs">
            {testResults.map((t) => (
              <div
                key={t.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sky-400">{t.id}</span>
                    <span className="font-medium text-slate-200">{t.name}</span>
                  </div>
                  <p className="text-slate-400 mt-0.5">
                    {t.requirement} · {t.detail}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium whitespace-nowrap self-start sm:self-auto ${
                    t.passed
                      ? 'border-emerald-800/70 bg-emerald-950/60 text-emerald-300'
                      : 'border-rose-800/70 bg-rose-950/60 text-rose-300'
                  }`}
                >
                  {t.passed ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Pass
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3.5 w-3.5" /> Fail
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Versioned Indicator Rules (Fairness NFR-09) */}
      <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Versioned risk indicator rules (sample thresholds)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Fairness control (NFR-09): Rules contain no personal attributes (gender, religion, ethnicity).
            </p>
          </div>
        </div>
        <div className="divide-y divide-slate-800/70 text-xs">
          {db.indicator_rules.map((rule) => (
            <div
              key={rule.rule_id}
              className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sky-400">v{rule.version}</span>
                  <span className="font-medium text-slate-100">{rule.title}</span>
                </div>
                <p className="text-slate-400 mt-0.5 font-mono">
                  {rule.parameter} = {rule.value} {rule.unit}
                </p>
                {rule.pending_value !== undefined && (
                  <p className="text-amber-300 mt-1">
                    Pending change: {rule.pending_value} {rule.unit} (proposed by {rule.pending_proposed_by})
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isItAdmin && (
                  <>
                    <input
                      type="number"
                      step="0.05"
                      value={ruleEdits[rule.rule_id] ?? String(rule.value)}
                      onChange={(e) =>
                        setRuleEdits((p) => ({ ...p, [rule.rule_id]: e.target.value }))
                      }
                      className="w-24 rounded-lg border border-slate-800 bg-[#0B111E] px-2.5 py-1.5 font-mono text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handlePropose(rule.rule_id, rule.value)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium cursor-pointer whitespace-nowrap"
                    >
                      Propose change
                    </button>
                  </>
                )}
                {canApprove && rule.pending_value !== undefined && (
                  <button
                    type="button"
                    onClick={() => handleApprove(rule.rule_id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-medium cursor-pointer whitespace-nowrap"
                  >
                    Approve v{rule.version + 1}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Staff Accounts & Customer Account Locks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
          <div className="p-4 border-b border-slate-800">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Staff accounts & role limits
            </h2>
          </div>
          <div className="divide-y divide-slate-800/70 text-xs">
            {db.app_users.map((u) => {
              const roleMeta = db.roles.find((r) => r.role_id === u.role_id);
              return (
                <div key={u.user_id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-100">{u.full_name}</p>
                    <p className="text-slate-400">
                      {ROLE_DISPLAY[u.role_name]} ·{' '}
                      {roleMeta?.decision_limit
                        ? `Limit GHS ${roleMeta.decision_limit.toLocaleString()}`
                        : 'No decision limit'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md border px-2 py-0.5 ${
                        u.active
                          ? 'border-emerald-800/70 bg-emerald-950/60 text-emerald-300'
                          : 'border-rose-800/70 bg-rose-950/60 text-rose-300'
                      }`}
                    >
                      {u.active ? 'Active' : 'Inactive'}
                    </span>
                    {isItAdmin && u.user_id !== session.userId && (
                      <button
                        type="button"
                        onClick={() => {
                          const res = toggleUserActive(db, session, u.user_id);
                          setDb(res.db);
                          notify(res.ok ? 'success' : 'error', res.message ?? res.error ?? '');
                        }}
                        className="px-2.5 py-1 rounded-md border border-slate-700 hover:bg-slate-800 text-slate-300 cursor-pointer"
                      >
                        {u.active ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
          <div className="p-4 border-b border-slate-800">
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Customer accounts (lock / unlock only — no application view)
            </h2>
          </div>
          <div className="divide-y divide-slate-800/70 text-xs">
            {db.customer_accounts.map((c) => (
              <div key={c.customer_id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-slate-100">{c.full_name}</p>
                  <p className="text-slate-400 font-mono">{c.email}</p>
                  <p className="text-slate-500 mt-0.5">Consent: {c.consent_version}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md border px-2 py-0.5 ${
                      c.locked_by_admin
                        ? 'border-rose-800/70 bg-rose-950/60 text-rose-300'
                        : 'border-emerald-800/70 bg-emerald-950/60 text-emerald-300'
                    }`}
                  >
                    {c.locked_by_admin ? 'Locked' : 'Unlocked'}
                  </span>
                  {isItAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = toggleCustomerLock(db, session, c.customer_id);
                        setDb(res.db);
                        notify(res.ok ? 'success' : 'error', res.message ?? res.error ?? '');
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-700 hover:bg-slate-800 text-slate-300 cursor-pointer"
                    >
                      {c.locked_by_admin ? 'Unlock' : 'Lock'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Approved Checklist v3 */}
      <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5">
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="h-4 w-4 text-sky-400" />
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Approved SME Loan Checklist (v3 · 6 required items)
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {db.checklist_items.map((item) => (
            <div
              key={item.item_id}
              className="rounded-lg border border-slate-800 bg-[#0B111E] p-3"
            >
              <p className="font-medium text-slate-200">{item.description}</p>
              <p className="text-slate-500 mt-0.5">
                {item.application_type} · Match: {item.match_source}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Appendix E.1 Role Permissions Matrix */}
      <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
        <div className="p-4 border-b border-slate-800">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Role permissions by table (Appendix E.1)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            C Create · R Read · U Update · N None — enforced by the central permission module across all 10 modules.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-[#0E1525]">
                <th className="py-2.5 px-4 font-medium">Data / Tables</th>
                <th className="py-2.5 px-4 font-medium">Credit officer</th>
                <th className="py-2.5 px-4 font-medium">SME Credit Manager</th>
                <th className="py-2.5 px-4 font-medium">Risk &amp; compliance</th>
                <th className="py-2.5 px-4 font-medium">IT administrator</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {[
                ['business, application', 'C R U (own and assigned)', 'R', 'R', 'N'],
                ['document, transaction', 'C R U', 'R', 'R', 'N'],
                ['checklist_result, cashflow_summary, risk_indicator', 'R (written by functions)', 'R', 'R', 'N'],
                ['decision, override_record', 'R; written only by recordDecision', 'R; written by function', 'R', 'N'],
                ['status_history', 'R', 'R', 'R', 'N'],
                ['indicator_rule, checklist_item', 'R', 'R', 'R; approve changes', 'C U (needs approval)'],
                ['app_user, role', 'R (own)', 'R', 'R (own)', 'C R U'],
                ['audit_event', 'R (own actions)', 'R', 'R', 'R (technical events only)'],
              ].map(([tbl, co, cm, rc, it]) => (
                <tr key={tbl}>
                  <td className="py-2.5 px-4 font-mono text-sky-300">{tbl}</td>
                  <td className="py-2.5 px-4 text-slate-200">{co}</td>
                  <td className="py-2.5 px-4 text-slate-200">{cm}</td>
                  <td className="py-2.5 px-4 text-slate-200">{rc}</td>
                  <td className={`py-2.5 px-4 ${it === 'N' ? 'text-rose-400 font-mono' : 'text-slate-200'}`}>
                    {it}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
