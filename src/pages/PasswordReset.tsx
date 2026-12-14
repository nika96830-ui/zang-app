import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { useI18n } from '../i18n/I18nProvider';
import { saveRecoveredPassword } from '../services/auth';
import { inputStyle } from './Auth';

export function PasswordResetPage({ hasRecoverySession, onExit }: {
  hasRecoverySession: boolean;
  onExit: () => void;
}) {
  const { t } = useI18n();
  const m = t.authRecovery;
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasRecoverySession || pending) return;
    setError('');
    if (password !== confirm) { setError(m.mismatch); return; }
    setPending(true);
    try {
      await saveRecoveredPassword(password);
      setPassword('');
      setConfirm('');
      setSaved(true);
    } catch {
      setError(m.saveError);
    } finally {
      setPending(false);
    }
  };

  return (
    <section style={{ padding: '32px 24px', display: 'grid', gap: 20 }}>
      <LanguageSwitcher />
      <h1>{m.newTitle}</h1>
      {saved ? (
        <>
          <p role="status">{m.saved}</p>
          <Link className="btn btn-primary btn-block" to="/" replace onClick={onExit}>{m.continue}</Link>
        </>
      ) : !hasRecoverySession ? (
        <>
          <p role="status">{m.invalidLink}</p>
          <Link className="btn btn-primary btn-block" to="/auth?mode=forgot" replace onClick={onExit}>{m.requestAgain}</Link>
        </>
      ) : (
        <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
          <p id="password-reset-hint">{m.minLength}</p>
          <label htmlFor="new-password">{m.newPassword}</label>
          <input id="new-password" type="password" autoComplete="new-password" value={password}
            onChange={e => setPassword(e.target.value)} minLength={8} required aria-describedby="password-reset-hint" style={inputStyle} />
          <label htmlFor="confirm-password">{m.confirmPassword}</label>
          <input id="confirm-password" type="password" autoComplete="new-password" value={confirm}
            onChange={e => setConfirm(e.target.value)} minLength={8} required style={inputStyle} />
          {error && <p role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
          <button type="submit" className="btn btn-primary btn-block" disabled={pending}>{pending ? t.loading : m.save}</button>
        </form>
      )}
    </section>
  );
}
