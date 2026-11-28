import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { AppStatus, ChecklistState, QualityLabel } from '../../data/types';
import { STATUS_LABELS } from '../../services/creditService';

export const StatusBadge: React.FC<{ status: AppStatus }> = ({ status }) => {
  const styles: Record<AppStatus, string> = {
    draft: 'bg-slate-800/80 text-slate-300 border-slate-700',
    submitted: 'bg-sky-950/70 text-sky-300 border-sky-800/70',
    incomplete: 'bg-amber-950/70 text-amber-300 border-amber-800/70',
    under_review: 'bg-sky-950/70 text-sky-300 border-sky-800/70',
    financial_assessment: 'bg-indigo-950/70 text-indigo-300 border-indigo-800/70',
    risk_review: 'bg-rose-950/70 text-rose-300 border-rose-800/70',
    pending_decision: 'bg-amber-950/70 text-amber-200 border-amber-700/80',
    approved: 'bg-emerald-950/70 text-emerald-300 border-emerald-800/70',
    rejected: 'bg-rose-950/80 text-rose-300 border-rose-800/80',
    withdrawn_or_closed: 'bg-slate-900 text-slate-400 border-slate-700',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
};

export const QualityBadge: React.FC<{ label: QualityLabel }> = ({ label }) => {
  const map: Record<
    QualityLabel,
    { text: string; cls: string; Icon: React.FC<{ className?: string }> }
  > = {
    verified: {
      text: 'Verified',
      cls: 'bg-emerald-950/70 text-emerald-300 border-emerald-800/70',
      Icon: CheckCircle2,
    },
    estimated: {
      text: 'Estimated',
      cls: 'bg-amber-950/70 text-amber-300 border-amber-800/70',
      Icon: Clock,
    },
    unverified: {
      text: 'Unverified',
      cls: 'bg-rose-950/70 text-rose-300 border-rose-800/70',
      Icon: ShieldAlert,
    },
    incomplete: {
      text: 'Incomplete',
      cls: 'bg-slate-800/90 text-slate-300 border-slate-700',
      Icon: HelpCircle,
    },
  };
  const cfg = map[label];
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${cfg.cls}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {cfg.text}
    </span>
  );
};

export const ChecklistStateBadge: React.FC<{
  state: ChecklistState;
  customerWord?: boolean;
}> = ({ state, customerWord = false }) => {
  if (state === 'complete') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-800/70 bg-emerald-950/70 px-2 py-0.5 text-xs font-medium text-emerald-300 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        {customerWord ? 'Added' : 'Complete'}
      </span>
    );
  }
  if (state === 'missing') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-800/70 bg-rose-950/70 px-2 py-0.5 text-xs font-medium text-rose-300 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        Missing
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-800/70 bg-amber-950/70 px-2 py-0.5 text-xs font-medium text-amber-300 whitespace-nowrap">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      Unclear
    </span>
  );
};

export function formatGhs(amount: number): string {
  return `GHS ${amount.toLocaleString('en-GH')}`;
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
