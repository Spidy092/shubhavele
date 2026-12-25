type WeddingEvent = { id: string; title: string; date: string; description: string; venue?: string; eventLabel?: string };

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const escapeText = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[;,]/g, '\\$&');

function fold(line: string) {
  const utf8 = new TextEncoder();
  let length = 0;
  let result = '';
  for (const character of line) {
    const bytes = utf8.encode(character).length;
    if (length + bytes > 75) {
      result += '\r\n ';
      length = 1;
    }
    result += character;
    length += bytes;
  }
  return result;
}

export function weddingCalendar(event: WeddingEvent) {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Shubhavele//Wedding Invitation//EN',
    'BEGIN:VEVENT', `UID:${event.id}@shubhavele`, `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(new Date(event.date))}`, `SUMMARY:${escapeText(event.eventLabel ? event.title + ' · ' + event.eventLabel : event.title + ' wedding')}`,
    `DESCRIPTION:${escapeText(event.description)}`,
    ...(event.venue ? [`LOCATION:${escapeText(event.venue)}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}
