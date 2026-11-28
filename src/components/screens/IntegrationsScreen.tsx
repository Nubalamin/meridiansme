import React, { useState } from 'react';
import { Network } from 'lucide-react';
import { useCreditStore } from '../../store/useCreditStore';
import { getExternal } from '../../services/creditService';
import { formatShortDate, QualityBadge } from '../ui/Badges';

export const IntegrationsScreen: React.FC = () => {
  const { db, setDb, session, notify } = useCreditStore();
  const [appRef, setAppRef] = useState(db.applications[0]?.application_ref ?? 'MCB-0001');
  const [target, setTarget] = useState<'core_banking' | 'credit_bureau'>('credit_bureau');
  const [simulateUnavailable, setSimulateUnavailable] = useState(false);

  if (!session) return null;

  const canInvoke = session.role === 'credit_officer' || session.role === 'credit_manager';

  const handleTrigger = (e: React.FormEvent) => {
    e.preventDefault();
    const res = getExternal(db, session, appRef, target, simulateUnavailable);
    setDb(res.db);
    notify(res.ok ? 'info' : 'error', res.message ?? res.error ?? 'Request logged.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-100">
          Integration component (simulated)
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Module 9 · Adapter layer for Core Banking and Credit Bureau. All exchanges are simulated and logged in external_request (ACC-12).
        </p>
      </div>

      {/* Trigger Form */}
      <form
        onSubmit={handleTrigger}
        className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Network className="h-4 w-4 text-sky-400" />
          Run simulated external lookup
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Application</label>
            <select
              value={appRef}
              onChange={(e) => setAppRef(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 font-mono text-slate-100"
            >
              {db.applications.map((a) => (
                <option key={a.application_ref} value={a.application_ref}>
                  {a.application_ref}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">External target</label>
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value as 'core_banking' | 'credit_bureau')}
              className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-slate-100"
            >
              <option value="credit_bureau">Credit bureau (simulated)</option>
              <option value="core_banking">Core banking (simulated)</option>
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer pb-2">
              <input
                type="checkbox"
                checked={simulateUnavailable}
                onChange={(e) => setSimulateUnavailable(e.target.checked)}
              />
              Simulate unavailable response (TC-02)
            </label>
          </div>
        </div>
        <button
          type="submit"
          disabled={!canInvoke}
          className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-medium text-white cursor-pointer disabled:cursor-not-allowed"
        >
          {canInvoke ? 'Execute getExternal (simulated)' : 'Read-only for Risk & Compliance'}
        </button>
      </form>

      {/* Logged Exchanges */}
      <div className="space-y-3">
        <h2 className="font-display text-sm font-semibold text-slate-200">
          Logged external requests ({db.external_requests.length})
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {db.external_requests.map((req) => (
            <div
              key={req.request_id}
              className="rounded-xl border border-slate-800/90 bg-[#111827] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-sky-400">
                  {req.application_ref} · {req.target}
                </span>
                <div className="flex items-center gap-2">
                  <QualityBadge
                    label={req.response_state === 'unavailable' ? 'unverified' : 'unverified'}
                  />
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-mono ${
                      req.response_state === 'ok'
                        ? 'border-emerald-800/70 bg-emerald-950/60 text-emerald-300'
                        : 'border-amber-800/70 bg-amber-950/60 text-amber-300'
                    }`}
                  >
                    {req.response_state} · simulated
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-400 font-mono">
                {req.request_id} · {formatShortDate(req.requested_at)}
              </p>
              <pre className="rounded-lg border border-slate-800 bg-[#0B111E] p-3 text-[11px] font-mono text-slate-300 overflow-x-auto">
                {JSON.stringify(req.payload, null, 2)}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
