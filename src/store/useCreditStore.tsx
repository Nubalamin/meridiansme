import React, { createContext, useContext, useEffect, useState } from 'react';
import { createSeedDatabase } from '../data/seed';
import {
  ActiveSession,
  ApplicationTabId,
  CreditDatabase,
  NavViewId,
  StaffRoleName,
} from '../data/types';
import {
  canAccessApplicantData,
  canAccessRoute,
  ROLE_DISPLAY,
} from '../services/permissions';
import { logRefusedAccess } from '../services/creditService';

const STORAGE_KEY = 'meridian_sme_credit_db_v1';
const SESSION_KEY = 'meridian_sme_active_session_v1';
const CUSTOMER_INACTIVITY_MS = 15 * 60 * 1000;

interface ToastBanner {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

interface CreditStoreContextValue {
  db: CreditDatabase;
  setDb: React.Dispatch<React.SetStateAction<CreditDatabase>>;
  session: ActiveSession | null;
  signInAsStaff: (userId: string) => void;
  signInAsCustomerSession: (customerId: string, fullName: string, email: string) => void;
  signOut: () => void;
  activeView: NavViewId;
  navigateTo: (view: NavViewId, appRef?: string, tab?: ApplicationTabId) => void;
  selectedAppRef: string;
  setSelectedAppRef: (ref: string) => void;
  activeAppTab: ApplicationTabId;
  setActiveAppTab: (tab: ApplicationTabId) => void;
  resetToSeed: () => void;
  toast: ToastBanner | null;
  notify: (kind: 'success' | 'error' | 'info', text: string) => void;
  clearToast: () => void;
}

const CreditStoreContext = createContext<CreditStoreContextValue | null>(null);

function loadInitialDb(): CreditDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CreditDatabase;
      if (parsed && Array.isArray(parsed.applications) && Array.isArray(parsed.roles)) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  return createSeedDatabase();
}

function defaultViewForRole(role: StaffRoleName | 'customer'): NavViewId {
  if (role === 'customer') return 'customer_portal';
  if (role === 'it_admin') return 'administration';
  if (role === 'risk_compliance') return 'work_queue';
  return 'work_queue';
}

function loadInitialSession(db: CreditDatabase): ActiveSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ActiveSession;
      if (parsed?.userId) return parsed;
    }
  } catch {
    // fallback
  }
  const efua = db.app_users[0];
  if (!efua) return null;
  return {
    kind: 'staff',
    userId: efua.user_id,
    role: efua.role_name,
    fullName: efua.full_name,
    roleLabel: ROLE_DISPLAY[efua.role_name],
    email: efua.email,
    lastActivityAt: Date.now(),
  };
}

export const CreditStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<CreditDatabase>(() => loadInitialDb());
  const [session, setSession] = useState<ActiveSession | null>(() => loadInitialSession(db));
  const [activeView, setActiveView] = useState<NavViewId>(() =>
    session?.kind === 'customer' ? 'customer_portal' : 'modules_overview'
  );
  const [selectedAppRef, setSelectedAppRef] = useState<string>('MCB-0003');
  const [activeAppTab, setActiveAppTab] = useState<ApplicationTabId>('checklist');
  const [toast, setToast] = useState<ToastBanner | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // NFR storage full handling
    }
  }, [db]);

  useEffect(() => {
    try {
      if (session) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore
    }
  }, [session]);

  // Customer 15-minute inactivity auto sign-out (Appendix E.2 NFR-11)
  useEffect(() => {
    if (!session || session.kind !== 'customer') return;
    const interval = setInterval(() => {
      if (Date.now() - session.lastActivityAt > CUSTOMER_INACTIVITY_MS) {
        setSession(null);
        setToast({
          id: Date.now(),
          kind: 'info',
          text: 'Signed out after 15 minutes of inactivity for your protection.',
        });
      }
    }, 30000);

    const bump = () => {
      setSession((prev) => (prev ? { ...prev, lastActivityAt: Date.now() } : prev));
    };
    window.addEventListener('click', bump);
    window.addEventListener('keydown', bump);
    return () => {
      clearInterval(interval);
      window.removeEventListener('click', bump);
      window.removeEventListener('keydown', bump);
    };
  }, [session]);

  const notify = (kind: 'success' | 'error' | 'info', text: string) => {
    setToast({ id: Date.now(), kind, text });
  };

  const clearToast = () => setToast(null);

  const signInAsStaff = (userId: string) => {
    const user = db.app_users.find((u) => u.user_id === userId);
    if (!user) return;
    if (!user.active) {
      notify('error', 'This staff account is deactivated. Contact your IT Administrator.');
      return;
    }
    const nextSession: ActiveSession = {
      kind: 'staff',
      userId: user.user_id,
      role: user.role_name,
      fullName: user.full_name,
      roleLabel: ROLE_DISPLAY[user.role_name],
      email: user.email,
      lastActivityAt: Date.now(),
    };
    setSession(nextSession);
    setActiveView(defaultViewForRole(user.role_name));
    notify('info', `Signed in as ${user.full_name} (${ROLE_DISPLAY[user.role_name]})`);
  };

  const signInAsCustomerSession = (customerId: string, fullName: string, email: string) => {
    const nextSession: ActiveSession = {
      kind: 'customer',
      userId: customerId,
      role: 'customer',
      fullName,
      roleLabel: 'Loan Customer',
      email,
      lastActivityAt: Date.now(),
    };
    setSession(nextSession);
    setActiveView('customer_portal');
    notify('info', `Signed in to Customer Portal as ${fullName}`);
  };

  const signOut = () => {
    setSession(null);
    setToast(null);
  };

  const navigateTo = (view: NavViewId, appRef?: string, tab?: ApplicationTabId) => {
    if (!session) return;

    if (!canAccessRoute(session.role, view)) {
      const targetId = appRef ?? view;
      setDb((prev) =>
        logRefusedAccess(
          prev,
          session,
          view === 'application_detail' ? 'application' : 'route',
          targetId,
          `${session.fullName} (${session.roleLabel}) attempted to open ${view} without permission`
        )
      );
      notify(
        'error',
        `Access refused: ${session.roleLabel} does not have permission to view ${view.replace('_', ' ')}. This attempt has been logged.`
      );
      return;
    }

    if (view === 'application_detail' && !canAccessApplicantData(session.role)) {
      setDb((prev) =>
        logRefusedAccess(
          prev,
          session,
          'application',
          appRef ?? selectedAppRef,
          `${session.fullName} tried to open application data (no permission)`
        )
      );
      notify('error', 'Access refused: You do not have permission to view applicant data. Attempt logged.');
      return;
    }

    if (appRef) setSelectedAppRef(appRef);
    if (tab) setActiveAppTab(tab);
    setActiveView(view);
  };

  const resetToSeed = () => {
    const fresh = createSeedDatabase();
    setDb(fresh);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
    notify('success', 'Demo dataset reset to clean synthetic seed state.');
  };

  return (
    <CreditStoreContext.Provider
      value={{
        db,
        setDb,
        session,
        signInAsStaff,
        signInAsCustomerSession,
        signOut,
        activeView,
        navigateTo,
        selectedAppRef,
        setSelectedAppRef,
        activeAppTab,
        setActiveAppTab,
        resetToSeed,
        toast,
        notify,
        clearToast,
      }}
    >
      {children}
    </CreditStoreContext.Provider>
  );
};

export function useCreditStore() {
  const ctx = useContext(CreditStoreContext);
  if (!ctx) throw new Error('useCreditStore must be used inside CreditStoreProvider');
  return ctx;
}
