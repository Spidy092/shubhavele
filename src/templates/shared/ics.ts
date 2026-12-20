export interface CalendarEvent {
  id: string;
  date: string;
  endDate?: string;
  title: string;
  venue?: string;
  city?: string;
  description: string;
  category?: string;
  appendWedding?: boolean;
}

const formatCalendarDate = (value: Date | string) =>
  new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

const escapeCalendarText = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/[;,]/g, '\\$&');

const foldCalendarLine = (line: string) => {
  const encoder = new TextEncoder();
  let length = 0;
  let folded = '';
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (length + size > 75) {
      folded += '\r\n ';
      length = 1;
    }
    folded += char;
    length += size;
  }
  return folded;
};

export function buildICS(event: CalendarEvent) {
  const location = event.venue && [event.venue, event.city].filter(Boolean).join(', ');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    event.category && event.category !== 'wedding'
      ? 'PRODID:-//Shubhavele//Invitation//EN'
      : 'PRODID:-//Shubhavele//Wedding Invitation//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@shubhavele`,
    `DTSTAMP:${formatCalendarDate(new Date())}`,
    `DTSTART:${formatCalendarDate(event.date)}`,
    ...(event.endDate ? [`DTEND:${formatCalendarDate(event.endDate)}`] : []),
    `SUMMARY:${escapeCalendarText(event.appendWedding === false ? event.title : `${event.title} wedding`)}`,
    `DESCRIPTION:${escapeCalendarText(event.description)}`,
    ...(location ? [`LOCATION:${escapeCalendarText(location)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(foldCalendarLine)
    .join('\r\n');
}
