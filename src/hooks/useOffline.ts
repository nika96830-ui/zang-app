import { useState, useEffect, useCallback, useRef } from 'react';
import type { Meeting } from '../types';
import { useAuth } from './useAuth';
import { fetchMeetings, toggleTaskRemote } from '../services/meetings';

export function useOffline() {
  const { user, isPasswordRecovery } = useAuth();
  const owner = isPasswordRecovery ? null : user?.id ?? null;
  const active = useRef({ owner, generation: 0 });
  if (active.current.owner !== owner) active.current = { owner, generation: active.current.generation + 1 };
  const generation = active.current.generation;
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [data, setData] = useState<{ generation: number; rows: Meeting[] }>({ generation: -1, rows: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef(0);
  const pendingTasks = useRef(new Set<string>());
  const pollPending = useRef(false);
  const meetings = data.generation === generation ? data.rows : [];
  const hasPending = meetings.some(m => m.status === 'processing' || m.status === 'recording');

  const refresh = useCallback(async () => {
    if (!owner || active.current.generation !== generation || !navigator.onLine) return;
    const id = ++request.current;
    setLoading(true);
    try {
      const rows = await fetchMeetings(owner);
      if (active.current.generation !== generation || request.current !== id) return;
      setData({ generation, rows });
      setError(false);
    } catch {
      if (active.current.generation === generation && request.current === id) setError(true);
    } finally {
      if (active.current.generation === generation && request.current === id) setLoading(false);
    }
  }, [owner, generation]);

  useEffect(() => {
    // Confidential meeting content is never persisted to browser storage.
    try {
      Object.keys(localStorage).filter(k => k === 'zang-meetings-cache' || k.startsWith('zang-meetings-cache:'))
        .forEach(k => localStorage.removeItem(k));
    } catch { /* optional cleanup; never load the legacy cache */ }
    setData({ generation, rows: [] });
    setError(false);
    setLoading(false);
    if (owner) void refresh();
    return () => { ++request.current; };
  }, [owner, generation, refresh]);

  useEffect(() => {
    const online = () => { setIsOnline(true); void refresh(); };
    const offline = () => setIsOnline(false);
    const visible = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [refresh]);

  useEffect(() => {
    if (!owner || !hasPending || !isOnline) return;
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || pollPending.current) return;
      pollPending.current = true;
      try { await refresh(); } finally { pollPending.current = false; }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [owner, hasPending, isOnline, refresh]);

  const toggleTask = async (meetingId: string, taskId: string) => {
    const task = meetings.find(m => m.id === meetingId)?.tasks.find(t => t.id === taskId);
    const key = `${generation}:${taskId}`;
    if (!owner || !task || pendingTasks.current.has(key)) return;
    if (!navigator.onLine) { setError(true); return; }
    pendingTasks.current.add(key);
    try {
      await toggleTaskRemote(taskId, !task.done, owner);
      if (active.current.generation !== generation) return;
      await refresh();
    } catch {
      if (active.current.generation === generation) setError(true);
    } finally { pendingTasks.current.delete(key); }
  };
  return { isOnline, meetings, loading, error, refresh, toggleTask };
}
