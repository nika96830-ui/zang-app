import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { signInWithGoogle } from '../services/auth';
import { hapticLight, hapticSuccess, hapticError } from '../services/haptics';
import { useI18n } from '../i18n/I18nProvider';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

const googleLabels: Record<string, { button: string; error: string }> = {
  ru: { button: 'Войти через Google', error: 'Не удалось войти через Google. Повторите попытку.' },
  az: { button: 'Google ilə daxil ol', error: 'Google ilə giriş alınmadı. Yenidən cəhd edin.' },
  tr: { button: 'Google ile giriş yap', error: 'Google ile giriş başarısız oldu. Tekrar deneyin.' },
  en: { button: 'Continue with Google', error: 'Google sign-in failed. Please try again.' },
  de: { button: 'Mit Google anmelden', error: 'Google-Anmeldung fehlgeschlagen. Bitte erneut versuchen.' },
};

export function AuthPage() {
  const { login, register } = useAuth();
  const { t, locale } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const googleText = googleLabels[locale] ?? googleLabels.en;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    await hapticLight();
    try {
      if (mode === 'login') await login(email, password);
      else await register(email, password, fullName);
      await hapticSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t.auth.error);
      await hapticError();
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (loading || googleLoading) return;
    setError('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      // Supabase redirects the browser to Google after returning the authorization URL.
    } catch {
      setError(googleText.error);
      await hapticError();
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '32px 24px' }}>
      <div style={{ marginBottom: 24 }}>
        <LanguageSwitcher />
      </div>
      <div style={{ textAlign: 'center', marginBottom: 40 }}>
        <div style={{ width: 64, height: 64, background: 'var(--forest)', borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', color: 'var(--parchment)', fontFamily: 'Fraunces, serif', fontSize: 22, fontWeight: 700 }}>
          Z
        </div>
        <h1 style={{ fontSize: '1.8rem', color: 'var(--forest)', marginBottom: 8 }}>{t.appName}</h1>
        <p style={{ color: 'var(--muted)' }}>{mode === 'login' ? t.auth.loginTitle : t.auth.registerTitle}</p>
      </div>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {mode === 'register' && (
          <input type="text" placeholder={t.auth.name} value={fullName} onChange={(e) => setFullName(e.target.value)} style={inputStyle} />
        )}
        <input type="email" placeholder={t.auth.email} value={email} onChange={(e) => setEmail(e.target.value)} required style={inputStyle} />
        <input type="password" placeholder={t.auth.password} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} style={inputStyle} />
        {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: '0.9rem', textAlign: 'center' }}>{error}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={loading || googleLoading} style={{ marginTop: 8 }}>
          {loading ? t.loading : mode === 'login' ? t.auth.login : t.auth.register}
        </button>
      </form>
      <button type="button" onClick={handleGoogleSignIn} disabled={loading || googleLoading}
        className="btn btn-block"
        style={{ marginTop: 14, background: 'var(--card)', color: 'var(--text)', border: '1.5px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
        <span aria-hidden="true" style={{ fontWeight: 800, color: '#4285F4', fontSize: '1.25rem' }}>G</span>
        <span>{googleLoading ? t.loading : googleText.button}</span>
      </button>
      <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }} disabled={loading || googleLoading}
        style={{ marginTop: 24, color: 'var(--forest)', fontWeight: 600, fontSize: '0.95rem', background: 'none', border: 'none' }}>
        {mode === 'login' ? t.auth.noAccount : t.auth.hasAccount}
      </button>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '14px 16px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontSize: '1rem', outline: 'none',
};
