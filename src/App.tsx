import { lazy, Suspense } from 'react';
import { Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { BottomNav } from './components/BottomNav';
import { useOffline } from './hooks/useOffline';
import { useTheme } from './hooks/useTheme';
import { useAuth } from './hooks/useAuth';
import { usePushNotifications } from './hooks/usePushNotifications';
import { useI18n } from './i18n/I18nProvider';

// Load route-specific code only when the user visits that part of the app.
// Keep the global providers and navigation available from the entry chunk.
const Onboarding = lazy(() => import('./components/Onboarding').then(m => ({ default: m.Onboarding })));
const MeetingsPage = lazy(() => import('./pages/Meetings').then(m => ({ default: m.MeetingsPage })));
const MeetingDetailPage = lazy(() => import('./pages/MeetingDetail').then(m => ({ default: m.MeetingDetailPage })));
const RecordPage = lazy(() => import('./pages/Record').then(m => ({ default: m.RecordPage })));
const SettingsPage = lazy(() => import('./pages/Settings').then(m => ({ default: m.SettingsPage })));
const OwnerRevenuePage = lazy(() => import('./pages/OwnerRevenue').then(m => ({ default: m.OwnerRevenuePage })));
const AuthPage = lazy(() => import('./pages/Auth').then(m => ({ default: m.AuthPage })));
const LandingPage = lazy(() => import('./pages/Landing').then(m => ({ default: m.LandingPage })));

export default function App() {
  const { isOnline, meetings, toggleTask } = useOffline();
  const { isAuthenticated, loading } = useAuth();
  const { t } = useI18n();
  useTheme();
  usePushNotifications();

  const location = useLocation();
  const hideNav =
    location.pathname.startsWith('/meeting/') ||
    !isAuthenticated ||
    location.pathname.startsWith('/auth');

  const loadingFallback = (
    <div className="app-shell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ color: 'var(--muted)' }}>{t.loading}</div>
    </div>
  );

  if (loading) {
    return loadingFallback;
  }

  if (!isAuthenticated) {
    return (
      <div className="app-shell">
        <main className="app-content" style={{ paddingBottom: 0 }}>
          <Suspense fallback={loadingFallback}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      {!isOnline && <div className="offline-banner">{t.offlineBanner}</div>}
      <Suspense fallback={loadingFallback}>
        <Onboarding />
        <main className="app-content">
          <Routes>
            <Route path="/" element={<MeetingsPage meetings={meetings} />} />
            <Route path="/auth" element={<Navigate to="/" replace />} />
            <Route path="/meeting/:id" element={<MeetingDetailPage meetings={meetings} onToggleTask={toggleTask} />} />
            <Route path="/record" element={<RecordPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/owner/revenue" element={<OwnerRevenuePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </Suspense>
      {!hideNav && <BottomNav />}
    </div>
  );
}
