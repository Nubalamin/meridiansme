import React, { useState } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { Application, RiskIndicator } from '../../data/types';
import { useCreditStore } from '../../store/useCreditStore';
import {
  buildCashflow,
  computeIndicators,
  detectCashflowDiscrepancies,
  getExternal,
  updateTransactionQualityOrCategory,
} from '../../services/creditService';
import { formatGhs, QualityBadge } from '../ui/Badges';
import { hasTablePermission } from '../../services/permissions';

export const FinancialsTab: React.FC<{ app: Application }> = ({ app }) => {
  const { db, setDb, session, notify } = useCreditStore();
  const [sourceFilter, setSourceFilter] = useState<string>('all');

  if (!session) return null;

  const canEditTxns = hasTablePermission(session.role, 'transaction', 'U');
  const summaries = db.cashflow_summaries
    .filter((s) => s.application_ref === app.application_ref)
    .sort((a, b) => a.month.localeCompare(b.month));
  const warnings = detectCashflowDiscrepancies(db, app.application_ref);

  const txns = db.transactions
    .filter((t) => t.application_ref === app.application_ref)
    .filter((t) => sourceFilter === 'all' || t.source === sourceFilter)
    .sort((a, b) => b.txn_date.localeCompare(a.txn_date));

  const maxAbsNet = Math.max(1000, ...summaries.map((s) => Math.abs(s.net_cash_flow)));

  const handleRebuild = () => {
    const res = buildCashflow(db, session, app.application_ref);
    setDb(res.db);
    notify('success', 'Monthly cash-flow summary recomputed.');
  };

  return (
    <div className="space-y-6">
      {warnings.map((w, idx) => (
        <div
          key={idx}
          role="alert"
          className="rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5"
        >
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <span>{w}</span>
        </div>
      ))}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Monthly Cash Flow Table (Scene 6) */}
        <div className="lg:col-span-7 rounded-xl border border-slate-800/90 bg-[#111827] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Monthly cash flow (GHS)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Net cash flow = inflows − outflows · Weakest row label determines month reliability
                </p>
              </div>
              <button
                type="button"
                onClick={handleRebuild}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-[#0B111E] hover:bg-slate-800 text-xs text-slate-200 cursor-pointer shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Recompute
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Month</th>
                    <th className="py-2.5 px-3 font-medium text-right">Inflows</th>
                    <th className="py-2.5 px-3 font-medium text-right">Outflows</th>
                    <th className="py-2.5 px-3 font-medium text-right">Net</th>
                    <th className="py-2.5 pl-3 font-medium">Data quality</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-xs">
                  {summaries.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        No transactions recorded yet. Add entries on the Documents tab.
                      </td>
                    </tr>
                  ) : (
                    summaries.map((s) => (
                      <tr key={s.summary_id}>
                        <td className="py-3 pr-3 font-medium text-slate-200 whitespace-nowrap">
                          {s.month_label}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                          {s.total_inflow.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                          {s.total_outflow.toLocaleString()}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                            s.net_cash_flow >= 0 ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {s.net_cash_flow >= 0 ? '+' : ''}
                          {s.net_cash_flow.toLocaleString()}
                        </td>
                        <td className="py-3 pl-3">
                          <div className="flex flex-col gap-1">
                            <QualityBadge label={s.quality_label} />
                            <span className="text-[11px] text-slate-400">{s.quality_note}</span>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Net Cash Flow by Month Bar Chart (Scene 6) */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800/90 bg-[#111827] p-5 flex flex-col justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-100">
              Net cash flow by month
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Positive surplus above baseline, deficit below baseline
            </p>
          </div>

          <div className="mt-6 h-56 flex items-center justify-center">
            {summaries.length === 0 ? (
              <p className="text-xs text-slate-500">No monthly data</p>
            ) : (
              <svg viewBox="0 0 360 190" className="w-full h-full overflow-visible">
                {/* Zero baseline */}
                <line x1="20" y1="95" x2="345" y2="95" stroke="#334155" strokeWidth="1" />
                {summaries.map((s, idx) => {
                  const slotW = 310 / Math.max(summaries.length, 1);
                  const barW = Math.min(34, slotW * 0.56);
                  const x = 30 + idx * slotW + (slotW - barW) / 2;
                  const barH = Math.max(6, (Math.abs(s.net_cash_flow) / maxAbsNet) * 68);
                  const isPos = s.net_cash_flow >= 0;
                  const y = isPos ? 95 - barH : 95;
                  return (
                    <g key={s.summary_id}>
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={barH}
                        rx="3"
                        fill={isPos ? '#10B981' : '#EF4444'}
                      />
                      <text
                        x={x + barW / 2}
                        y={isPos ? y - 6 : y + barH + 12}
                        textAnchor="middle"
                        fill="#CBD5E1"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {s.net_cash_flow >= 0 ? '+' : ''}
                        {s.net_cash_flow.toLocaleString()}
                      </text>
                      <text
                        x={x + barW / 2}
                        y="180"
                        textAnchor="middle"
                        fill="#94A3B8"
                        fontSize="11"
                      >
                        {s.month_label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>
        </div>
      </div>

      {/* Transaction Ledger */}
      <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-100">
              Transactions ({txns.length})
            </h3>
            <p className="text-xs text-slate-400">
              Every money record requires a date, amount &gt; 0, direction, category, source, and quality label
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B111E] border border-slate-800">
            {(['all', 'bank', 'mobile_money', 'cash_book'] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  sourceFilter === src
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {src === 'all' ? 'All sources' : src.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0E1525]">
                <th className="py-2.5 px-4 font-medium">Date</th>
                <th className="py-2.5 px-4 font-medium">Category</th>
                <th className="py-2.5 px-4 font-medium">Source</th>
                <th className="py-2.5 px-4 font-medium">Direction</th>
                <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                <th className="py-2.5 px-4 font-medium">Quality label</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {txns.map((t) => (
                <tr key={t.transaction_id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                    {t.txn_date}
                  </td>
                  <td className="py-2.5 px-4 text-slate-200">{t.category}</td>
                  <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap">
                    {t.source.replace('_', ' ')}
                  </td>
                  <td
                    className={`py-2.5 px-4 whitespace-nowrap font-medium ${
                      t.direction === 'inflow' ? 'text-emerald-300' : 'text-slate-300'
                    }`}
                  >
                    {t.direction}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-100 whitespace-nowrap">
                    {formatGhs(t.amount)}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {canEditTxns ? (
                      <select
                        value={t.quality_label}
                        onChange={(e) => {
                          const res = updateTransactionQualityOrCategory(
                            db,
                            session,
                            t.transaction_id,
                            { quality_label: e.target.value as any }
                          );
                          setDb(res.db);
                          if (res.ok) notify('success', 'Quality label updated & cash flow rebuilt.');
                        }}
                        aria-label={`Quality label for ${t.category}`}
                        className="rounded-md border border-slate-700 bg-[#0B111E] px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
                      >
                        <option value="verified">Verified</option>
                        <option value="estimated">Estimated</option>
                        <option value="unverified">Unverified</option>
                        <option value="incomplete">Incomplete</option>
                      </select>
                    ) : (
                      <QualityBadge label={t.quality_label} />
                    )}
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

export const RiskEvidenceTab: React.FC<{ app: Application }> = ({ app }) => {
  const { db, setDb, session, notify } = useCreditStore();
  const [evidenceIndicator, setEvidenceIndicator] = useState<RiskIndicator | null>(null);

  if (!session) return null;

  const indicators = db.risk_indicators.filter(
    (i) => i.application_ref === app.application_ref
  );

  const handleCompute = () => {
    const res = computeIndicators(db, session, app.application_ref);
    setDb(res.db);
    notify('success', 'Risk indicators recomputed with mandatory evidence links.');
  };

  const handleRunExternal = (target: 'core_banking' | 'credit_bureau', unavailable = false) => {
    const res = getExternal(db, session, app.application_ref, target, unavailable);
    setDb(res.db);
    notify(res.ok ? 'info' : 'error', res.message ?? res.error ?? 'Completed');
  };

  return (
    <div className="space-y-6">
      {/* Scene 7 Notice */}
      <div className="rounded-lg border border-sky-800/70 bg-sky-950/40 px-4 py-3 text-xs text-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <span>
          Indicators highlight points to check. There is no score and no recommendation to approve or reject.
        </span>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCompute}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 cursor-pointer whitespace-nowrap"
          >
            Recompute indicators
          </button>
          {(session.role === 'credit_officer' || session.role === 'credit_manager') && (
            <button
              type="button"
              onClick={() => handleRunExternal('credit_bureau', false)}
              className="px-3 py-1.5 rounded-md border border-slate-700 bg-[#0B111E] hover:bg-slate-800 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
            >
              Run simulated bureau check
            </button>
          )}
        </div>
      </div>

      {indicators.length === 0 ? (
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-8 text-center">
          <p className="text-sm font-medium text-slate-200">
            No risk indicators raised for {app.application_ref}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            All evaluated rules are currently within Meridian thresholds, or supporting evidence has not flagged an exception.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {indicators.map((ind) => (
            <div
              key={ind.indicator_id}
              className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-base font-semibold text-slate-100">
                    {ind.title}
                  </h3>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
                      ind.review_state === 'reviewed'
                        ? 'border-emerald-800/70 bg-emerald-950/60 text-emerald-300'
                        : 'border-amber-800/70 bg-amber-950/60 text-amber-300'
                    }`}
                  >
                    {ind.review_state === 'reviewed' ? 'Reviewed' : 'Open'}
                  </span>
                </div>

                <p className="mt-2 text-sm text-slate-200 font-medium">
                  {ind.measured_display}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Evidence: {ind.evidence_summary}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {ind.is_simulated_unverified && <QualityBadge label="unverified" />}
                  <span className="text-[11px] font-mono text-slate-400">
                    {ind.supporting_info.length} linked record(s)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEvidenceIndicator(ind)}
                  className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer whitespace-nowrap"
                >
                  View evidence
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Evidence Drawer / Modal */}
      {evidenceIndicator && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="max-w-2xl w-full rounded-xl border border-slate-700 bg-[#111827] p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-3">
              <div>
                <h4 className="font-display text-lg font-semibold text-slate-100">
                  Evidence · {evidenceIndicator.title}
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {evidenceIndicator.measured_display} · Supporting IDs: {evidenceIndicator.supporting_info.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEvidenceIndicator(null)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 cursor-pointer"
                aria-label="Close evidence"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {evidenceIndicator.supporting_info.map((id) => {
                const txn = db.transactions.find((t) => t.transaction_id === id);
                if (txn) {
                  return (
                    <div
                      key={id}
                      className="rounded-lg border border-slate-800 bg-[#0B111E] p-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-medium text-slate-200">{txn.category}</p>
                        <p className="text-slate-400 font-mono">
                          {txn.txn_date} · {txn.source} · {txn.direction}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-slate-100">{formatGhs(txn.amount)}</p>
                        <QualityBadge label={txn.quality_label} />
                      </div>
                    </div>
                  );
                }

                const doc = db.documents.find((d) => d.document_id === id);
                if (doc) {
                  return (
                    <div
                      key={id}
                      className="rounded-lg border border-slate-800 bg-[#0B111E] p-3"
                    >
                      <p className="font-medium text-slate-200">{doc.doc_type}</p>
                      <p className="text-slate-400 font-mono mt-0.5">
                        {doc.file_path} · {doc.source}
                      </p>
                      {doc.unclear_note && (
                        <p className="text-amber-300 mt-1">{doc.unclear_note}</p>
                      )}
                    </div>
                  );
                }

                const ext = db.external_requests.find((e) => e.request_id === id);
                if (ext) {
                  return (
                    <div
                      key={id}
                      className="rounded-lg border border-slate-800 bg-[#0B111E] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-200">
                          Simulated {ext.target.replace('_', ' ')} response
                        </span>
                        <QualityBadge label="unverified" />
                      </div>
                      <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto">
                        {JSON.stringify(ext.payload, null, 2)}
                      </pre>
                    </div>
                  );
                }

                const sum = db.cashflow_summaries.find((s) => s.summary_id === id);
                if (sum) {
                  return (
                    <div
                      key={id}
                      className="rounded-lg border border-slate-800 bg-[#0B111E] p-3 flex items-center justify-between"
                    >
                      <span className="font-medium text-slate-200">{sum.month_label} Summary</span>
                      <span className="font-mono text-slate-200">
                        Inflow {formatGhs(sum.total_inflow)} · Net {formatGhs(sum.net_cash_flow)}
                      </span>
                    </div>
                  );
                }

                return (
                  <div key={id} className="font-mono text-slate-400">
                    Record ID: {id}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
