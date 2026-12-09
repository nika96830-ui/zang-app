import type { Meeting, MeetingStatus, Task } from '../types';

export function mapStatus(status?: string): MeetingStatus {
  if (status === 'processing' || status === 'recording') return status;
  if (status === 'ready' || status === 'completed') return 'ready';
  return 'failed';
}

export function mapTask(row: any): Task {
  return {
    id: row.id,
    title: row.title || '',
    assignee: row.assignee || '',
    deadline: row.due_date || row.deadline || '',
    done: Boolean(row.completed ?? row.done),
  };
}

export function mapMeeting(row: any, tasks: any[] = []): Meeting {
  const transcript = typeof row.transcript === 'string'
    ? row.transcript.split('\n').filter(Boolean).map((text: string) => ({
        speaker: 'Speaker',
        text,
        time: '', // Plain-text transcripts have no verified speaker timestamps.
      }))
    : row.transcript || [];

  return {
    id: row.id,
    title: row.title || '',
    date: row.created_at || new Date().toISOString(),
    duration: row.duration || '',
    status: mapStatus(row.status),
    hasRecording: typeof row.audio_path === 'string' && row.audio_path.length > 0,
    participants: row.participants || [],
    summary: row.summary || '',
    tasks: (tasks.length ? tasks : row.tasks || []).map(mapTask),
    transcript,
  };
}
