import { downloadMeetingTasks } from './meetingExport';
import type { Locale } from '../i18n/types';

export type ExportResult = { success: boolean; message: string; content?: string };
async function exportTasks(format: 'csv' | 'markdown', meetingId: string, locale: Locale): Promise<ExportResult> {
  try {
    await downloadMeetingTasks(meetingId, locale, format);
    return { success: true, message: 'EXPORTED' };
  } catch {
    return { success: false, message: 'EXPORT_FAILED' };
  }
}
export function exportToNotion(meetingId: string, locale: Locale) {
  return exportTasks('csv', meetingId, locale);
}
export function exportToTrello(meetingId: string, locale: Locale) {
  return exportTasks('markdown', meetingId, locale);
}
