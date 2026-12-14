import { createContext, createElement, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import {
  getSession, onAuthStateChange, signIn, signUp, signOut,
} from '../services/auth';

function useAuthState() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [recoveryUserId, setRecoveryUserId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let authEventReceived = false;
    const subscription = onAuthStateChange((event, nextSession) => {
      if (!active) return;
      authEventReceived = true;
      if (event === 'PASSWORD_RECOVERY' && nextSession?.user) setRecoveryUserId(nextSession.user.id);
      if (!nextSession) setRecoveryUserId(null);
      if (event === 'SIGNED_OUT') {
        setRecoveryUserId(null);
        try {
          Object.keys(localStorage)
            .filter((key) => key.startsWith('zang-meetings-cache'))
            .forEach((key) => localStorage.removeItem(key));
        } catch {
          // The cache is optional; logout must still work when storage is blocked.
        }
      }
      setSession(nextSession);
      setSessionError(false);
      setLoading(false);
    });
    getSession().then((nextSession) => {
      if (active && !authEventReceived) {
        setSession(nextSession);
        setLoading(false);
      }
    }).catch(() => {
      if (active && !authEventReceived) {
        setSessionError(true);
        setLoading(false);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const login = useCallback((email: string, password: string) => signIn(email, password), []);
  const register = useCallback((email: string, password: string, fullName?: string) => signUp(email, password, fullName), []);
  const logout = useCallback(() => signOut(), []);
  return {
    user: session?.user ?? null as User | null,
    session,
    loading,
    sessionError,
    isAuthenticated: !!session?.user,
    isPasswordRecovery: !!session?.user && recoveryUserId === session.user.id,
    finishPasswordRecovery: () => setRecoveryUserId(null),
    login,
    register,
    logout,
  };
}

const AuthContext = createContext<ReturnType<typeof useAuthState> | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  return createElement(AuthContext.Provider, { value: useAuthState() }, children);
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside AuthProvider');
  return auth;
}
