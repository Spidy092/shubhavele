import type { Template } from './schema';

export type { Template } from './schema';

export const formatDate = (date: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' }).format(new Date(date));

export function formatTime(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'pm' : 'am'}`;
}

export function getTemplateMetaDescription(template: Template): string {
  const prefix = `${template.name} (${template.occasion}): `;
  const suffixes = [
    ' A Shubhavele digital invitation template.',
    ' An interactive Shubhavele invitation template.',
    ' A Shubhavele invitation template.',
    ' A Shubhavele template.',
    ' Customise this Shubhavele digital invitation template.',
  ];
  const sentences = template.description.match(/[^.!?]+[.!?]+/g) || [template.description];

  for (let count = sentences.length; count >= 1; count -= 1) {
    const body = sentences.slice(0, count).map((sentence) => sentence.trim()).join(' ');
    for (const suffix of suffixes) {
      const full = `${prefix}${body}${suffix}`;
      if (full.length >= 120 && full.length <= 155) return full;
    }
  }

  const firstSentence = sentences[0].trim();
  const dashIndex = firstSentence.indexOf(' — ');
  if (dashIndex > 20) {
    const clause = `${firstSentence.slice(0, dashIndex)}.`;
    for (const suffix of suffixes) {
      const full = `${prefix}${clause}${suffix}`;
      if (full.length >= 120 && full.length <= 155) return full;
    }
  }

  const fallbackSuffix = ' A Shubhavele template.';
  const maxBody = 155 - prefix.length - fallbackSuffix.length;
  const trimmed = firstSentence.slice(0, Math.max(0, maxBody - 1));
  const lastSpace = trimmed.lastIndexOf(' ');
  const cleanBody = (lastSpace > 20 ? trimmed.slice(0, lastSpace) : trimmed).replace(/[,;:\s—-]+$/, '');
  return `${prefix}${cleanBody}.${fallbackSuffix}`;
}


export function malligeEvents(template: Template) {
  const offset = template.date.match(/Z$|[+-]\d{2}:\d{2}$/)?.[0] ?? '+05:30';
  const entries = template.events ?? template.schedule.map(entry => ({
    ...entry, date: template.date.slice(0, 10), venue: template.venue, dressCode: undefined,
  }));
  return entries.map((entry, index) => ({
    ...entry, id: `event-${index + 1}`, date: `${entry.date}T${entry.time}:00${offset}`,
  }));
}
