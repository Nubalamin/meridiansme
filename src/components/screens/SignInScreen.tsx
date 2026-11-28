import React, { useState } from 'react';
import { ArrowRight, Building2, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { useCreditStore } from '../../store/useCreditStore';
import { registerCustomer, signInCustomer } from '../../services/creditService';
import { CONSENT_VERSION, validatePassword } from '../../services/validation';
import { ROLE_DISPLAY } from '../../services/permissions';

export const SignInScreen: React.FC = () => {
  const { db, setDb, signInAsStaff, signInAsCustomerSession, notify, resetToSeed } =
    useCreditStore();

  const [portalMode, setPortalMode] = useState<'staff' | 'customer'>('staff');
  const [selectedStaffId, setSelectedStaffId] = useState<string>(db.app_users[0]?.user_id ?? 'usr-efua');

  // Customer Sign In / Sign Up state
  const [custTab, setCustTab] = useState<'signin' | 'signup'>('signin');
  const [custEmail, setCustEmail] = useState('yaa@serwaabakery.example');
  const [custPassword, setCustPassword] = useState('Meridian2026!');
  const [custError, setCustError] = useState<string | null>(null);

  // Sign Up state (Scene C1)
  const [regName, setRegName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regAgreed, setRegAgreed] = useState(false);

  const pwLiveCheck = regPassword ? validatePassword(regPassword) : null;

  const handleStaffSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    signInAsStaff(selectedStaffId);
  };

  const handleCustomerSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    setCustError(null);
    const res = signInCustomer(db, custEmail, custPassword);
    setDb(res.db);
    if (!res.ok || !res.data) {
      setCustError(res.error ?? 'Sign in failed.');
      return;
    }
    signInAsCustomerSession(res.data.customer_id, res.data.full_name, res.data.email);
  };

  const handleCustomerSignUp = (e: React.FormEvent) => {
    e.preventDefault();
    setCustError(null);
    const res = registerCustomer(db, {
      full_name: regName,
      mobile_no: regMobile,
      email: regEmail,
      password: regPassword,
      agreed: regAgreed,
    });
    setDb(res.db);
    if (!res.ok || !res.data) {
      setCustError(res.error ?? 'Could not create account.');
      return;
    }
    notify('success', 'Account created and consent recorded.');
    signInAsCustomerSession(res.data.customer_id, res.data.full_name, res.data.email);
  };

  return (
    <div className="min-h-screen bg-[#0B111E] text-slate-100 flex flex-col justify-between p-4 sm:p-8">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <Building2 className="h-5 w-5" />
          </div>
          <span className="font-display text-lg font-semibold tracking-tight text-slate-100">
            Meridian Community Bank
          </span>
        </div>

        <button
          type="button"
          onClick={resetToSeed}
          className="text-xs font-medium text-slate-400 hover:text-slate-200 border border-slate-800 rounded-md px-3 py-1.5 transition-colors cursor-pointer"
        >
          Reset Sample Data
        </button>
      </div>

      <main className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left context panel */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-800 bg-[#111827] p-6 sm:p-8">
          <div>
            <p className="text-xs font-medium text-sky-400 tracking-wide">
              SME Credit Assessment System
            </p>
            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-slate-100 leading-tight [text-wrap:balance]">
              Structured credit assessment across all 10 modules
            </h1>
            <p className="mt-3 text-sm text-slate-400 leading-relaxed">
              Separate sign-in gates ensure staff and loan customers only see the screens and actions permitted for their role.
            </p>

            <div className="mt-6 space-y-4 border-t border-slate-800 pt-6 text-sm">
              <div>
                <p className="font-medium text-slate-200">People decide, the system helps</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  No automatic scoring, approval, or rejection. Officers record every decision with reasons.
                </p>
              </div>
              <div>
                <p className="font-medium text-slate-200">Missing items never trigger rejection</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Applications with gaps are marked Incomplete and followed up clearly.
                </p>
              </div>
              <div>
                <p className="font-medium text-slate-200">Append-only audit trail</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Every change, override, correction, and refused access attempt is permanently recorded.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-slate-800 text-xs text-slate-500">
            Demonstration prototype using synthetic data · Lending range GHS 20,000 – 500,000
          </div>
        </div>

        {/* Right Sign-in / Registration card */}
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111827] p-6 sm:p-8 flex flex-col justify-between">
          <div>
            {/* Separate Sign-In Page Selector */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B111E] border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setPortalMode('staff');
                  setCustError(null);
                }}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
                  portalMode === 'staff'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                Staff Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setPortalMode('customer');
                  setCustError(null);
                }}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
                  portalMode === 'customer'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <UserCheck className="h-4 w-4" />
                Customer Portal
              </button>
            </div>

            {portalMode === 'staff' ? (
              <form onSubmit={handleStaffSignIn} className="mt-6 space-y-5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-100">
                    Sign in with your bank account
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Your screens and actions depend strictly on your assigned role (Appendix E.1).
                  </p>
                </div>

                <div className="space-y-2.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Select demo staff account
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {db.app_users.map((u) => {
                      const active = selectedStaffId === u.user_id;
                      const roleMeta = db.roles.find((r) => r.role_id === u.role_id);
                      return (
                        <button
                          key={u.user_id}
                          type="button"
                          onClick={() => setSelectedStaffId(u.user_id)}
                          className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                            active
                              ? 'border-sky-500/70 bg-sky-950/30'
                              : 'border-slate-800 bg-[#0B111E] hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-100">
                              {u.full_name}
                            </span>
                            {!u.active && (
                              <span className="text-xs text-rose-400">Inactive</span>
                            )}
                          </div>
                          <p className="text-xs text-sky-400 mt-0.5">
                            {ROLE_DISPLAY[u.role_name]}
                          </p>
                          <p className="text-xs text-slate-500 mt-1 font-mono truncate">
                            {u.email}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1.5">
                            {roleMeta?.decision_limit
                              ? `Decision limit: GHS ${roleMeta.decision_limit.toLocaleString()}`
                              : u.role_name === 'it_admin'
                              ? 'No applicant data access'
                              : 'Evidence & rules approval'}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  Sign in to staff workspace
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <div className="mt-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-100">
                      Online Loan Application Portal
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Apply online, track missing documents, and view bank decisions.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B111E] border border-slate-800 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCustTab('signin');
                        setCustError(null);
                      }}
                      className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        custTab === 'signin'
                          ? 'bg-slate-800 text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustTab('signup');
                        setCustError(null);
                      }}
                      className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        custTab === 'signup'
                          ? 'bg-slate-800 text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Create account
                    </button>
                  </div>
                </div>

                {custError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-800/70 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200"
                  >
                    {custError}
                  </div>
                )}

                {custTab === 'signin' ? (
                  <form onSubmit={handleCustomerSignIn} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Email address
                      </label>
                      <input
                        type="email"
                        value={custEmail}
                        onChange={(e) => setCustEmail(e.target.value)}
                        required
                        className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Password
                      </label>
                      <input
                        type="password"
                        value={custPassword}
                        onChange={(e) => setCustPassword(e.target.value)}
                        required
                        className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                      />
                      <p className="mt-1.5 text-[11px] text-slate-400 flex items-center gap-1.5">
                        <Lock className="h-3 w-3" />
                        Locks for 15 minutes after 5 wrong attempts. Demo: yaa@serwaabakery.example / Meridian2026!
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="submit"
                        className="flex-1 py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Sign in to Customer Portal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustEmail('kwame@kwametailoring.example');
                          setCustPassword('Tailor2026!');
                        }}
                        className="py-2.5 px-3 rounded-lg border border-slate-800 bg-[#0B111E] hover:border-slate-700 text-xs text-slate-300 cursor-pointer whitespace-nowrap"
                      >
                        Use Kwame Demo
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleCustomerSignUp} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Full name *
                        </label>
                        <input
                          type="text"
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          placeholder="Yaa Serwaa"
                          required
                          className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Mobile number *
                        </label>
                        <input
                          type="text"
                          value={regMobile}
                          onChange={(e) => setRegMobile(e.target.value)}
                          placeholder="024 555 0148"
                          required
                          className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Email *
                        </label>
                        <input
                          type="email"
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="owner@business.example"
                          required
                          className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Password *
                        </label>
                        <input
                          type="password"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          required
                          className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-sky-500"
                        />
                        <p
                          className={`mt-1 text-[11px] ${
                            pwLiveCheck && !pwLiveCheck.valid
                              ? 'text-rose-400'
                              : pwLiveCheck?.valid
                              ? 'text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          At least 10 characters, with a letter and a number
                        </p>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={regAgreed}
                        onChange={(e) => setRegAgreed(e.target.checked)}
                        className="mt-0.5 rounded border-slate-700 bg-[#0B111E] text-sky-500"
                      />
                      <span>
                        I agree that Meridian may use my information only to assess my loan application, and I have read how my information is protected ({CONSENT_VERSION}).
                      </span>
                    </label>

                    <button
                      type="submit"
                      className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium transition-colors cursor-pointer"
                    >
                      Create account
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-xs text-slate-500 border-t border-slate-800/80 pt-4 flex flex-wrap justify-between gap-2">
        <span>Data Protection Act, 2012 (Act 843) compliant prototype design</span>
        <span>Customer and staff accounts are strictly separated</span>
      </footer>
    </div>
  );
};
