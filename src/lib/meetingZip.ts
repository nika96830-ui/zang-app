// ZANG: dependency-free, stored ZIP for a bounded set of UTF-8 text files.
// ZIP32 only; callers must not pass arbitrary paths.
const encoder = new TextEncoder();
const MAX_BYTES = 32 * 1024 * 1024;
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  return crc >>> 0;
});
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
export function createTextZip(files: Record<string, string>): Uint8Array {
  const entries = Object.entries(files).map(([name, value]) => {
    if (!/^[a-z0-9_-]+\.(txt|csv|md|json)$/.test(name)) throw new Error('INVALID_ZIP_FILENAME');
    const bytes = encoder.encode(value);
    return { name: encoder.encode(name), bytes, crc: crc32(bytes), offset: 0 };
  });
  if (!entries.length || entries.length > 64) throw new Error('INVALID_ZIP_FILE_COUNT');
  const localSize = entries.reduce((n, e) => n + 30 + e.name.length + e.bytes.length, 0);
  const centralSize = entries.reduce((n, e) => n + 46 + e.name.length, 0);
  const total = localSize + centralSize + 22;
  if (total > MAX_BYTES) throw new Error('ZIP_TOO_LARGE');
  const output = new Uint8Array(total);
  const view = new DataView(output.buffer);
  const u16 = (p: number, v: number) => view.setUint16(p, v, true);
  const u32 = (p: number, v: number) => view.setUint32(p, v, true);
  let p = 0;
  for (const e of entries) {
    e.offset = p;
    u32(p, 0x04034b50); u16(p+4, 20); u16(p+6, 0x800); u16(p+12, 33);
    u32(p+14, e.crc); u32(p+18, e.bytes.length); u32(p+22, e.bytes.length); u16(p+26, e.name.length);
    output.set(e.name, p+30); output.set(e.bytes, p+30+e.name.length);
    p += 30 + e.name.length + e.bytes.length;
  }
  for (const e of entries) {
    u32(p, 0x02014b50); u16(p+4, 20); u16(p+6, 20); u16(p+8, 0x800); u16(p+14, 33);
    u32(p+16, e.crc); u32(p+20, e.bytes.length); u32(p+24, e.bytes.length); u16(p+28, e.name.length); u32(p+42, e.offset);
    output.set(e.name, p+46); p += 46 + e.name.length;
  }
  u32(p, 0x06054b50); u16(p+8, entries.length); u16(p+10, entries.length); u32(p+12, centralSize); u32(p+16, localSize);
  return output;
}
// Quote every field, escape quotes and neutralize common formula prefixes (including leading whitespace).
export function csvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
export interface SavedTask { title: string; assignee: string | null; due_date: string | null; completed: boolean }
export interface SavedMeeting { id: string; title: string; created_at: string; updated_at: string | null; transcript: string | null; summary: string | null; tasks: SavedTask[] }
export const ZIP_LABELS = {
  ru: { title:'Задача', assignee:'Ответственный', due:'Срок', completed:'Выполнено', yes:'Да', no:'Нет' },
  az: { title:'Tapşırıq', assignee:'Məsul şəxs', due:'Son tarix', completed:'Tamamlanıb', yes:'Bəli', no:'Xeyr' },
  en: { title:'Task', assignee:'Assignee', due:'Deadline', completed:'Completed', yes:'Yes', no:'No' },
  tr: { title:'Görev', assignee:'Sorumlu', due:'Son tarih', completed:'Tamamlandı', yes:'Evet', no:'Hayır' },
  de: { title:'Aufgabe', assignee:'Zuständig', due:'Frist', completed:'Erledigt', yes:'Ja', no:'Nein' },
} as const;
export function createTasksCsv(tasks: SavedTask[], locale: keyof typeof ZIP_LABELS): string {
  const l = ZIP_LABELS[locale];
  const lines = [[l.title,l.assignee,l.due,l.completed].map(csvCell).join(',')];
  for (const task of tasks) lines.push([task.title, task.assignee, task.due_date, task.completed ? l.yes : l.no].map(csvCell).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
export function createMeetingZip(meeting: SavedMeeting, locale: keyof typeof ZIP_LABELS): Uint8Array {
  return createTextZip({
    'transcript.txt': meeting.transcript ?? '',
    'summary.txt': meeting.summary ?? '',
    'tasks.csv': createTasksCsv(meeting.tasks, locale),
    'meeting.json': JSON.stringify({ id: meeting.id, title: meeting.title, created_at: meeting.created_at, updated_at: meeting.updated_at }, null, 2),
  });
}
