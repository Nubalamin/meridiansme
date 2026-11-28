import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { AppStatus } from '../../data/types';
import { useCreditStore } from '../../store/useCreditStore';
import { formatGhs, StatusBadge } from '../ui/Badges';
import { STATUS_LABELS } from '../../services/creditService';

const FILTER_STAGES: Array<{ id: 'all' | AppStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'incomplete', label: 'Incomplete' },
  { id: 'under_review', label: 'Under review' },
  { id: 'financial_assessment', label: 'Financial assessment' },
  { id: 'risk_review', label: 'Risk review' },
  { id: 'pending_decision', label: 'Pending decision' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
];

export const WorkQueueScreen: React.FC = () => {
  const { db, session, navigateTo } = useCreditStore();
  const [stageFilter, setStageFilter] = useState<'all' | AppStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const openStatuses: AppStatus[] = [
    'draft',
    'submitted',
    'incomplete',
    'under_review',
    'financial_assessment',
    'risk_review',
    'pending_decision',
  ];

  const kpis = useMemo(() => {
    const openCount = db.applications.filter((a) => openStatuses.includes(a.current_status)).length;
    const incompleteCount = db.applications.filter((a) => a.current_status === 'incomplete').length;
    const pendingCount = db.applications.filter((a) => a.current_status === 'pending_decision').length;
    const remindersDue = db.applications.filter((a) => {
      if (a.current_status !== 'incomplete') return false;
      return db.checklist_results.some(
        (c) => c.application_ref === a.application_ref && c.state !== 'complete'
      );
    }).length;
    return { openCount, incompleteCount, pendingCount, remindersDue };
  }, [db.applications, db.checklist_results]);

  const rows = useMemo(() => {
    return db.applications
      .map((app) => {
        const bus = db.businesses.find((b) => b.business_id === app.business_id);
        return { app, bus };
      })
      .filter(({ app, bus }) => {
        if (stageFilter !== 'all' && app.current_status !== stageFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchRef = app.application_ref.toLowerCase().includes(q);
          const matchBus = bus?.legal_name.toLowerCase().includes(q);
          const matchReg = bus?.registration_no.toLowerCase().includes(q);
          return matchRef || matchBus || matchReg;
        }
        return true;
      });
  }, [db.applications, db.businesses, stageFilter, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">Work queue</h1>
          <p className="text-xs text-slate-400 mt-1">
            Module 7 Workflow · Active SME loan applications and current assessment stage
          </p>
        </div>
        {session?.role === 'credit_officer' && (
          <button
            type="button"
            onClick={() => navigateTo('new_application')}
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            Enter new application
          </button>
        )}
      </div>

      {/* Scene 2: 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <p className="font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {kpis.openCount}
          </p>
          <p className="text-xs text-slate-400 mt-1">Open applications</p>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <p className="font-mono text-2xl font-semibold text-amber-300 tabular-nums">
            {kpis.incompleteCount}
          </p>
          <p className="text-xs text-slate-400 mt-1">Incomplete · awaiting info</p>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <p className="font-mono text-2xl font-semibold text-sky-300 tabular-nums">
            {kpis.pendingCount}
          </p>
          <p className="text-xs text-slate-400 mt-1">Pending decision</p>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4">
          <p className="font-mono text-2xl font-semibold text-slate-100 tabular-nums">
            {kpis.remindersDue}
          </p>
          <p className="text-xs text-slate-400 mt-1">Reminders due</p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#111827] border border-slate-800">
          {FILTER_STAGES.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStageFilter(f.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                stageFilter === f.id
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by reference or business..."
            className="w-full rounded-lg border border-slate-800 bg-[#111827] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
          />
        </div>
      </div>

      {/* Applications Table */}
      <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0E1525]">
                <th className="py-3 px-4 font-medium">Reference</th>
                <th className="py-3 px-4 font-medium">Business</th>
                <th className="py-3 px-4 font-medium">Channel</th>
                <th className="py-3 px-4 font-medium text-right">Amount (GHS)</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Days open</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                    No applications match your filter ({stageFilter === 'all' ? 'All' : STATUS_LABELS[stageFilter]}).
                  </td>
                </tr>
              ) : (
                rows.map(({ app, bus }) => (
                  <tr
                    key={app.application_ref}
                    onClick={() => navigateTo('application_detail', app.application_ref, 'checklist')}
                    className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-medium text-sky-400 whitespace-nowrap">
                      {app.application_ref}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-sm font-medium text-slate-100">
                        {bus?.legal_name ?? 'Unknown'}
                      </p>
                      <p className="text-xs text-slate-400 font-mono">
                        {bus?.registration_no}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
                      {app.source === 'customer_portal' ? 'Customer portal' : 'Branch / officer'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-sm text-slate-100 tabular-nums whitespace-nowrap">
                      {formatGhs(app.requested_amount)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusBadge status={app.current_status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-300 tabular-nums">
                      {app.days_open ?? 0}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigateTo('application_detail', app.application_ref, 'checklist');
                        }}
                        className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                      >
                        Open
                      </button>
                    </td>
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
