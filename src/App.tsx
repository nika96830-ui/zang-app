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
  const { isOnline, meetings, toggleTask, loading: meetingsLoading, error: meetingsError, refresh } = useOffline();
  const { user, isAuthenticated, isPasswordRecovery, loading } = useAuth();
  const { t } = useI18n();
  useTheme();
  usePushNotifications();

  const location = useLocation();

  if (isPasswordRecovery) {
    return (
      <div className="app-shell">
        <main className="app-content" style={{ paddingBottom: 0 }}>
          <AuthPage initialMode="reset" />
        </main>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="app-shell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: 'var(--muted)' }}>{t.loading}</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="app-shell">
        <main className="app-content" style={{ paddingBottom: 0 }}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/auth" element={<AuthPage initialMode={new URLSearchParams(location.search).get('mode') === 'register' ? 'register' : 'login'} />} />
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

  const hideNav = location.pathname.startsWith('/meeting/') || location.pathname.startsWith('/auth');

  return (
    <div className="app-shell">
      {!isOnline && <div className="offline-banner">{t.offlineSessionBanner}</div>}
      {meetingsError && (
        <div role="alert" style={{ padding: 16, color: 'var(--danger)' }}>
          {t.errors.network}
          <button className="btn btn-secondary" onClick={() => void refresh()} style={{ marginLeft: 12 }}>{t.retry}</button>
        </div>
      )}
      <Onboarding />
      <main className="app-content">
        <Routes>
          <Route path="/" element={meetingsLoading && !meetings.length ? <div className="empty-state" role="status">{t.loading}</div> : <MeetingsPage meetings={meetings} />} />
          <Route path="/auth" element={<Navigate to="/" replace />} />
          <Route path="/terms" element={<LegalPage doc="terms" />} />
          <Route path="/privacy" element={<LegalPage doc="privacy" />} />
          <Route path="/refund" element={<LegalPage doc="refund" />} />
          <Route path="/meeting/:id" element={<MeetingDetailPage key={`${user?.id}:${location.pathname}`} meetings={meetings} ownerId={user?.id} isOnline={isOnline} onRefresh={refresh} onToggleTask={toggleTask} />} />
          <Route path="/record" element={<RecordPage key={user?.id} ownerId={user?.id} onProcessed={refresh} />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {!hideNav && <BottomNav />}
      <Analytics />
    </div>
  );
}
