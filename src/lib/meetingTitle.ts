import { DICTS } from '../i18n/messages';

const defaultTitles = new Set(Object.values(DICTS).map(dictionary => dictionary.meetings.newMeeting));

export function displayMeetingTitle(title: string, status: string, localizedDefault: string) {
  const savedTitle = title?.trim();
  if (!savedTitle || (status !== 'ready' && defaultTitles.has(savedTitle))) return localizedDefault;
  return title;
}
