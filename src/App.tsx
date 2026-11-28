/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CreditStoreProvider, useCreditStore } from './store/useCreditStore';
import { AppShell } from './components/layout/AppShell';
import { SignInScreen } from './components/screens/SignInScreen';
import { ModulesOverview } from './components/screens/ModulesOverview';
import { WorkQueueScreen } from './components/screens/WorkQueueScreen';
import { NewApplicationScreen } from './components/screens/NewApplicationScreen';
import { ApplicationDetailScreen } from './components/screens/ApplicationDetailScreen';
import {
  AuditViewerScreen,
  MyDecisionsScreen,
  ReportsScreen,
} from './components/screens/ReportsAndAuditScreens';
import { IntegrationsScreen } from './components/screens/IntegrationsScreen';
import { AdminRulesScreen } from './components/screens/AdminRulesScreen';
import { CustomerPortalScreen } from './components/screens/CustomerPortalScreen';

const MainRouter: React.FC = () => {
  const { session, activeView } = useCreditStore();

  if (!session) {
    return <SignInScreen />;
  }

  return (
    <AppShell>
      {activeView === 'modules_overview' && <ModulesOverview />}
      {activeView === 'work_queue' && <WorkQueueScreen />}
      {activeView === 'new_application' && <NewApplicationScreen />}
      {activeView === 'application_detail' && <ApplicationDetailScreen />}
      {activeView === 'my_decisions' && <MyDecisionsScreen />}
      {activeView === 'reports' && <ReportsScreen />}
      {activeView === 'audit_viewer' && <AuditViewerScreen />}
      {activeView === 'integrations' && <IntegrationsScreen />}
      {activeView === 'administration' && <AdminRulesScreen />}
      {activeView === 'customer_portal' && <CustomerPortalScreen />}
    </AppShell>
  );
};

export default function App() {
  return (
    <CreditStoreProvider>
      <MainRouter />
    </CreditStoreProvider>
  );
}
