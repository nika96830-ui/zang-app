import { supabase } from '../lib/supabase';
import { mapMeeting } from '../lib/mapMeeting';
import type { Meeting } from '../types';

export async function fetchMeetings(userId: string): Promise<Meeting[]> {
  const { data: rows, error } = await supabase
    .from('meetings')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  if (!rows?.length) return [];

  const ids = rows.map((r) => r.id);
  const { data: taskRows, error: taskError } = await supabase
    .from('tasks')
    .select('*')
    .eq('user_id', userId)
    .in('meeting_id', ids);
  if (taskError) throw taskError;

  const byMeeting = new Map<string, any[]>();
  (taskRows || []).forEach((task) => {
    const list = byMeeting.get(task.meeting_id) || [];
    list.push(task);
    byMeeting.set(task.meeting_id, list);
  });

  return rows.map((row) => mapMeeting(row, byMeeting.get(row.id) || []));
}

export async function toggleTaskRemote(userId: string, meetingId: string, taskId: string, done: boolean) {
  const { error } = await supabase.from('tasks').update({ completed: done })
    .eq('user_id', userId).eq('meeting_id', meetingId).eq('id', taskId)
    .select('id').single();
  if (error) throw error;
}
