import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  FileUp,
  Send,
} from 'lucide-react';
import {
  ApplicationTabId,
  DocSource,
  QualityLabel,
} from '../../data/types';
import { useCreditStore } from '../../store/useCreditStore';
import {
  addTransaction,
  getAuditView,
  importCsvTransactions,
  recordDecision,
  recordDocumentDetails,
  runCompletenessCheck,
  sendReminder,
  STATUS_LABELS,
  transitionStatus,
  updateBusiness,
} from '../../services/creditService';
import { canDecideRole, canDecisionAmount, hasTablePermission } from '../../services/permissions';
import { maskGhanaCard, maskTin } from '../../services/validation';
import {
  ChecklistStateBadge,
  formatGhs,
  formatShortDate,
  StatusBadge,
} from '../ui/Badges';
import { FinancialsTab, RiskEvidenceTab } from './ApplicationFinancialsAndRisk';

const TABS: Array<{ id: ApplicationTabId; label: string }> = [
  { id: 'checklist', label: 'Checklist' },
  { id: 'documents', label: 'Documents' },
  { id: 'financials', label: 'Financials' },
  { id: 'risk_evidence', label: 'Risk evidence' },
  { id: 'decision', label: 'Decision' },
  { id: 'history', label: 'History' },
];

export const ApplicationDetailScreen: React.FC = () => {
  const {
    db,
    setDb,
    session,
    selectedAppRef,
    setSelectedAppRef,
    activeAppTab,
    setActiveAppTab,
    navigateTo,
    notify,
  } = useCreditStore();

  // Document upload form
  const [docType, setDocType] = useState('Bank statement (6 months)');
  const [docSource, setDocSource] = useState<DocSource | ''>('bank');
  const [docFileName, setDocFileName] = useState('bank_statement_6m.pdf');
  const [docError, setDocError] = useState<string | null>(null);

  // Manual transaction entry
  const [txnDate, setTxnDate] = useState('2026-10-15');
  const [txnAmount, setTxnAmount] = useState('');
  const [txnDirection, setTxnDirection] = useState<'inflow' | 'outflow'>('inflow');
  const [txnCategory, setTxnCategory] = useState('Shop sales');
  const [txnSource, setTxnSource] = useState<DocSource>('bank');
  const [txnQuality, setTxnQuality] = useState<QualityLabel>('verified');

  // CSV import
  const [csvText, setCsvText] = useState(
    '2026-10-03,14200,inflow,Wholesale orders,verified\n2026-10-12,9100,outflow,Supplier invoice,verified'
  );

  // Correction form (Scene 9)
  const [showCorrection, setShowCorrection] = useState(false);
  const [corrRegNo, setCorrRegNo] = useState('');
  const [corrName, setCorrName] = useState('');
  const [corrTin, setCorrTin] = useState('');
  const [corrAmount, setCorrAmount] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [corrResultMsg, setCorrResultMsg] = useState<string | null>(null);

  // Decision form (Scene 8)
  const [decisionChoice, setDecisionChoice] = useState<'approved' | 'rejected'>('rejected');
  const [creditLimit, setCreditLimit] = useState('0');
  const [decisionReasons, setDecisionReasons] = useState('');
  const [flagMap, setFlagMap] = useState<
    Record<string, { action: 'followed' | 'overridden'; reason: string }>
  >({});

  // Masking toggle
  const [revealIds, setRevealIds] = useState(false);

  const app = db.applications.find((a) => a.application_ref === selectedAppRef) ?? db.applications[0];
  const bus = app ? db.businesses.find((b) => b.business_id === app.business_id) : undefined;

  useEffect(() => {
    if (bus && app) {
      setCorrRegNo(bus.registration_no);
      setCorrName(bus.legal_name);
      setCorrTin(bus.tin ?? '');
      setCorrAmount(String(app.requested_amount));
      setCorrReason('');
      setCorrResultMsg(null);
    }
  }, [app?.application_ref, bus?.business_id]);

  if (!session || !app || !bus) return null;

  const canWriteDocs = hasTablePermission(session.role, 'document', 'C');
  const canEditBusiness = hasTablePermission(session.role, 'business', 'U');
  const existingDecision = db.decisions.find((d) => d.application_ref === app.application_ref);

  const checklistRows = db.checklist_results.filter(
    (c) => c.application_ref === app.application_ref
  );
  const docs = db.documents.filter((d) => d.application_ref === app.application_ref);
  const statusTimeline = db.status_history.filter(
    (s) => s.application_ref === app.application_ref
  );
  const reminders = db.notifications.filter(
    (n) => n.application_ref === app.application_ref
  );
  const indicators = db.risk_indicators.filter(
    (i) => i.application_ref === app.application_ref
  );

  // Handlers
  const handleRunCheck = () => {
    const res = runCompletenessCheck(db, session, app.application_ref);
    setDb(res.db);
    notify(res.ok ? 'success' : 'error', res.message ?? res.error ?? 'Check complete.');
  };

  const handleSendReminder = () => {
    const res = sendReminder(db, session, app.application_ref);
    setDb(res.db);
    notify(res.ok ? 'success' : 'error', res.message ?? res.error ?? 'Failed.');
  };

  const handleRecordDoc = (e: React.FormEvent) => {
    e.preventDefault();
    setDocError(null);
    if (!docSource) {
      setDocError('Choose where this document came from');
      return;
    }
    const res = recordDocumentDetails(db, session, app.application_ref, {
      doc_type: docType,
      source: docSource,
      file_name: docFileName,
      file_size_bytes: 1_200_000,
    });
    setDb(res.db);
    if (!res.ok) {
      setDocError(res.error ?? 'Failed to record document.');
      return;
    }
    notify('success', res.message ?? 'Document added and checklist updated.');
  };

  const handleBrowserFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !docSource) return;
    const res = recordDocumentDetails(db, session, app.application_ref, {
      doc_type: docType || file.name,
      source: docSource,
      file_name: file.name,
      file_size_bytes: file.size,
    });
    setDb(res.db);
    if (!res.ok) {
      setDocError(res.error ?? 'Invalid file.');
    } else {
      notify('success', `${file.name} recorded and checklist re-run.`);
      if (file.name.toLowerCase().endsWith('.csv')) {
        file.text().then((txt) => {
          const csvRes = importCsvTransactions(
            res.db,
            session,
            app.application_ref,
            txt,
            docSource,
            'verified'
          );
          setDb(csvRes.db);
          if (csvRes.ok) notify('success', csvRes.message ?? 'CSV transactions loaded.');
        });
      }
    }
  };

  const handleAddTxn = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addTransaction(db, session, app.application_ref, {
      txn_date: txnDate,
      amount: Number(txnAmount),
      direction: txnDirection,
      category: txnCategory,
      source: txnSource,
      quality_label: txnQuality,
    });
    setDb(res.db);
    if (!res.ok) {
      notify('error', res.error ?? 'Invalid transaction.');
    } else {
      setTxnAmount('');
      notify('success', res.message ?? 'Transaction saved.');
    }
  };

  const handleCsvImport = () => {
    const res = importCsvTransactions(
      db,
      session,
      app.application_ref,
      csvText,
      'mobile_money',
      'verified'
    );
    setDb(res.db);
    notify(res.ok ? 'success' : 'error', res.message ?? res.error ?? 'CSV failed.');
  };

  const handleSaveCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    setCorrResultMsg(null);
    const res = updateBusiness(
      db,
      session,
      app.application_ref,
      {
        registration_no: corrRegNo,
        legal_name: corrName,
        tin: corrTin || null,
        requested_amount: Number(corrAmount),
      },
      corrReason
    );
    setDb(res.db);
    if (!res.ok) {
      notify('error', res.error ?? 'Correction failed.');
      return;
    }
    setCorrResultMsg(res.message ?? 'Saved.');
    setCorrReason('');
    notify('success', 'Correction recorded with old & new values.');
  };

  const handleSaveDecision = (e: React.FormEvent) => {
    e.preventDefault();
    const flagActions = indicators.map((ind) => {
      const state = flagMap[ind.indicator_id] ?? { action: 'followed', reason: '' };
      return {
        indicator_id: ind.indicator_id,
        action: state.action,
        reason: state.reason,
      };
    });
    const res = recordDecision(db, session, {
      application_ref: app.application_ref,
      decision: decisionChoice,
      credit_limit: decisionChoice === 'rejected' ? 0 : Number(creditLimit),
      reasons: decisionReasons,
      flagActions,
    });
    setDb(res.db);
    notify(res.ok ? 'success' : 'error', res.message ?? res.error ?? 'Could not record decision.');
  };

  const handleStageAdvance = (toStatus: any) => {
    const res = transitionStatus(db, session, app.application_ref, toStatus, `Moved by ${session.fullName}`);
    setDb(res.db);
    notify(res.ok ? 'success' : 'error', res.message ?? res.error ?? 'Transition blocked.');
  };

  return (
    <div className="space-y-6">
      {/* Top Back + Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigateTo('work_queue')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to work queue
        </button>

        <div className="flex items-center gap-2">
          <label htmlFor="app-switcher" className="text-xs text-slate-400">
            Switch application:
          </label>
          <select
            id="app-switcher"
            value={app.application_ref}
            onChange={(e) => setSelectedAppRef(e.target.value)}
            className="rounded-lg border border-slate-800 bg-[#111827] px-2.5 py-1.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-sky-500"
          >
            {db.applications.map((a) => {
              const b = db.businesses.find((x) => x.business_id === a.business_id);
              return (
                <option key={a.application_ref} value={a.application_ref}>
                  {a.application_ref} · {b?.legal_name}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* Application Header (Appendix B.2 Standard) */}
      <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-sm font-semibold text-sky-400">
                {app.application_ref}
              </span>
              <h1 className="font-display text-xl font-semibold text-slate-100">
                {bus.legal_name}
              </h1>
              <StatusBadge status={app.current_status} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
              <span>
                Requested: <strong className="font-mono text-slate-200">{formatGhs(app.requested_amount)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Reg no: <strong className="font-mono text-slate-200">{bus.registration_no}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                Ghana Card:{' '}
                <strong className="font-mono text-slate-200">
                  {revealIds ? bus.owner_ghana_card : maskGhanaCard(bus.owner_ghana_card)}
                </strong>
                <button
                  type="button"
                  onClick={() => setRevealIds((v) => !v)}
                  className="text-sky-400 hover:text-sky-300 cursor-pointer"
                  aria-label="Toggle masked identifiers"
                >
                  {revealIds ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                TIN: <strong className="font-mono text-slate-200">{revealIds ? bus.tin ?? 'None' : maskTin(bus.tin)}</strong>
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              Purpose: <span className="text-slate-300">{app.purpose}</span>
            </p>
          </div>

          {/* Workflow quick progression */}
          {session.role !== 'risk_compliance' && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {app.current_status === 'under_review' && (
                <button
                  type="button"
                  onClick={() => handleStageAdvance('financial_assessment')}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 cursor-pointer whitespace-nowrap"
                >
                  Move to Financial assessment
                </button>
              )}
              {app.current_status === 'financial_assessment' && (
                <button
                  type="button"
                  onClick={() => handleStageAdvance('risk_review')}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 cursor-pointer whitespace-nowrap"
                >
                  Move to Risk review
                </button>
              )}
              {app.current_status === 'risk_review' && (
                <button
                  type="button"
                  onClick={() => handleStageAdvance('pending_decision')}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
                >
                  Send to Pending decision
                </button>
              )}
            </div>
          )}
        </div>

        {/* 6 Tabs (Appendix B.1) */}
        <div className="mt-5 pt-4 border-t border-slate-800 flex flex-wrap gap-1">
          {TABS.map((t) => {
            const active = activeAppTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveAppTab(t.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: CHECKLIST (Module 3 - Scene 4) */}
      {activeAppTab === 'checklist' && (
        <div className="space-y-5">
          {app.current_status === 'incomplete' && (
            <div className="rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-3 text-xs text-amber-200">
              This application has been flagged as incomplete. It has NOT been rejected.
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    Required items (approved checklist v3)
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Checked automatically against documents and registration fields
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunCheck}
                  className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
                >
                  Re-run completeness check
                </button>
              </div>

              <div className="divide-y divide-slate-800/80">
                {db.checklist_items.map((item) => {
                  const res = checklistRows.find((r) => r.item_id === item.item_id);
                  const state = res?.state ?? 'missing';
                  return (
                    <div
                      key={item.item_id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-200">{item.description}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{res?.note}</p>
                      </div>
                      <ChecklistStateBadge state={state} />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Follow-up panel (Scene 4) */}
            <div className="lg:col-span-4 rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-100">Follow-up</h2>
              <button
                type="button"
                onClick={handleSendReminder}
                className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                Send reminder to applicant
              </button>

              <div className="pt-3 border-t border-slate-800 space-y-3">
                <p className="text-xs font-medium text-slate-300">Reminder log (simulated)</p>
                {reminders.length === 0 ? (
                  <p className="text-xs text-slate-500">No reminders sent yet.</p>
                ) : (
                  reminders.map((r) => (
                    <div
                      key={r.notification_id}
                      className="rounded-lg border border-slate-800 bg-[#0B111E] p-3 text-xs space-y-1"
                    >
                      <p className="text-slate-300">
                        Sent {formatShortDate(r.sent_at)} by {r.sent_by}
                      </p>
                      <p className="text-slate-400">{r.items_summary}</p>
                      <p className="text-slate-500">Delivery: sent (simulated)</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DOCUMENTS, TRANSACTIONS, CORRECTIONS & TIMELINE (Module 2, 1, 7) */}
      {activeAppTab === 'documents' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Uploaded Documents & Upload Form */}
            <div className="lg:col-span-8 rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-slate-100">
                  Uploaded documents ({docs.length})
                </h2>
                {canEditBusiness && (
                  <button
                    type="button"
                    onClick={() => setShowCorrection((v) => !v)}
                    className="text-xs font-medium text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    {showCorrection ? 'Hide correction form' : 'Correct applicant information'}
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3 font-medium">Document</th>
                      <th className="py-2 px-3 font-medium">Source</th>
                      <th className="py-2 px-3 font-medium">File</th>
                      <th className="py-2 pl-3 font-medium">Uploaded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {docs.map((d) => (
                      <tr key={d.document_id}>
                        <td className="py-2.5 pr-3 font-medium text-slate-200">
                          {d.doc_type}
                          {d.unclear_note && (
                            <p className="text-[11px] text-amber-300 mt-0.5">{d.unclear_note}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">{d.source.replace('_', ' ')}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-400">{d.file_path}</td>
                        <td className="py-2.5 pl-3 text-slate-400 whitespace-nowrap">
                          {formatShortDate(d.uploaded_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {canWriteDocs && (
                <form
                  onSubmit={handleRecordDoc}
                  className="pt-4 border-t border-slate-800 space-y-3"
                >
                  <p className="text-xs font-medium text-slate-200">
                    Add document details or select a local file (PDF, JPG, PNG, CSV up to 5 MB)
                  </p>
                  {docError && <p className="text-xs text-rose-400">{docError}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={docType}
                      onChange={(e) => setDocType(e.target.value)}
                      placeholder="Document title"
                      className="rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs text-slate-100"
                    />
                    <select
                      value={docSource}
                      onChange={(e) => setDocSource(e.target.value as DocSource)}
                      className="rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs text-slate-100"
                    >
                      <option value="">Choose source...</option>
                      <option value="bank">Bank</option>
                      <option value="mobile_money">Mobile money</option>
                      <option value="cash_book">Cash book</option>
                      <option value="registration">Registration</option>
                      <option value="other">Other</option>
                    </select>
                    <input
                      type="text"
                      value={docFileName}
                      onChange={(e) => setDocFileName(e.target.value)}
                      placeholder="file_name.pdf"
                      className="rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs font-mono text-slate-100"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer"
                    >
                      Record document & re-run check
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-[#0B111E] hover:bg-slate-800 text-xs text-slate-300 cursor-pointer">
                      <FileUp className="h-3.5 w-3.5" />
                      Browse file (PDF/JPG/CSV)
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.csv"
                        onChange={handleBrowserFileChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                </form>
              )}
            </div>

            {/* Status Timeline (Scene 5) */}
            <div className="lg:col-span-4 rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Status timeline
              </h2>
              <div className="space-y-3">
                {statusTimeline.map((st) => (
                  <div
                    key={st.history_id}
                    className="border-b border-slate-800/70 pb-3 last:border-none last:pb-0 text-xs"
                  >
                    <p className="font-medium text-slate-200">{STATUS_LABELS[st.to_status]}</p>
                    <p className="text-slate-400 mt-0.5">
                      {st.changed_by_label} · {formatShortDate(st.changed_at)}
                    </p>
                    <p className="text-slate-500 mt-0.5">{st.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Scene 9: Correct Applicant Information */}
          {showCorrection && canEditBusiness && (
            <form
              onSubmit={handleSaveCorrection}
              className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-4"
            >
              <div>
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Correct applicant information
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  A written reason is required. The old value stays in the audit record and summaries update immediately.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Registration number</label>
                  <input
                    type="text"
                    value={corrRegNo}
                    onChange={(e) => setCorrRegNo(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Business name</label>
                  <input
                    type="text"
                    value={corrName}
                    onChange={(e) => setCorrName(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Tax ID (TIN)</label>
                  <input
                    type="text"
                    value={corrTin}
                    onChange={(e) => setCorrTin(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Requested amount (GHS)</label>
                  <input
                    type="number"
                    value={corrAmount}
                    onChange={(e) => setCorrAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs font-mono text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  Reason for correction (required) *
                </label>
                <input
                  type="text"
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="e.g. Digits swapped on registration certificate scan"
                  className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs text-slate-100"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer"
                >
                  Save correction
                </button>
                <button
                  type="button"
                  onClick={() => setShowCorrection(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                {corrResultMsg && (
                  <span className="text-xs text-emerald-300">{corrResultMsg}</span>
                )}
              </div>
            </form>
          )}

          {/* Manual Transaction Entry & CSV Import (Module 2) */}
          {canWriteDocs && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleAddTxn}
                className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-3"
              >
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Enter money record by hand
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <input
                    type="date"
                    value={txnDate}
                    onChange={(e) => setTxnDate(e.target.value)}
                    className="rounded-lg border border-slate-800 bg-[#0B111E] px-2.5 py-2 text-slate-100"
                  />
                  <input
                    type="number"
                    value={txnAmount}
                    onChange={(e) => setTxnAmount(e.target.value)}
                    placeholder="Amount (GHS)"
                    className="rounded-lg border border-slate-800 bg-[#0B111E] px-2.5 py-2 font-mono text-slate-100"
                  />
                  <select
                    value={txnDirection}
                    onChange={(e) => setTxnDirection(e.target.value as 'inflow' | 'outflow')}
                    className="rounded-lg border border-slate-800 bg-[#0B111E] px-2.5 py-2 text-slate-100"
                  >
                    <option value="inflow">Inflow</option>
                    <option value="outflow">Outflow</option>
                  </select>
                  <input
                    type="text"
                    value={txnCategory}
                    onChange={(e) => setTxnCategory(e.target.value)}
                    placeholder="Category"
                    className="rounded-lg border border-slate-800 bg-[#0B111E] px-2.5 py-2 text-slate-100"
                  />
                  <select
                    value={txnSource}
                    onChange={(e) => setTxnSource(e.target.value as DocSource)}
                    className="rounded-lg border border-slate-800 bg-[#0B111E] px-2.5 py-2 text-slate-100"
                  >
                    <option value="bank">Bank</option>
                    <option value="mobile_money">Mobile money</option>
                    <option value="cash_book">Cash book</option>
                  </select>
                  <select
                    value={txnQuality}
                    onChange={(e) => setTxnQuality(e.target.value as QualityLabel)}
                    className="rounded-lg border border-slate-800 bg-[#0B111E] px-2.5 py-2 text-slate-100"
                  >
                    <option value="verified">Verified</option>
                    <option value="estimated">Estimated</option>
                    <option value="unverified">Unverified</option>
                    <option value="incomplete">Incomplete</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-sky-600 text-xs font-medium text-white cursor-pointer"
                >
                  Add transaction row
                </button>
              </form>

              <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-3">
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Import CSV transaction batch
                </h3>
                <textarea
                  rows={3}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-[#0B111E] p-2.5 font-mono text-[11px] text-slate-200"
                />
                <button
                  type="button"
                  onClick={handleCsvImport}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-sky-600 text-xs font-medium text-white cursor-pointer"
                >
                  Import CSV rows
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: FINANCIALS (Module 4) */}
      {activeAppTab === 'financials' && <FinancialsTab app={app} />}

      {/* TAB 4: RISK EVIDENCE (Module 5) */}
      {activeAppTab === 'risk_evidence' && <RiskEvidenceTab app={app} />}

      {/* TAB 5: DECISION (Module 6 - Scene 8) */}
      {activeAppTab === 'decision' && (
        <div className="space-y-5">
          {!canDecideRole(session.role) ? (
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-6">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Decision authority required
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Only a Credit Officer (up to GHS 150,000) or the SME Credit Manager (up to GHS 500,000) sees the decision form. Your role ({session.roleLabel}) has read-only access.
              </p>
            </div>
          ) : existingDecision ? (
            <div className="rounded-xl border border-emerald-800/60 bg-[#111827] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-slate-100">
                  Recorded decision (immutable)
                </h2>
                <StatusBadge status={existingDecision.decision} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-slate-400">Decided by</span>
                  <p className="text-sm font-medium text-slate-100 mt-0.5">
                    {existingDecision.decided_by_name}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Credit limit</span>
                  <p className="text-sm font-mono font-medium text-slate-100 mt-0.5">
                    {formatGhs(existingDecision.credit_limit)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400">Recorded at</span>
                  <p className="text-sm font-mono text-slate-200 mt-0.5">
                    {formatShortDate(existingDecision.decided_at)}
                  </p>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-800 text-xs">
                <span className="text-slate-400">Written reasons:</span>
                <p className="text-slate-200 mt-1">{existingDecision.reasons}</p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveDecision} className="space-y-5">
              {/* Mandatory Scene 8 Notice */}
              <div className="rounded-lg border border-sky-800/70 bg-sky-950/40 px-4 py-3 text-xs text-sky-200">
                The decision is yours. The system has not recommended an outcome.
              </div>

              {!canDecisionAmount(session.role, app.requested_amount) && (
                <div className="rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-3 text-xs text-amber-200">
                  Requested amount ({formatGhs(app.requested_amount)}) exceeds Credit Officer limit (GHS 150,000). Switch to SME Credit Manager (Nana Owusu) to decide this application.
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Review each risk flag */}
                <div className="lg:col-span-7 rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-4">
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    Review each risk flag
                  </h2>
                  {indicators.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No risk indicators raised on this application.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {indicators.map((ind) => {
                        const state = flagMap[ind.indicator_id] ?? {
                          action: 'followed',
                          reason: '',
                        };
                        return (
                          <div
                            key={ind.indicator_id}
                            className="rounded-lg border border-slate-800 bg-[#0B111E] p-3.5 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="text-sm font-medium text-slate-200">{ind.title}</p>
                                <p className="text-xs text-slate-400">{ind.measured_display}</p>
                              </div>
                              <div className="flex items-center gap-1 p-1 rounded-md bg-[#111827] border border-slate-800">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFlagMap((p) => ({
                                      ...p,
                                      [ind.indicator_id]: { ...state, action: 'followed' },
                                    }))
                                  }
                                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                                    state.action === 'followed'
                                      ? 'bg-emerald-900/70 text-emerald-200'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  Followed
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFlagMap((p) => ({
                                      ...p,
                                      [ind.indicator_id]: { ...state, action: 'overridden' },
                                    }))
                                  }
                                  className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                                    state.action === 'overridden'
                                      ? 'bg-sky-900/70 text-sky-200'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  Overridden
                                </button>
                              </div>
                            </div>
                            {state.action === 'overridden' && (
                              <div>
                                <label className="block text-[11px] text-amber-300 mb-1">
                                  Override reason (required) *
                                </label>
                                <input
                                  type="text"
                                  value={state.reason}
                                  onChange={(e) =>
                                    setFlagMap((p) => ({
                                      ...p,
                                      [ind.indicator_id]: { ...state, reason: e.target.value },
                                    }))
                                  }
                                  placeholder="e.g. Debt facility confirmed settled by bank letter, seen in file"
                                  className="w-full rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs text-slate-100"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Record decision */}
                <div className="lg:col-span-5 rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-4">
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    Record decision
                  </h2>

                  <div className="flex items-center gap-4 text-sm">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="decisionChoice"
                        checked={decisionChoice === 'approved'}
                        onChange={() => {
                          setDecisionChoice('approved');
                          setCreditLimit(String(app.requested_amount));
                        }}
                      />
                      <span className="text-emerald-300 font-medium">Approve</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="decisionChoice"
                        checked={decisionChoice === 'rejected'}
                        onChange={() => {
                          setDecisionChoice('rejected');
                          setCreditLimit('0');
                        }}
                      />
                      <span className="text-rose-300 font-medium">Reject</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Credit limit (GHS)
                    </label>
                    <input
                      type="number"
                      value={creditLimit}
                      disabled={decisionChoice === 'rejected'}
                      onChange={(e) => setCreditLimit(e.target.value)}
                      className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm font-mono text-slate-100 disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Reasons (required) *
                    </label>
                    <textarea
                      rows={3}
                      value={decisionReasons}
                      onChange={(e) => setDecisionReasons(e.target.value)}
                      placeholder="Explain the assessment basis and evidence reviewed..."
                      className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs text-slate-100"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer"
                  >
                    Save decision
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 6: HISTORY (Module 8) */}
      {activeAppTab === 'history' && (
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] overflow-hidden">
          <div className="p-4 border-b border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Audit & history for {app.application_ref}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Append-only record of all actions, corrections, overrides, and status changes.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 bg-[#0E1525]">
                  <th className="py-2.5 px-4 font-medium">When</th>
                  <th className="py-2.5 px-4 font-medium">Who</th>
                  <th className="py-2.5 px-4 font-medium">Action</th>
                  <th className="py-2.5 px-4 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {getAuditView(db, session)
                  .filter((e) => e.entity_id === app.application_ref)
                  .map((evt) => (
                    <tr key={evt.event_id}>
                      <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                        {formatShortDate(evt.event_time)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-200 whitespace-nowrap">
                        {evt.user_label}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-sky-300 whitespace-nowrap">
                        {evt.action}
                      </td>
                      <td className="py-2.5 px-4 text-slate-300">{evt.detail}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
