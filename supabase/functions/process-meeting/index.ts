import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const { meetingId, audioPath, language = 'ru' } = await req.json();
    if (!meetingId) throw new Error('meetingId is required');
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const openAiApiKey = Deno.env.get('OPENAI_API_KEY');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    if (!openAiApiKey) throw new Error('OPENAI_API_KEY is not set on the server');

    const authHeader = req.headers.get('Authorization') || '';
    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const { data: meeting, error: meetingError } = await supabase.from('meetings').select('id, user_id, audio_path').eq('id', meetingId).eq('user_id', user.id).single();
    if (meetingError || !meeting) throw new Error('Meeting not found');
    const path = audioPath || meeting.audio_path;
    if (!path) throw new Error('audioPath is missing');

    const { data: fileData, error: downloadError } = await supabase.storage.from('recordings').download(path);
    if (downloadError || !fileData) throw new Error('Download failed');

    const whisperLang = ['ru', 'en', 'tr', 'az'].includes(language) ? language : 'ru';
    const formData = new FormData();
    formData.append('file', new File([fileData], 'audio.webm', { type: 'audio/webm' }));
    formData.append('model', 'whisper-1');
    formData.append('language', whisperLang);

    const whisperRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST', headers: { Authorization: 'Bearer ' + openAiApiKey }, body: formData,
    });
    const whisperJson = await whisperRes.json();
    if (!whisperRes.ok) throw new Error(whisperJson.error?.message || 'Whisper failed');
    const transcript = whisperJson.text as string;

    const gptRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + openAiApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'You are a meeting assistant. Return JSON only: {"summary":"...","tasks":[{"title":"...","assignee":null,"due_date":null}]}' },
          { role: 'user', content: transcript },
        ],
        response_format: { type: 'json_object' },
      }),
    });
    const gptJson = await gptRes.json();
    if (!gptRes.ok) throw new Error(gptJson.error?.message || 'GPT failed');
    const analysis = JSON.parse(gptJson.choices[0].message.content);

    await supabase.from('meetings').update({ transcript, summary: analysis.summary, status: 'completed', updated_at: new Date().toISOString() }).eq('id', meetingId);
    if (analysis.tasks?.length) {
      await supabase.from('tasks').insert(analysis.tasks.map((t: any) => ({
        meeting_id: meetingId, user_id: user.id, title: t.title, assignee: t.assignee || null, due_date: t.due_date || null,
      })));
    }
    const { data: updated } = await supabase.from('meetings').select('*').eq('id', meetingId).single();
    const { data: tasks } = await supabase.from('tasks').select('*').eq('meeting_id', meetingId);
    return new Response(JSON.stringify({ success: true, meeting: updated, tasks: tasks || [] }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
