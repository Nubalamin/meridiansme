import React, { useState } from 'react';
import { useCreditStore } from '../../store/useCreditStore';
import { createApplication } from '../../services/creditService';
import {
  validateGhanaCard,
  validateLoanAmount,
  validateRegistrationNo,
  validateTin,
} from '../../services/validation';

export const NewApplicationScreen: React.FC = () => {
  const { db, setDb, session, navigateTo, notify } = useCreditStore();

  const [businessName, setBusinessName] = useState('');
  const [registrationNo, setRegistrationNo] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ghanaCard, setGhanaCard] = useState('');
  const [tin, setTin] = useState('');
  const [requestedAmount, setRequestedAmount] = useState('120000');
  const [purpose, setPurpose] = useState('');
  const [statedSales, setStatedSales] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (!session) return null;

  const regCheck = registrationNo ? validateRegistrationNo(registrationNo) : { valid: true };
  const cardCheck = ghanaCard ? validateGhanaCard(ghanaCard) : { valid: true };
  const tinCheck = tin ? validateTin(tin) : { valid: true };
  const amtNum = Number(requestedAmount);
  const amtCheck = requestedAmount ? validateLoanAmount(amtNum) : { valid: true };

  const hasFieldErrors =
    !regCheck.valid ||
    !cardCheck.valid ||
    !tinCheck.valid ||
    !amtCheck.valid ||
    !businessName.trim() ||
    !registrationNo.trim() ||
    !ghanaCard.trim() ||
    !requestedAmount.trim() ||
    !purpose.trim();

  const handleAction = (asDraft: boolean) => {
    setSubmitError(null);
    const res = createApplication(db, session, {
      legal_name: businessName,
      registration_no: registrationNo,
      owner_name: ownerName || businessName,
      owner_ghana_card: ghanaCard,
      tin: tin || undefined,
      requested_amount: Number(requestedAmount),
      purpose,
      stated_yearly_sales: statedSales ? Number(statedSales) : undefined,
      asDraft,
    });
    setDb(res.db);
    if (!res.ok || !res.data) {
      setSubmitError(res.error ?? 'Could not save application.');
      return;
    }
    notify('success', res.message ?? 'Saved.');
    navigateTo('application_detail', res.data.application_ref, 'checklist');
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-100">
          New application
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Module 1 Application Management · Checks run as you type to prevent invalid amounts, formats, or duplicate open applications.
        </p>
      </div>

      {submitError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-800/70 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
        >
          {submitError}
        </div>
      )}

      <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Business name *
            </label>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. Kumasi Timber Depot"
              className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Registration number *
            </label>
            <input
              type="text"
              value={registrationNo}
              onChange={(e) => setRegistrationNo(e.target.value)}
              placeholder="BN-2021-48213"
              className={`w-full rounded-lg border bg-[#0B111E] px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none ${
                !regCheck.valid ? 'border-rose-600' : 'border-slate-800 focus:border-sky-500'
              }`}
            />
            {!regCheck.valid && (
              <p className="mt-1 text-xs text-rose-400">{regCheck.error}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Owner Ghana Card *
            </label>
            <input
              type="text"
              value={ghanaCard}
              onChange={(e) => setGhanaCard(e.target.value)}
              placeholder="GHA-728391045-2"
              className={`w-full rounded-lg border bg-[#0B111E] px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none ${
                !cardCheck.valid ? 'border-rose-600' : 'border-slate-800 focus:border-sky-500'
              }`}
            />
            {!cardCheck.valid && (
              <p className="mt-1 text-xs text-rose-400">{cardCheck.error}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Tax ID (TIN) · optional
            </label>
            <input
              type="text"
              value={tin}
              onChange={(e) => setTin(e.target.value)}
              placeholder="11 letters or digits"
              className={`w-full rounded-lg border bg-[#0B111E] px-3 py-2 text-sm font-mono text-slate-100 focus:outline-none ${
                !tinCheck.valid ? 'border-rose-600' : 'border-slate-800 focus:border-sky-500'
              }`}
            />
            {!tinCheck.valid && (
              <p className="mt-1 text-xs text-rose-400">{tinCheck.error}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Owner full name
            </label>
            <input
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Owner full name"
              className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Requested amount (GHS) *
            </label>
            <input
              type="number"
              value={requestedAmount}
              onChange={(e) => setRequestedAmount(e.target.value)}
              className={`w-full rounded-lg border bg-[#0B111E] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:outline-none ${
                !amtCheck.valid ? 'border-rose-600' : 'border-slate-800 focus:border-sky-500'
              }`}
            />
            {!amtCheck.valid && (
              <p className="mt-1 text-xs text-rose-400">{amtCheck.error}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Purpose *
            </label>
            <input
              type="text"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="Stock purchase and equipment"
              className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Declared yearly sales (GHS) · optional
            </label>
            <input
              type="number"
              value={statedSales}
              onChange={(e) => setStatedSales(e.target.value)}
              placeholder="e.g. 420000"
              className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!businessName.trim() || !registrationNo.trim()}
            onClick={() => handleAction(true)}
            className="px-4 py-2 rounded-lg border border-slate-700 bg-[#0B111E] hover:bg-slate-800 disabled:opacity-40 text-xs font-medium text-slate-200 cursor-pointer disabled:cursor-not-allowed"
          >
            Save as draft
          </button>
          <button
            type="button"
            disabled={hasFieldErrors}
            onClick={() => handleAction(false)}
            className="px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-medium text-white cursor-pointer disabled:cursor-not-allowed"
          >
            Submit application
          </button>
          {hasFieldErrors && (
            <span className="text-xs text-slate-400">
              Submit unlocks once all required fields and checks pass.
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
