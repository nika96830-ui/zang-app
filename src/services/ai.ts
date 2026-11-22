import { supabase } from '../lib/supabase';
import { mapMeeting } from '../lib/mapMeeting';
import type { Meeting } from '../types';

export type ProcessResult = { meeting: Meeting };

export class UsageLimitError extends Error {
  constructor(
    public code: 'MONTHLY_MEETING_LIMIT_REACHED' | 'MONTHLY_AUDIO_LIMIT_REACHED',
    public resetAt?: string,
  ) {
    super(code);
    this.name = 'UsageLimitError';
  }
}

export async function processRecording(
  audioBlob: Blob,
  title = 'New meeting',
  language = 'az'
): Promise<ProcessResult> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error('AUTH_REQUIRED');

  if (audioBlob.size > 25 * 1024 * 1024) throw new Error('AUDIO_TOO_LARGE');
  const mime = (audioBlob.type || 'audio/webm').split(';')[0].toLowerCase();
  const formats: Record<string,string> = { 'audio/webm':'webm','audio/mp4':'m4a','audio/aac':'aac','audio/ogg':'ogg','audio/wav':'wav','audio/x-wav':'wav','audio/mpeg':'mp3' };
  const extension = formats[mime];
  if (!extension) throw new Error('UNSUPPORTED_AUDIO_TYPE');
  const audioPath = `${user.id}/${Date.now()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from('recordings')
    .upload(audioPath, audioBlob, { contentType: mime, upsert: false });
  if (uploadError) throw new Error('UPLOAD_FAILED');

  const { data: meetingRow, error: insertError } = await supabase
    .from('meetings')
    .insert({ user_id: user.id, title, status: 'processing', audio_path: audioPath })
    .select()
    .single();
  if (insertError) throw new Error('SAVE_FAILED');

  const { data, error } = await supabase.functions.invoke('process-meeting', {
    body: { meetingId: meetingRow.id, language },
  });

  if (error || data?.error) {
    await supabase.from('meetings').update({ status: 'failed' }).eq('id', meetingRow.id);
    let errorCode = data?.code;
    let resetAt = data?.resetAt;
    const response = (error as { context?: Response } | null)?.context;
    if (response && typeof response.clone === 'function') {
      const payload = await response.clone().json().catch(() => null);
      errorCode ||= payload?.code;
      resetAt ||= payload?.resetAt;
    }
    if (errorCode === 'MONTHLY_MEETING_LIMIT_REACHED' || errorCode === 'MONTHLY_AUDIO_LIMIT_REACHED') {
      throw new UsageLimitError(errorCode, resetAt);
    }
    if (errorCode === 'AUDIO_DURATION_UNAVAILABLE') throw new Error('AUDIO_DURATION_UNAVAILABLE');
    throw new Error('PROCESS_FAILED');
  }

  return { meeting: mapMeeting(data?.meeting ?? meetingRow, data?.tasks || []) };
}
