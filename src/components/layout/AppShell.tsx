import React, { useState } from 'react';
import {
  BarChart3,
  Building2,
  CheckSquare,
  FilePlus2,
  FolderKanban,
  LayoutGrid,
  LogOut,
  Menu,
  Network,
  RotateCcw,
  ScrollText,
  Settings2,
  UserCheck,
  X,
} from 'lucide-react';
import { NavViewId } from '../../data/types';
import { useCreditStore } from '../../store/useCreditStore';
import { canAccessRoute, ROLE_DISPLAY } from '../../services/permissions';

interface NavItem {
  id: NavViewId;
  label: string;
  moduleTag: string;
  Icon: React.FC<{ className?: string }>;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { id: 'modules_overview', label: 'System modules architecture', moduleTag: '1–10', Icon: LayoutGrid },
  { id: 'work_queue', label: 'Work queue', moduleTag: 'M7', Icon: FolderKanban },
  { id: 'new_application', label: 'New application', moduleTag: 'M1', Icon: FilePlus2 },
  { id: 'application_detail', label: 'Application workspace', moduleTag: 'M1–M6', Icon: CheckSquare },
  { id: 'my_decisions', label: 'My decisions', moduleTag: 'M6', Icon: CheckSquare },
  { id: 'reports', label: 'Reports', moduleTag: 'M8', Icon: BarChart3 },
  { id: 'audit_viewer', label: 'Audit viewer', moduleTag: 'M8', Icon: ScrollText },
  { id: 'integrations', label: 'External integrations', moduleTag: 'M9', Icon: Network },
  { id: 'administration', label: 'Admin & Rules', moduleTag: 'Access', Icon: Settings2 },
  { id: 'customer_portal', label: 'Customer portal', moduleTag: 'M10', Icon: UserCheck },
];

const VIEW_TITLES: Record<NavViewId, string> = {
  modules_overview: 'System modules architecture',
  work_queue: 'Work queue',
  new_application: 'New application',
  application_detail: 'Application workspace',
  my_decisions: 'My decisions',
  reports: 'Operational reports',
  audit_viewer: 'Audit viewer',
  integrations: 'Integration component (simulated)',
  administration: 'Access, rules & self-checks',
  customer_portal: 'Customer portal',
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    db,
    session,
    activeView,
    navigateTo,
    selectedAppRef,
    signInAsStaff,
    signInAsCustomerSession,
    signOut,
    resetToSeed,
    toast,
    clearToast,
  } = useCreditStore();

  const [mobileOpen, setMobileOpen] = useState(false);

  if (!session) return null;

  const visibleNav = ALL_NAV_ITEMS.filter((item) => {
    if (item.id === 'modules_overview') return true;
    return canAccessRoute(session.role, item.id);
  });

  const handlePersonaChange = (value: string) => {
    if (value.startsWith('cust:')) {
      const custId = value.replace('cust:', '');
      const cust = db.customer_accounts.find((c) => c.customer_id === custId);
      if (cust) {
        signInAsCustomerSession(cust.customer_id, cust.full_name, cust.email);
      }
    } else {
      signInAsStaff(value);
    }
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#0E1525] border-r border-slate-800/90">
      <div>
        {/* Brand */}
        <div className="flex items-center justify-between px-4 h-14 border-b border-slate-800/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
              <Building2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-slate-100 truncate">
                Meridian SME
              </p>
              <p className="text-[11px] text-slate-400 truncate">Credit Assessment</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-100"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="p-3 space-y-1" aria-label="Primary sidebar">
          {visibleNav.map((item) => {
            const Icon = item.Icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigateTo(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="text-[11px] font-mono text-slate-500 shrink-0">
                  {item.moduleTag}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Permission Demonstration Guard for IT Admin / Customer */}
        {(session.role === 'it_admin' || session.role === 'customer') && (
          <div className="mx-3 mt-2 rounded-lg border border-slate-800 bg-[#0B111E] p-3">
            <p className="text-xs font-medium text-slate-300">Role guard active</p>
            <p className="text-[11px] text-slate-400 mt-1">
              {session.role === 'it_admin'
                ? 'IT Admin cannot open applicant records. Refused attempts are logged.'
                : 'Customer accounts are isolated from staff screens and other applicants.'}
            </p>
            <button
              type="button"
              onClick={() => {
                navigateTo('application_detail', 'MCB-0003');
                setMobileOpen(false);
              }}
              className="mt-2 w-full text-left text-[11px] font-medium text-amber-300 hover:text-amber-200 underline cursor-pointer"
            >
              Test opening MCB-0003 (refused & logged)
            </button>
          </div>
        )}
      </div>

      {/* Persona Switcher & Account Controls */}
      <div className="p-3 border-t border-slate-800/90 space-y-2.5">
        <div>
          <label
            htmlFor="persona-switcher"
            className="block text-[11px] font-medium text-slate-400 mb-1"
          >
            Demo account / role switcher
          </label>
          <select
            id="persona-switcher"
            value={session.kind === 'customer' ? `cust:${session.userId}` : session.userId}
            onChange={(e) => handlePersonaChange(e.target.value)}
            className="w-full rounded-lg border border-slate-800 bg-[#0B111E] px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
          >
            <optgroup label="Staff roles">
              {db.app_users.map((u) => (
                <option key={u.user_id} value={u.user_id}>
                  {u.full_name} · {ROLE_DISPLAY[u.role_name]}
                </option>
              ))}
            </optgroup>
            <optgroup label="Customer portal accounts">
              {db.customer_accounts.map((c) => (
                <option key={c.customer_id} value={`cust:${c.customer_id}`}>
                  {c.full_name} · Loan Customer
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetToSeed}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-[#0B111E] hover:bg-slate-800/70 px-2.5 py-2 text-xs text-slate-300 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset seed
          </button>
          <button
            type="button"
            onClick={signOut}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-[#0B111E] hover:bg-slate-800/70 px-2.5 py-2 text-xs text-slate-300 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B111E] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[276px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-[272px] max-w-[85vw] h-full">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Clean 3-zone header) */}
        <header className="sticky top-0 z-30 h-14 bg-[#0B111E]/95 backdrop-blur border-b border-slate-800/90 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-300 hover:bg-slate-800/70"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                Meridian SME Credit
              </span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-slate-100 truncate">
                {VIEW_TITLES[activeView]}
                {activeView === 'application_detail' ? ` · ${selectedAppRef}` : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 text-xs">
            <span className="hidden sm:inline text-slate-300 whitespace-nowrap">
              {session.fullName} · <span className="text-sky-400">{session.roleLabel}</span>
            </span>
            {canAccessRoute(session.role, 'new_application') && activeView !== 'new_application' && (
              <button
                type="button"
                onClick={() => navigateTo('new_application')}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                New application
              </button>
            )}
          </div>
        </header>

        {/* Inline Feedback Banner */}
        {toast && (
          <div className="px-4 sm:px-6 pt-4">
            <div
              role="status"
              className={`rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
                toast.kind === 'error'
                  ? 'border-rose-800/80 bg-rose-950/60 text-rose-200'
                  : toast.kind === 'success'
                  ? 'border-emerald-800/80 bg-emerald-950/60 text-emerald-200'
                  : 'border-sky-800/80 bg-sky-950/60 text-sky-200'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={clearToast}
                className="text-slate-300 hover:text-white shrink-0 cursor-pointer"
                aria-label="Dismiss message"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Active Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
