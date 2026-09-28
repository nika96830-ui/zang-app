import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    if (!req.headers.get('Authorization')) {
      return new Response(JSON.stringify({ success: false, message: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const body = await req.json();
    const tasks = body.tasks || [];
    const format = body.format || 'csv';
    let content = '';
    if (format === 'csv') {
      content = 'Task,Assignee,Deadline\n' + tasks.map((t: any) => `"${t.title || ''}","${t.assignee || ''}","${t.deadline || t.due_date || ''}"`).join('\n');
    } else {
      content = tasks.map((t: any) => `- [ ] ${t.title || ''}${t.assignee ? ' (@' + t.assignee + ')' : ''}`).join('\n');
    }
    return new Response(JSON.stringify({ success: true, content }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err: any) {
    return new Response(JSON.stringify({ success: false, message: err.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
