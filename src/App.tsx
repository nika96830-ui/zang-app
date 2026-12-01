import { Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import { BottomNav } from './components/BottomNav';
import { Onboarding } from './components/Onboarding';
import { MeetingsPage } from './pages/Meetings';
import { MeetingDetailPage } from './pages/MeetingDetail';
import { RecordPage } from './pages/Record';
import { SettingsPage } from './pages/Settings';
import { AuthPage } from './pages/Auth';
import { LandingPage } from './pages/Landing';
import { LegalPage } from './pages/Legal';
import { useOffline } from './hooks/useOffline';
import { useTheme } from './hooks/useTheme';
import { useAuth } from './hooks/useAuth';
import { usePushNotifications } from './hooks/usePushNotifications';
import { useI18n } from './i18n/I18nProvider';

export default function App() {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  useTheme();
  usePushNotifications();

  if (loading) {
    return (
      <div className="app-shell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: 'var(--muted)' }}>{t.loading}</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="app-shell">
        <main className="app-content" style={{ paddingBottom: 0 }}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/terms" element={<LegalPage doc="terms" />} />
            <Route path="/privacy" element={<LegalPage doc="privacy" />} />
            <Route path="/refund" element={<LegalPage doc="refund" />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <Analytics />
      </div>
    );
  }

  return <AuthenticatedApp key={user.id} userId={user.id} />;
}

function AuthenticatedApp({ userId }: { userId: string }) {
  const { isOnline, meetings, addMeeting, toggleTask, syncError } = useOffline(userId);
  const { t } = useI18n();
  const { pathname } = useLocation();
  const hideNav = pathname.startsWith('/meeting/') || pathname === '/' || pathname.startsWith('/auth');

  return (
    <div className="app-shell">
      {!isOnline && <div className="offline-banner">{t.offlineBanner}</div>}
      {syncError && <div className="offline-banner" role="alert">{t.errors.generic}</div>}
      <Onboarding />
      <main className="app-content">
        <Routes>
          <Route path="/" element={<MeetingsPage meetings={meetings} />} />
          <Route path="/auth" element={<Navigate to="/" replace />} />
          <Route path="/terms" element={<LegalPage doc="terms" />} />
          <Route path="/privacy" element={<LegalPage doc="privacy" />} />
          <Route path="/refund" element={<LegalPage doc="refund" />} />
          <Route path="/meeting/:id" element={<MeetingDetailPage meetings={meetings} onToggleTask={toggleTask} />} />
          <Route path="/record" element={<RecordPage onProcessed={addMeeting} />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {!hideNav && <BottomNav />}
      <Analytics />
    </div>
  );
}
