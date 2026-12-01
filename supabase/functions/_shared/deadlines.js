export function meetingCalendarDate(timestamp, timeZone) {
  const date = new Date(timestamp);
  if (typeof timeZone === 'string' && timeZone.length <= 64) {
    try {
      const parts = new Intl.DateTimeFormat('en', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(date);
      const value = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
      return `${value.year}-${value.month}-${value.day}`;
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  return date.toISOString().slice(0, 10);
}

export function resolveDeadline(meetingDate, transcript, date, offset) {
  if (offset !== null) {
    const result = new Date(meetingDate);
    result.setUTCDate(result.getUTCDate() + offset);
    return result.toISOString().slice(0, 10);
  }
  const year = date?.slice(0, 4);
  if (year && year < meetingDate.slice(0, 4) && !new RegExp(`\\b${year}\\b`).test(transcript)) return null;
  return date;
}
