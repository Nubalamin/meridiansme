import React, { useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useCreditStore } from '../../store/useCreditStore';
import { getAuditView, getReportsData } from '../../services/creditService';
import { formatGhs, formatShortDate, StatusBadge } from '../ui/Badges';

export const MyDecisionsScreen: React.FC = () => {
  const { db, session, navigateTo } = useCreditStore();
  if (!session) return null;

  const pendingApps = db.applications.filter((a) => a.current_status === 'pending_decision');
  const myDecisions =
    session.role === 'credit_manager'
      ? db.decisions
      : db.decisions.filter((d) => d.decided_by === session.userId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-100">
          Decision management
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Module 6 · Applications waiting for a person&apos;s decision and completed decision records
        </p>
      </div>

      <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
        <div className="p-4 border-b border-slate-800">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Awaiting decision ({pendingApps.length})
          </h2>
        </div>
        <div className="divide-y divide-slate-800/70">
          {pendingApps.length === 0 ? (
            <p className="p-6 text-xs text-slate-400">No applications currently pending decision.</p>
          ) : (
            pendingApps.map((app) => {
              const bus = db.businesses.find((b) => b.business_id === app.business_id);
              return (
                <div
                  key={app.application_ref}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs text-sky-400">{app.application_ref}</span>
                      <span className="text-sm font-medium text-slate-100">{bus?.legal_name}</span>
                      <StatusBadge status={app.current_status} />
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Requested {formatGhs(app.requested_amount)} · {app.purpose}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('application_detail', app.application_ref, 'decision')}
                    className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer whitespace-nowrap self-start sm:self-auto"
                  >
                    Open decision tab
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
        <div className="p-4 border-b border-slate-800">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Recorded decisions ({myDecisions.length})
          </h2>
        </div>
        {myDecisions.length === 0 ? (
          <p className="p-6 text-xs text-slate-400">
            No decisions recorded in this session yet. Open an application in Pending decision (e.g. MCB-0003) to record one.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {myDecisions.map((d) => {
              const app = db.applications.find((a) => a.application_ref === d.application_ref);
              const bus = app ? db.businesses.find((b) => b.business_id === app.business_id) : null;
              return (
                <div
                  key={d.decision_id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs text-sky-400">{d.application_ref}</span>
                      <span className="text-sm font-medium text-slate-100">{bus?.legal_name}</span>
                      <StatusBadge status={d.decision} />
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Limit {formatGhs(d.credit_limit)} · Decided by {d.decided_by_name} ·{' '}
                      {formatShortDate(d.decided_at)}
                    </p>
                    <p className="text-xs text-slate-300 mt-1">{d.reasons}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateTo('application_detail', d.application_ref, 'history')}
                    className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer shrink-0"
                  >
                    Inspect audit
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const ReportsScreen: React.FC = () => {
  const { db, session } = useCreditStore();
  if (!session) return null;

  const rep = getReportsData(db, session);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            Operational reports (sample data)
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Module 8 Reporting · Scope: {rep.scopeLabel} · Outcome figures come from officer decisions, never the system
          </p>
        </div>
      </div>

      {/* Scene 11: 3 Goal Progress Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5">
          <p className="font-mono text-3xl font-semibold text-slate-100 tabular-nums">
            {rep.avgTurnaroundDays} days
          </p>
          <p className="text-sm text-slate-300 mt-1">Average turnaround</p>
          <p className="text-xs text-slate-500 mt-0.5">Target: {rep.targetTurnaroundDays} days or less</p>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5">
          <p className="font-mono text-3xl font-semibold text-amber-300 tabular-nums">
            {rep.incompleteAtFirstPct}%
          </p>
          <p className="text-sm text-slate-300 mt-1">Incomplete at first submission</p>
          <p className="text-xs text-slate-500 mt-0.5">Target: {rep.targetIncompletePct}% or less</p>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5">
          <p className="font-mono text-3xl font-semibold text-emerald-300 tabular-nums">
            {rep.decisionsWithReasonsPct}%
          </p>
          <p className="text-sm text-slate-300 mt-1">Decisions recorded with reasons</p>
          <p className="text-xs text-slate-500 mt-0.5">Target: {rep.targetDecisionsWithReasonsPct}%</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Turnaround by Month */}
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5">
          <h2 className="font-display text-base font-semibold text-slate-100">
            Turnaround by month (days)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Baseline estimate: 21 working days · Goal: 12 working days or less
          </p>
          <div className="mt-6 h-48">
            <svg viewBox="0 0 360 160" className="w-full h-full overflow-visible">
              <line x1="20" y1="130" x2="340" y2="130" stroke="#334155" strokeWidth="1" />
              {rep.turnaroundByMonth.map((m, idx) => {
                const slot = 300 / rep.turnaroundByMonth.length;
                const barW = 42;
                const x = 35 + idx * slot + (slot - barW) / 2;
                const h = (m.days / 24) * 105;
                const y = 130 - h;
                return (
                  <g key={m.month}>
                    <rect x={x} y={y} width={barW} height={h} rx="4" fill="#0EA5E9" />
                    <text
                      x={x + barW / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fill="#E2E8F0"
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {m.days}
                    </text>
                    <text
                      x={x + barW / 2}
                      y="148"
                      textAnchor="middle"
                      fill="#94A3B8"
                      fontSize="11"
                    >
                      {m.month}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Decision Outcomes */}
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Decision outcomes (sample historical + live)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Live session decisions: {rep.outcomesBreakdown.approvedCount} approved ·{' '}
              {rep.outcomesBreakdown.rejectedCount} rejected ·{' '}
              {rep.outcomesBreakdown.withdrawnCount} withdrawn
            </p>
          </div>

          <div className="mt-6 space-y-4">
            {rep.outcomesBreakdown.sampleHistorical.map((row) => (
              <div key={row.label} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-200 font-medium">{row.label}</span>
                  <span className="font-mono text-slate-300 tabular-nums">{row.pct}%</span>
                </div>
                <div className="h-3 rounded-md bg-[#0B111E] overflow-hidden border border-slate-800">
                  <div
                    className={`h-full rounded-md ${
                      row.tone === 'emerald'
                        ? 'bg-emerald-600'
                        : row.tone === 'rose'
                        ? 'bg-rose-600'
                        : 'bg-slate-500'
                    }`}
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AuditViewerScreen: React.FC = () => {
  const { db, session } = useCreditStore();
  const [entityFilter, setEntityFilter] = useState<string>('all');
  const [actionFilter, setActionFilter] = useState<string>('');

  if (!session) return null;

  const visibleEvents = getAuditView(db, session);
  const filtered = useMemo(() => {
    return visibleEvents.filter((e) => {
      if (entityFilter !== 'all' && e.entity_type !== entityFilter) return false;
      if (
        actionFilter.trim() &&
        !`${e.action} ${e.detail} ${e.entity_id} ${e.user_label}`
          .toLowerCase()
          .includes(actionFilter.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [visibleEvents, entityFilter, actionFilter]);

  const refusedCount = visibleEvents.filter((e) => e.action === 'Access refused').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">Audit viewer</h1>
          <p className="text-xs text-slate-400 mt-1">
            Module 8 Audit ·{' '}
            {session.role === 'it_admin'
              ? 'Showing technical and security events only (applicant data hidden)'
              : session.role === 'credit_officer'
              ? 'Showing your own recorded actions'
              : 'Showing full append-only record of all actions and refused access attempts'}
          </p>
        </div>
        <div className="text-xs text-slate-400 font-mono">
          {filtered.length} entries · {refusedCount} refused attempts logged
        </div>
      </div>

      {/* Scene 10 Guarantee Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <p className="text-xs font-semibold text-slate-200 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            Access control enforcement
          </p>
          <p className="text-xs text-slate-400 mt-1">
            When an IT administrator or customer tries to open restricted applicant data, access is refused and the attempt is logged below.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <p className="text-xs font-semibold text-slate-200">What the log guarantees</p>
          <p className="text-xs text-slate-400 mt-1">
            Who, what, and when for every important action. Entries are append-only and can never be edited or deleted.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#111827] border border-slate-800">
          {['all', 'application', 'business', 'decision', 'override_record', 'customer_account', 'indicator_rule'].map(
            (ent) => (
              <button
                key={ent}
                type="button"
                onClick={() => setEntityFilter(ent)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  entityFilter === ent
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {ent === 'all' ? 'All entities' : ent.replace('_', ' ')}
              </button>
            )
          )}
        </div>
        <input
          type="text"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          placeholder="Search actor, action, ref..."
          className="w-full sm:w-64 rounded-lg border border-slate-800 bg-[#111827] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
        />
      </div>

      <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-[#0E1525]">
                <th className="py-2.5 px-4 font-medium">When</th>
                <th className="py-2.5 px-4 font-medium">Who</th>
                <th className="py-2.5 px-4 font-medium">Action</th>
                <th className="py-2.5 px-4 font-medium">Entity</th>
                <th className="py-2.5 px-4 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No records match your filters
                  </td>
                </tr>
              ) : (
                filtered.map((evt) => (
                  <tr
                    key={evt.event_id}
                    className={
                      evt.action === 'Access refused' ? 'bg-rose-950/20' : 'hover:bg-slate-800/30'
                    }
                  >
                    <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap tabular-nums">
                      {formatShortDate(evt.event_time)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-200 whitespace-nowrap">
                      {evt.user_label}
                    </td>
                    <td
                      className={`py-2.5 px-4 font-medium whitespace-nowrap ${
                        evt.action === 'Access refused' ? 'text-rose-300' : 'text-sky-300'
                      }`}
                    >
                      {evt.action}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                      {evt.entity_type} · {evt.entity_id}
                    </td>
                    <td className="py-2.5 px-4 text-slate-300">{evt.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
