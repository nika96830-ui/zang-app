import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { hapticLight, hapticSuccess, hapticError } from '../services/haptics';
import { useI18n } from '../i18n/I18nProvider';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { requestPasswordReset } from '../services/auth';

export function AuthPage() {
  const { login, register, sessionError } = useAuth();
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(() =>
    params.get('mode') === 'forgot' ? 'forgot' : params.get('mode') === 'register' ? 'register' : 'login',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [registrationPending, setRegistrationPending] = useState(false);
  const [resetRequested, setResetRequested] = useState(false);

  const goToMode = (nextMode: typeof mode) => {
    setMode(nextMode);
    setPassword('');
    setError(false);
    setRegistrationPending(false);
    setResetRequested(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(false);
    setRegistrationPending(false);
    setLoading(true);
    await hapticLight();
    try {
      if (mode === 'forgot') {
        await requestPasswordReset(email);
        setResetRequested(true);
      } else if (mode === 'login') await login(email, password);
      else {
        const result = await register(email, password, fullName);
        setRegistrationPending(!result.session);
      }
      await hapticSuccess();
    } catch {
      setError(true);
      await hapticError();
    } finally {
      setLoading(false);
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
        <p style={{ color: 'var(--muted)' }}>{mode === 'forgot' ? t.authRecovery.title : mode === 'login' ? t.auth.loginTitle : t.auth.registerTitle}</p>
      </div>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {mode === 'register' && (
          <input type="text" placeholder={t.auth.name} value={fullName} onChange={(e) => setFullName(e.target.value)} style={inputStyle} />
        )}
        <input type="email" name="email" autoComplete={mode === 'forgot' ? 'email' : 'username'} autoCapitalize="none" spellCheck={false}
          aria-label={t.auth.email} placeholder={t.auth.email} value={email} onChange={(e) => { setEmail(e.target.value); setRegistrationPending(false); setResetRequested(false); }} required style={inputStyle} />
        {mode !== 'forgot' && <input type="password" name="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          aria-label={t.auth.password} placeholder={t.auth.password} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'login' ? 1 : 8} style={inputStyle} />}
        {(error || sessionError) && <p role="alert" style={{ color: 'var(--danger)', fontSize: '0.9rem', textAlign: 'center' }}>{mode === 'forgot' ? t.authRecovery.sendError : t.auth.error}</p>}
        {registrationPending && <p role="status">{t.auth.confirmEmail}</p>}
        {resetRequested && <p role="status">{t.authRecovery.sent}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={loading || resetRequested || registrationPending} style={{ marginTop: 8 }}>
          {loading ? t.loading : mode === 'forgot' ? t.authRecovery.send : mode === 'login' ? t.auth.login : t.auth.register}
        </button>
      </form>
      {registrationPending && <button type="button" className="btn btn-secondary btn-block" onClick={() => goToMode('login')} style={{ marginTop: 12 }}>
        {t.auth.login}
      </button>}
      {mode === 'login' && <button type="button" disabled={loading} onClick={() => goToMode('forgot')} style={{ ...linkStyle, marginTop: 12, minHeight: 44 }}>
        {t.authRecovery.forgot}
      </button>}
      {!registrationPending && <button type="button" disabled={loading} onClick={() => goToMode(mode === 'login' ? 'register' : 'login')} style={linkStyle}>
        {mode === 'forgot' ? t.authRecovery.back : mode === 'login' ? t.auth.noAccount : t.auth.hasAccount}
      </button>}
    </div>
  );
}

export const inputStyle: React.CSSProperties = {
  width: '100%', padding: '14px 16px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontSize: '1rem', outline: 'none',
};

const linkStyle: React.CSSProperties = {
  marginTop: 24, color: 'var(--forest)', fontWeight: 600, fontSize: '0.95rem', background: 'none', border: 'none',
};
