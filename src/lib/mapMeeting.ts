import type { Meeting, MeetingStatus, Task } from '../types';

export function mapStatus(status?: string): MeetingStatus {
  if (status === 'processing' || status === 'recording') return status;
  return 'ready';
}

export function mapTask(row: any): Task {
  return {
    id: row.id,
    title: row.title,
    assignee: row.assignee || '',
    deadline: row.due_date || row.deadline,
    done: Boolean(row.completed ?? row.done),
  };
}

export function mapMeeting(row: any, tasks: any[] = []): Meeting {
  const transcript = typeof row.transcript === 'string'
    ? row.transcript.split('\n').filter(Boolean).map((text: string, i: number) => ({
        speaker: 'Speaker',
        text,
        time: `00:${String(Math.min(i * 5, 59)).padStart(2, '0')}`,
      }))
    : row.transcript || [];
  return {
    id: row.id,
    title: row.title,
    date: row.created_at || new Date().toISOString(),
    duration: row.duration || '',
    status: mapStatus(row.status),
    participants: row.participants || [],
    summary: row.summary || '',
    tasks: (tasks.length ? tasks : row.tasks || []).map(mapTask),
    transcript,
  };
}
