import React, { useState } from 'react';
import { Check, FileUp, Lock, Send } from 'lucide-react';
import { AppStatus, DocSource } from '../../data/types';
import { useCreditStore } from '../../store/useCreditStore';
import {
  createApplication,
  logRefusedAccess,
  recordDocumentDetails,
  replyToBank,
} from '../../services/creditService';
import {
  maskGhanaCard,
  validateGhanaCard,
  validateLoanAmount,
  validateRegistrationNo,
  validateTin,
} from '../../services/validation';
import { ChecklistStateBadge, formatGhs, formatShortDate } from '../ui/Badges';

type PortalTab = 'my_applications' | 'new_application' | 'messages' | 'my_details';

const PROGRESS_STAGES: Array<{ key: string; label: string }> = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'incomplete', label: 'Incomplete, awaiting information' },
  { key: 'under_review', label: 'Under review' },
  { key: 'assessment', label: 'Assessment' },
  { key: 'decision', label: 'Decision' },
];

function mapStageIndex(status: AppStatus): number {
  if (status === 'draft' || status === 'submitted') return 0;
  if (status === 'incomplete') return 1;
  if (status === 'under_review') return 2;
  if (status === 'financial_assessment' || status === 'risk_review' || status === 'pending_decision') return 3;
  return 4;
}

export const CustomerPortalScreen: React.FC = () => {
  const { db, setDb, session, notify } = useCreditStore();
  const [tab, setTab] = useState<PortalTab>('my_applications');
  const [selectedRef, setSelectedRef] = useState<string | null>(null);

  // 3-step New Application Wizard (Scenes C2-C4)
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [bizName, setBizName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [ghanaCard, setGhanaCard] = useState('');
  const [tin, setTin] = useState('');
  const [amount, setAmount] = useState('100000');
  const [purpose, setPurpose] = useState('');
  const [statedSales, setStatedSales] = useState('540000');
  const [queuedDocs, setQueuedDocs] = useState<
    Array<{ doc_type: string; source: DocSource; file_name: string; file_size_bytes: number }>
  >([]);
  const [step2Source, setStep2Source] = useState<DocSource>('registration');
  const [step2File, setStep2File] = useState('business_reg_cert.pdf');
  const [wizardError, setWizardError] = useState<string | null>(null);

  // Add missing item inline on My Applications
  const [addItemSource, setAddItemSource] = useState<DocSource>('bank');
  const [addItemFile, setAddItemFile] = useState('serwaa_bank_6m.pdf');

  // Message reply
  const [replyText, setReplyText] = useState('');

  if (!session) return null;

  const customerAccount = db.customer_accounts.find((c) => c.customer_id === session.userId);
  const ownBusinesses = db.businesses.filter((b) => b.owner_customer_id === session.userId);
  const ownApps = db.applications.filter((a) =>
    ownBusinesses.some((b) => b.business_id === a.business_id)
  );
  const activeApp = ownApps.find((a) => a.application_ref === selectedRef) ?? ownApps[0] ?? null;

  // Step 1 live validation
  const regCheck = regNo ? validateRegistrationNo(regNo) : { valid: true };
  const cardCheck = ghanaCard ? validateGhanaCard(ghanaCard) : { valid: true };
  const tinCheck = tin ? validateTin(tin) : { valid: true };
  const amtCheck = amount ? validateLoanAmount(Number(amount)) : { valid: true };
  const duplicateOpen = regNo
    ? db.applications.some((a) => {
        const b = db.businesses.find((x) => x.business_id === a.business_id);
        return (
          b?.registration_no.toUpperCase() === regNo.trim().toUpperCase() &&
          a.current_status !== 'approved' &&
          a.current_status !== 'rejected' &&
          a.current_status !== 'withdrawn_or_closed'
        );
      })
    : false;

  const step1HasErrors =
    !bizName.trim() ||
    !regNo.trim() ||
    !ghanaCard.trim() ||
    !amount.trim() ||
    !purpose.trim() ||
    !regCheck.valid ||
    !cardCheck.valid ||
    !tinCheck.valid ||
    !amtCheck.valid ||
    duplicateOpen;

  // Stated yearly sales comparison (>10% flagged, never refused - Scene C3)
  const statementEstimate = 538200;
  const statedNum = Number(statedSales) || 0;
  const salesVariancePct =
    statedNum > 0 ? Math.abs(statedNum - statementEstimate) / statementEstimate : 0;
  const salesFlagged = salesVariancePct > 0.1;

  const handleWizardSubmit = (asDraft: boolean) => {
    setWizardError(null);
    const res = createApplication(db, session, {
      legal_name: bizName,
      registration_no: regNo,
      owner_name: session.fullName,
      owner_ghana_card: ghanaCard,
      tin: tin || undefined,
      requested_amount: Number(amount),
      purpose,
      stated_yearly_sales: statedNum || undefined,
      asDraft,
    });
    let nextDb = res.db;
    if (!res.ok || !res.data) {
      setDb(nextDb);
      setWizardError(res.error ?? 'Could not save application.');
      return;
    }

    const appRef = res.data.application_ref;
    for (const d of queuedDocs) {
      const docRes = recordDocumentDetails(nextDb, session, appRef, d);
      nextDb = docRes.db;
    }
    setDb(nextDb);
    setSelectedRef(appRef);
    setTab('my_applications');
    setStep(1);
    setQueuedDocs([]);
    notify(
      'success',
      asDraft
        ? `Draft ${appRef} saved (only visible to you).`
        : `Thank you. Your reference number is ${appRef}.`
    );
  };

  const handleAddMissingItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp) return;
    const res = recordDocumentDetails(db, session, activeApp.application_ref, {
      doc_type: `${addItemSource.replace('_', ' ')} document`,
      source: addItemSource,
      file_name: addItemFile,
      file_size_bytes: 1_500_000,
    });
    setDb(res.db);
    notify(res.ok ? 'success' : 'error', res.message ?? res.error ?? 'Failed');
  };

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp) return;
    const res = replyToBank(db, session, activeApp.application_ref, replyText);
    setDb(res.db);
    if (res.ok) {
      setReplyText('');
      notify('success', 'Reply sent to Meridian credit team.');
    } else {
      notify('error', res.error ?? 'Could not send message.');
    }
  };

  const handleTestCrossCustomerIsolation = () => {
    const otherApp = db.applications.find(
      (a) => !ownApps.some((own) => own.application_ref === a.application_ref)
    );
    const targetRef = otherApp?.application_ref ?? 'MCB-0001';
    const logged = logRefusedAccess(
      db,
      session,
      'application',
      targetRef,
      `Customer ${session.fullName} tried to open another customer's application ${targetRef}`
    );
    setDb(logged);
    notify(
      'error',
      `Access refused: You can only view your own applications. Attempt to open ${targetRef} was blocked and logged.`
    );
  };

  return (
    <div className="space-y-6">
      {/* Portal Header & Sub-navigation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            Online Loan Application Portal
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Module 10 · Customer view only. Risk indicators, officer notes, and other customers&apos; applications are strictly hidden.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#111827] border border-slate-800">
          {(
            [
              { id: 'my_applications', label: 'My applications' },
              { id: 'new_application', label: 'New application' },
              { id: 'messages', label: 'Messages' },
              { id: 'my_details', label: 'My details' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                tab === t.id ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: MY APPLICATIONS (Scene C4) */}
      {tab === 'my_applications' && (
        <div className="space-y-6">
          {ownApps.length === 0 ? (
            <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-200">You have no applications yet</p>
              <button
                type="button"
                onClick={() => setTab('new_application')}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer"
              >
                Start a new loan application
              </button>
            </div>
          ) : (
            activeApp && (
              <>
                {ownApps.length > 1 && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Your applications:</span>
                    {ownApps.map((a) => (
                      <button
                        key={a.application_ref}
                        type="button"
                        onClick={() => setSelectedRef(a.application_ref)}
                        className={`px-3 py-1 rounded-md text-xs font-mono cursor-pointer ${
                          activeApp.application_ref === a.application_ref
                            ? 'bg-sky-600 text-white'
                            : 'bg-[#111827] border border-slate-800 text-slate-300'
                        }`}
                      >
                        {a.application_ref}
                      </button>
                    ))}
                  </div>
                )}

                {/* Confirmation Banner */}
                <div className="rounded-xl border border-emerald-800/60 bg-emerald-950/30 p-5">
                  <p className="text-sm font-semibold text-emerald-200">
                    Reference number: <span className="font-mono">{activeApp.application_ref}</span>
                  </p>
                  <p className="text-xs text-emerald-300/90 mt-1">
                    {activeApp.current_status === 'draft'
                      ? 'This is a saved draft visible only to you. Submit it when ready.'
                      : 'Keep this reference number. Confirmation has been logged (SMS/email simulated in prototype).'}
                  </p>
                </div>

                {/* Plain-language Progress Bar (Scene C4) */}
                <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-4">
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    Where your application stands
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {PROGRESS_STAGES.map((st, idx) => {
                      const currentIdx = mapStageIndex(activeApp.current_status);
                      const done = idx < currentIdx;
                      const current = idx === currentIdx;
                      return (
                        <div
                          key={st.key}
                          className={`rounded-lg border p-3 text-xs ${
                            current
                              ? 'border-sky-500/70 bg-sky-950/40 text-sky-200'
                              : done
                              ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-300'
                              : 'border-slate-800 bg-[#0B111E] text-slate-500'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px]">0{idx + 1}</span>
                            {done && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                          </div>
                          <p className="mt-1.5 font-medium">{st.label}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* What the bank needs from you + Add missing items (Scene C4 / C5) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-3">
                    <h3 className="font-display text-base font-semibold text-slate-100">
                      Checklist status
                    </h3>
                    <div className="divide-y divide-slate-800/70">
                      {db.checklist_items.map((item) => {
                        const res = db.checklist_results.find(
                          (r) =>
                            r.application_ref === activeApp.application_ref &&
                            r.item_id === item.item_id
                        );
                        return (
                          <div
                            key={item.item_id}
                            className="py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <div>
                              <p className="text-slate-200 font-medium">{item.description}</p>
                              {res?.state !== 'complete' && (
                                <p className="text-slate-400 mt-0.5">{res?.note}</p>
                              )}
                            </div>
                            <ChecklistStateBadge state={res?.state ?? 'missing'} customerWord />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <form
                    onSubmit={handleAddMissingItem}
                    className="lg:col-span-5 rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-4"
                  >
                    <h3 className="font-display text-base font-semibold text-slate-100">
                      Add the missing items
                    </h3>
                    <p className="text-xs text-slate-400">
                      When you add missing documents, the completeness check runs again straight away.
                    </p>
                    <div className="space-y-3 text-xs">
                      <div>
                        <label className="block text-slate-300 mb-1">Item type</label>
                        <select
                          value={addItemSource}
                          onChange={(e) => setAddItemSource(e.target.value as DocSource)}
                          className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-slate-100"
                        >
                          <option value="bank">Bank statement (6 months)</option>
                          <option value="cash_book">Clearer cash book pages</option>
                          <option value="mobile_money">Mobile money statement</option>
                          <option value="registration">Business registration certificate</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-300 mb-1">File (PDF, JPG, PNG up to 5 MB)</label>
                        <input
                          type="text"
                          value={addItemFile}
                          onChange={(e) => setAddItemFile(e.target.value)}
                          className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 font-mono text-slate-100"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer"
                    >
                      Add item & re-run check
                    </button>
                  </form>
                </div>
              </>
            )
          )}
        </div>
      )}

      {/* TAB 2: 3-STEP NEW APPLICATION (Scenes C2 & C3) */}
      {tab === 'new_application' && (
        <div className="max-w-3xl space-y-5">
          {/* 3-Step Indicator */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { n: 1, title: '1 Business details' },
              { n: 2, title: '2 Documents and figures' },
              { n: 3, title: '3 Review and submit' },
            ].map((s) => (
              <div
                key={s.n}
                className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                  step === s.n
                    ? 'border-sky-500/70 bg-sky-950/40 text-sky-200'
                    : step > s.n
                    ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-300'
                    : 'border-slate-800 bg-[#111827] text-slate-400'
                }`}
              >
                {s.title}
              </div>
            ))}
          </div>

          {wizardError && (
            <div className="rounded-lg border border-rose-800/70 bg-rose-950/50 px-4 py-3 text-xs text-rose-200">
              {wizardError}
            </div>
          )}

          {step === 1 && (
            <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Business name *
                  </label>
                  <input
                    type="text"
                    value={bizName}
                    onChange={(e) => setBizName(e.target.value)}
                    placeholder="e.g. Serwaa Catering"
                    className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Registration number *
                  </label>
                  <input
                    type="text"
                    value={regNo}
                    onChange={(e) => setRegNo(e.target.value)}
                    placeholder="BN-2022-14500"
                    className={`w-full rounded-lg border bg-[#0B111E] px-3 py-2 text-sm font-mono text-slate-100 ${
                      !regCheck.valid || duplicateOpen ? 'border-rose-600' : 'border-slate-800'
                    }`}
                  />
                  {!regCheck.valid && (
                    <p className="mt-1 text-xs text-rose-400">{regCheck.error}</p>
                  )}
                  {duplicateOpen && (
                    <p className="mt-1 text-xs text-rose-400">
                      This business already has an open application.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Owner Ghana Card number *
                  </label>
                  <input
                    type="text"
                    value={ghanaCard}
                    onChange={(e) => setGhanaCard(e.target.value)}
                    placeholder="GHA-728391045-2"
                    className={`w-full rounded-lg border bg-[#0B111E] px-3 py-2 text-sm font-mono text-slate-100 ${
                      !cardCheck.valid ? 'border-rose-600' : 'border-slate-800'
                    }`}
                  />
                  {!cardCheck.valid && (
                    <p className="mt-1 text-xs text-rose-400">{cardCheck.error}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Tax ID (TIN), optional
                  </label>
                  <input
                    type="text"
                    value={tin}
                    onChange={(e) => setTin(e.target.value)}
                    className={`w-full rounded-lg border bg-[#0B111E] px-3 py-2 text-sm font-mono text-slate-100 ${
                      !tinCheck.valid ? 'border-rose-600' : 'border-slate-800'
                    }`}
                  />
                  {!tinCheck.valid && (
                    <p className="mt-1 text-xs text-rose-400">{tinCheck.error}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Amount you want to borrow (GHS) *
                  </label>
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className={`w-full rounded-lg border bg-[#0B111E] px-3 py-2 text-sm font-mono text-slate-100 ${
                      !amtCheck.valid ? 'border-rose-600' : 'border-slate-800'
                    }`}
                  />
                  {!amtCheck.valid && (
                    <p className="mt-1 text-xs text-rose-400">{amtCheck.error}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    What the loan is for *
                  </label>
                  <input
                    type="text"
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    placeholder="Oven and delivery van"
                    className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={!bizName.trim() || !regNo.trim()}
                  onClick={() => handleWizardSubmit(true)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer disabled:opacity-40"
                >
                  Save as draft
                </button>
                <button
                  type="button"
                  disabled={step1HasErrors}
                  onClick={() => setStep(2)}
                  className="px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-medium text-white cursor-pointer disabled:cursor-not-allowed"
                >
                  Next
                </button>
                {step1HasErrors && (
                  <span className="text-xs text-slate-400">
                    Next unlocks when the errors above are fixed.
                  </span>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-6 space-y-5">
              <div className="rounded-lg border border-amber-800/70 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
                Missing items will not cause a rejection. You may submit, and the bank will ask for the rest.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-200">Add a document (PDF, JPG, PNG up to 5 MB)</p>
                  <select
                    value={step2Source}
                    onChange={(e) => setStep2Source(e.target.value as DocSource)}
                    className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="registration">Business registration certificate</option>
                    <option value="mobile_money">Mobile money statement, 6 months</option>
                    <option value="bank">Bank statement, 6 months</option>
                    <option value="cash_book">Cash book or sales records</option>
                  </select>
                  <input
                    type="text"
                    value={step2File}
                    onChange={(e) => setStep2File(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-xs font-mono text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setQueuedDocs((prev) => [
                        ...prev,
                        {
                          doc_type: step2Source.replace('_', ' '),
                          source: step2Source,
                          file_name: step2File,
                          file_size_bytes: 1_100_000,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-100 cursor-pointer"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    Attach document ({queuedDocs.length} attached)
                  </button>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-200">
                    Declared yearly sales (GHS)
                  </label>
                  <input
                    type="number"
                    value={statedSales}
                    onChange={(e) => setStatedSales(e.target.value)}
                    className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm font-mono text-slate-100"
                  />
                  <p className="text-[11px] text-slate-400">
                    Sample statements benchmark: GHS {statementEstimate.toLocaleString()}.
                  </p>
                  {salesFlagged && (
                    <p className="text-xs text-amber-300">
                      Difference exceeds 10% and will be flagged for the credit officer (never a reason to refuse).
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer"
                >
                  Next: Review and submit
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-6 space-y-4 text-xs">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Review and submit
              </h2>
              <div className="grid grid-cols-2 gap-3 bg-[#0B111E] rounded-lg border border-slate-800 p-4">
                <div>
                  <span className="text-slate-400">Business</span>
                  <p className="text-slate-100 font-medium mt-0.5">{bizName}</p>
                </div>
                <div>
                  <span className="text-slate-400">Registration</span>
                  <p className="font-mono text-slate-100 mt-0.5">{regNo}</p>
                </div>
                <div>
                  <span className="text-slate-400">Amount requested</span>
                  <p className="font-mono text-slate-100 mt-0.5">{formatGhs(Number(amount))}</p>
                </div>
                <div>
                  <span className="text-slate-400">Documents attached</span>
                  <p className="font-mono text-slate-100 mt-0.5">{queuedDocs.length}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => handleWizardSubmit(false)}
                  className="px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 font-medium text-white cursor-pointer"
                >
                  Submit application
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MESSAGES & DECISION NOTICE (Scene C5) */}
      {tab === 'messages' && (
        <div className="max-w-3xl space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-100">
            Messages {activeApp ? `about ${activeApp.application_ref}` : ''}
          </h2>
          {!activeApp ? (
            <p className="text-xs text-slate-400">No applications found.</p>
          ) : (
            <>
              <div className="space-y-3">
                {db.customer_messages
                  .filter((m) => m.application_ref === activeApp.application_ref)
                  .map((m) => {
                    const isDecision = m.sender_label.toLowerCase().includes('decision');
                    return (
                      <div
                        key={m.message_id}
                        className={`rounded-xl border p-4 text-xs space-y-1.5 ${
                          isDecision
                            ? 'border-emerald-800/70 bg-emerald-950/30'
                            : 'border-slate-800/90 bg-[#111827]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-slate-400">
                          <span className="font-medium text-slate-200">{m.sender_label}</span>
                          <span className="font-mono">{formatShortDate(m.created_at)}</span>
                        </div>
                        <p className="text-slate-200 leading-relaxed">{m.body}</p>
                        <p className="text-slate-400">Stage: {m.stage_label}</p>
                      </div>
                    );
                  })}
              </div>

              <form onSubmit={handleSendReply} className="flex gap-2 pt-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a message or request a detail correction..."
                  className="flex-1 rounded-lg border border-slate-800 bg-[#111827] px-3 py-2 text-xs text-slate-100"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  Reply
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* TAB 4: MY DETAILS & PRIVACY ISOLATION TEST */}
      {tab === 'my_details' && (
        <div className="max-w-2xl space-y-5">
          <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-3 text-xs">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Your account details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-slate-400">Full name</span>
                <p className="text-slate-100 font-medium mt-0.5">{customerAccount?.full_name}</p>
              </div>
              <div>
                <span className="text-slate-400">Mobile number</span>
                <p className="font-mono text-slate-100 mt-0.5">{customerAccount?.mobile_no}</p>
              </div>
              <div>
                <span className="text-slate-400">Email</span>
                <p className="font-mono text-slate-100 mt-0.5">{customerAccount?.email}</p>
              </div>
              <div>
                <span className="text-slate-400">Consent recorded</span>
                <p className="text-slate-200 mt-0.5">
                  {customerAccount?.consent_version} ·{' '}
                  {customerAccount ? formatShortDate(customerAccount.consented_at) : ''}
                </p>
              </div>
              {ownBusinesses[0] && (
                <div>
                  <span className="text-slate-400">Ghana Card (masked)</span>
                  <p className="font-mono text-slate-200 mt-0.5">
                    {maskGhanaCard(ownBusinesses[0].owner_ghana_card)}
                  </p>
                </div>
              )}
            </div>
            <p className="text-slate-400 pt-2 border-t border-slate-800">
              After submitting an application, send a message if a detail needs correction. Staff will correct it with a recorded reason.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-5 space-y-2">
            <p className="text-xs font-semibold text-slate-200 flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-amber-400" />
              Customer data separation check (TC-19)
            </p>
            <p className="text-xs text-slate-400">
              Verify that trying to open another customer&apos;s application is refused and logged in the audit trail.
            </p>
            <button
              type="button"
              onClick={handleTestCrossCustomerIsolation}
              className="px-3.5 py-2 rounded-lg border border-slate-700 bg-[#0B111E] hover:bg-slate-800 text-xs text-amber-300 cursor-pointer"
            >
              Try opening another customer&apos;s application
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
