import { supabase } from '../lib/supabase';
import type { User, Session } from '@supabase/supabase-js';

export async function signUp(email: string, password: string, fullName?: string) {
  const { data, error } = await supabase.auth.signUp({
    email, password, options: {
      data: { full_name: fullName || '' },
      emailRedirectTo: window.location.origin,
    },
  });
  if (error) throw error;
  return data;
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export const PASSWORD_RESET_PATH = '/auth/reset-password';

export async function requestPasswordReset(email: string) {
  const redirectTo = new URL(PASSWORD_RESET_PATH, window.location.origin).href;
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
  // Keep the result identical for existing and unknown addresses.
  if (error && error.code !== 'user_not_found') throw error;
}

export async function saveRecoveredPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function getSession(): Promise<Session | null> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function getCurrentUser(): Promise<User | null> {
  const { data } = await supabase.auth.getUser();
  return data.user;
}

export function onAuthStateChange(callback: (event: string, session: Session | null) => void) {
  const { data } = supabase.auth.onAuthStateChange(callback);
  return data.subscription;
}

export async function savePushToken(token: string) {
  const user = await getCurrentUser();
  if (!user) return;
  await supabase.from('profiles').upsert({
    id: user.id, push_token: token, updated_at: new Date().toISOString(),
  });
}
