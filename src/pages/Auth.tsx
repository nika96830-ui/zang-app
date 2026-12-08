import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { hapticLight, hapticSuccess, hapticError } from '../services/haptics';
import { useI18n } from '../i18n/I18nProvider';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export function AuthPage({ initialMode = 'login' }: { initialMode?: AuthMode }) {
  const { login, register, sendPasswordReset, changePassword, logout, sessionError } = useAuth();
  const { t } = useI18n();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<keyof typeof t.auth | ''>('');
  const [notice, setNotice] = useState<keyof typeof t.auth | ''>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => setMode(initialMode), [initialMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    await hapticLight();
    try {
      if (mode === 'login') await login(email, password);
      else if (mode === 'register') {
        const result = await register(email, password, fullName);
        if (!result.session) setNotice('confirmEmail');
      } else if (mode === 'forgot') {
        await sendPasswordReset(email);
        setNotice('resetSent');
      } else {
        if (password.length < 8) { setError('passwordTooShort'); return; }
        if (password !== confirmPassword) { setError('passwordMismatch'); return; }
        await changePassword(password);
        window.history.replaceState(null, '', window.location.pathname);
        await logout();
        setPassword('');
        setConfirmPassword('');
        setMode('login');
        setNotice('passwordUpdated');
      }
      await hapticSuccess();
    } catch {
      setError('error');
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
        <p style={{ color: 'var(--muted)' }}>
          {mode === 'login' ? t.auth.loginTitle : mode === 'register' ? t.auth.registerTitle : mode === 'forgot' ? t.auth.resetTitle : t.auth.newPasswordTitle}
        </p>
      </div>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {mode === 'register' && (
          <input type="text" aria-label={t.auth.name} autoComplete="name" placeholder={t.auth.name} value={fullName} onChange={(e) => setFullName(e.target.value)} style={inputStyle} />
        )}
        {mode !== 'reset' && <input type="email" aria-label={t.auth.email} autoComplete="email" placeholder={t.auth.email} value={email} onChange={(e) => setEmail(e.target.value)} required style={inputStyle} />}
        {(mode === 'login' || mode === 'register' || mode === 'reset') && (
          <input type="password" aria-label={mode === 'reset' ? t.auth.newPassword : t.auth.password} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder={mode === 'reset' ? t.auth.newPassword : t.auth.password} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'login' ? 1 : 8} style={inputStyle} />
        )}
        {mode === 'reset' && (
          <input type="password" aria-label={t.auth.confirmPassword} autoComplete="new-password" placeholder={t.auth.confirmPassword} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} style={inputStyle} />
        )}
        {(error || sessionError) && <p role="alert" style={{ color: 'var(--danger)', fontSize: '0.9rem', textAlign: 'center' }}>{error ? t.auth[error] : t.errors.auth}</p>}
        {notice && <p role="status" style={{ color: 'var(--forest)', fontSize: '0.9rem', textAlign: 'center' }}>{t.auth[notice]}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={loading} style={{ marginTop: 8 }}>
          {loading ? t.loading : mode === 'login' ? t.auth.login : mode === 'register' ? t.auth.register : mode === 'forgot' ? t.auth.sendReset : t.auth.savePassword}
        </button>
      </form>
      {mode === 'login' && <button disabled={loading} onClick={() => { setMode('forgot'); setPassword(''); setError(''); setNotice(''); }} style={linkStyle}>{t.auth.forgotPassword}</button>}
      {(mode === 'login' || mode === 'register') && (
        <button disabled={loading} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setPassword(''); setError(''); setNotice(''); }} style={linkStyle}>
          {mode === 'login' ? t.auth.noAccount : t.auth.hasAccount}
        </button>
      )}
      {(mode === 'forgot' || mode === 'reset') && (
        <button disabled={loading} onClick={async () => {
          if (mode === 'reset') {
            try {
              await logout();
              window.history.replaceState(null, '', window.location.pathname);
            } catch {
              setError('error');
              return;
            }
          }
          setMode('login');
          setPassword('');
          setConfirmPassword('');
          setError('');
          setNotice('');
        }} style={linkStyle}>{t.auth.backToLogin}</button>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '14px 16px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontSize: '1rem', outline: 'none',
};

const linkStyle: React.CSSProperties = {
  marginTop: 24, color: 'var(--forest)', fontWeight: 600, fontSize: '0.95rem', background: 'none', border: 'none',
};
