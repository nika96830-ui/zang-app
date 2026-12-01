import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsFor } from '../_shared/cors.js';

function csvCell(value: string | null) {
  const text = value ?? '';
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

serve(async (request) => {
  const cors = corsFor(request, Deno.env.get('ALLOWED_ORIGIN'));
  const json = (body: object, status = 200) => Response.json(body, { status, headers: cors.headers });
  if (!cors.allowed) return json({ success: false }, 403);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors.headers });
  if (request.method !== 'POST') return json({ success: false }, 405);
  const token = request.headers.get('Authorization');
  if (!token || !/^Bearer\s+\S+$/i.test(token)) return json({ success: false }, 401);

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const keyMap = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
    const key = keyMap ? JSON.parse(keyMap).default : Deno.env.get('SUPABASE_ANON_KEY');
    if (!url || !key) return json({ success: false }, 503);
    const db = createClient(url, key, { global: { headers: { Authorization: token } } });
    const { data: { user }, error: authError } = await db.auth.getUser();
    if (authError || !user) return json({ success: false }, 401);

    const body = await request.json().catch(() => null);
    if (typeof body?.meetingId !== 'string') return json({ success: false }, 400);
    const { data: meeting, error: meetingError } = await db.from('meetings').select('title')
      .eq('id', body.meetingId).eq('user_id', user.id).maybeSingle();
    if (meetingError) throw meetingError;
    if (!meeting) return json({ success: false }, 404);
    const { data: tasks, error } = await db.from('tasks').select('title, assignee, due_date, completed')
      .eq('meeting_id', body.meetingId).eq('user_id', user.id).order('created_at');
    if (error) throw error;
    if (!tasks?.length) return json({ success: false }, 400);

    const format = body.format === 'markdown' ? 'markdown' : 'csv';
    const content = format === 'markdown'
      ? '# ' + meeting.title + '\n\n' + tasks.map((task) =>
          '- [' + (task.completed ? 'x' : ' ') + '] ' + task.title +
          (task.assignee ? ' (@' + task.assignee + ')' : '') +
          (task.due_date ? ' — ' + task.due_date : '')).join('\n')
      : 'Task,Assignee,Deadline,Done\r\n' + tasks.map((task) =>
          [task.title, task.assignee, task.due_date, task.completed ? 'yes' : 'no'].map(csvCell).join(',')).join('\r\n');
    return json({ success: true, content, format });
  } catch {
    return json({ success: false }, 500);
  }
});
