import { supabase } from '../lib/supabase';
import { createMeetingZip, createTasksCsv, type SavedMeeting, type SavedTask } from '../lib/meetingZip';
import type { Locale } from '../i18n/types';

// Read the owned meeting and task rows from the server, not from a client cache.
async function readSavedMeeting(meetingId: string): Promise<{ snapshot: SavedMeeting; owner: string }> {
  if (!navigator.onLine) throw new Error('EXPORT_REQUIRES_NETWORK');
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('AUTH_REQUIRED');
  const { data, error } = await supabase.from('meetings')
    .select('id,user_id,title,status,created_at,updated_at,transcript,summary')
    .eq('id', meetingId).eq('user_id', user.id)
    .single();
  if (error || !data || data.user_id !== user.id || data.id !== meetingId) throw new Error('EXPORT_FAILED');
  if (data.status !== 'ready' && data.status !== 'completed') throw new Error('MEETING_NOT_READY');
  type Row = SavedTask & { user_id: string; meeting_id: string };
  const { data: tasks, error: taskError, count } = await supabase.from('tasks')
    .select('id,meeting_id,user_id,title,assignee,due_date,completed', { count: 'exact' })
    .eq('meeting_id', meetingId).eq('user_id', user.id).order('id');
  if (taskError || !Array.isArray(tasks) || tasks.some((task: Row) => task.user_id !== user.id || task.meeting_id !== meetingId)) throw new Error('EXPORT_FAILED');
  // Fail closed if the Data API truncates the result or cannot report the exact count.
  if (!Number.isSafeInteger(count) || count !== tasks.length) throw new Error('EXPORT_INCOMPLETE');
  // Refuse an export if the meeting changed or was deleted while tasks were being read.
  const { data: confirmed, error: confirmError } = await supabase.from('meetings')
    .select('id,user_id,status,updated_at').eq('id', meetingId).eq('user_id', user.id).single();
  if (confirmError || !confirmed || confirmed.status !== data.status || confirmed.updated_at !== data.updated_at) throw new Error('EXPORT_CHANGED');
  return { owner: user.id, snapshot: {
    id: data.id, title: data.title, created_at: data.created_at, updated_at: data.updated_at,
    transcript: data.transcript, summary: data.summary,
    tasks: tasks.map((task: Row) => ({ title: task.title, assignee: task.assignee, due_date: task.due_date, completed: task.completed })),
  } };
}
async function download(blob: Blob, filename: string, owner: string): Promise<void> {
  // Recheck identity after all asynchronous reads; do not download after account change.
  const { data: { user: current }, error: currentError } = await supabase.auth.getUser();
  if (currentError || current?.id !== owner) throw new Error('AUTH_REQUIRED');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  try { a.click(); } finally {
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
export async function downloadMeetingZip(meetingId: string, locale: Locale): Promise<void> {
  const { snapshot, owner } = await readSavedMeeting(meetingId);
  const bytes = createMeetingZip(snapshot, locale);
  await download(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' }), `ZANG-meeting-${snapshot.id}.zip`, owner);
}
// Preserve CSV and Markdown exports, using the same owner-checked saved snapshot.
export async function downloadMeetingTasks(meetingId: string, locale: Locale, format: 'csv' | 'markdown'): Promise<void> {
  const { snapshot, owner } = await readSavedMeeting(meetingId);
  if (!snapshot.tasks.length) throw new Error('NO_TASKS');
  const escapeMarkdown = (value: unknown) => String(value ?? '').replace(/\r?\n/g, ' ').replace(/[\\`*_{}\[\]()#+.!<>|&]/g, '\\$&').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const content = format === 'csv' ? createTasksCsv(snapshot.tasks, locale) :
    `# ${escapeMarkdown(snapshot.title)}\n\n` + snapshot.tasks.map(t => `- [${t.completed ? 'x' : ' '}] ${escapeMarkdown(t.title)}${t.assignee ? ` (@${escapeMarkdown(t.assignee)})` : ''}${t.due_date ? ` — ${escapeMarkdown(t.due_date)}` : ''}`).join('\n') + '\n';
  await download(new Blob([content], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8' }), format === 'csv' ? 'zang-tasks.csv' : 'zang-tasks.md', owner);
}

export async function prepareMeetingAudioDownload(meetingId: string, expectedOwner: string): Promise<string> {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || user?.id !== expectedOwner) throw new Error('AUTH_REQUIRED');

  const { data: meeting, error } = await supabase.from('meetings')
    .select('audio_path').eq('id', meetingId).eq('user_id', user.id).single();
  const path = meeting?.audio_path;
  if (error || typeof path !== 'string' || !path.startsWith(user.id + '/')) throw new Error('AUDIO_UNAVAILABLE');
  const originalExtension = path.split('.').pop()?.toLowerCase() ?? '';
  const extension = /^(webm|m4a|mp4|mp3|wav|aac|ogg)$/.test(originalExtension) ? originalExtension : 'bin';
  const { data, error: downloadError } = await supabase.storage.from('recordings')
    .createSignedUrl(path, 120, { download: 'ZANG-audio.' + extension });
  if (downloadError || !data?.signedUrl) throw new Error('AUDIO_UNAVAILABLE');

  const { data: { user: current }, error: currentError } = await supabase.auth.getUser();
  if (currentError || current?.id !== user.id) throw new Error('AUTH_REQUIRED');
  return data.signedUrl;
}
