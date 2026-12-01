import { useEffect, useRef, useState } from 'react';
import type { Meeting } from '../types';
import { fetchMeetings, toggleTaskRemote } from '../services/meetings';

const LEGACY_CACHE_KEY = 'zang-meetings-cache';

// App keys the authenticated view by user ID. A session change starts with a
// fresh component instance, even while a previous request is still in flight.
export function useOffline(userId: string) {
  const cacheKey = LEGACY_CACHE_KEY + ':' + userId;
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [syncError, setSyncError] = useState<'load' | 'save' | null>(null);
  const [meetings, setMeetings] = useState<Meeting[]>(() => {
    try {
      localStorage.removeItem(LEGACY_CACHE_KEY);
      const stored = JSON.parse(localStorage.getItem(cacheKey) ?? '[]');
      return Array.isArray(stored) ? stored : [];
    } catch {
      return [];
    }
  });
  const pendingTasks = useRef(new Set<string>());

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => {
    if (!isOnline) return;
    let active = true;
    fetchMeetings(userId).then((rows) => {
      if (!active) return;
      setMeetings(rows);
      setSyncError(null);
    }).catch(() => {
      if (active) setSyncError('load');
    });
    return () => { active = false; };
  }, [isOnline, userId]);

  useEffect(() => {
    try { localStorage.setItem(cacheKey, JSON.stringify(meetings)); } catch {}
  }, [cacheKey, meetings]);

  const addMeeting = (meeting: Meeting) => {
    setMeetings((previous) => [meeting, ...previous.filter(({ id }) => id !== meeting.id)]);
  };

  const toggleTask = async (meetingId: string, taskId: string) => {
    const task = meetings.find(({ id }) => id === meetingId)?.tasks.find(({ id }) => id === taskId);
    if (!task || pendingTasks.current.has(taskId)) return;
    pendingTasks.current.add(taskId);
    try {
      await toggleTaskRemote(userId, meetingId, taskId, !task.done);
      setMeetings((previous) => previous.map((meeting) => meeting.id === meetingId ? {
        ...meeting, tasks: meeting.tasks.map((item) => item.id === taskId ? { ...item, done: !task.done } : item),
      } : meeting));
      setSyncError(null);
    } catch {
      setSyncError('save');
    } finally {
      pendingTasks.current.delete(taskId);
    }
  };

  return { isOnline, meetings, addMeeting, toggleTask, syncError };
}
