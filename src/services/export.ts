import { supabase } from '../lib/supabase';

export type ExportResult = { success: boolean; message: string; content?: string };

export async function exportToNotion(meetingId: string) {
  return exportTasks('csv', meetingId);
}
export async function exportToTrello(meetingId: string) {
  return exportTasks('markdown', meetingId);
}

async function exportTasks(format: 'csv' | 'markdown', meetingId: string): Promise<ExportResult> {
  const { data, error } = await supabase.functions.invoke('export-tasks', {
    body: { format, meetingId },
  });
  if (error || !data?.success) return { success: false, message: 'EXPORT_FAILED' };
  if (data.content) {
    const blob = new Blob([data.content], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = format === 'csv' ? 'zang-tasks.csv' : 'zang-tasks.md';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return data as ExportResult;
}
