import { z } from 'zod';
import { templateSchema, type Template } from '../shared/schema';

const text = z.string().trim().min(1);
const id = z.string().regex(/^[a-z0-9-]+$/);
const eventSchema = z.object({
  id,
  label: text,
  startsAt: z.iso.datetime({ offset: true }),
  timeZone: text.refine((zone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  }, 'Use a valid time zone'),
  venue: text,
  description: text.optional(),
  illustration: z.enum(['lanterns', 'coffee', 'flowers', 'leaf']).default('flowers'),
  directionsQuery: text.optional(),
});

const invitationSchema = templateSchema.omit({ title: true, date: true, venue: true }).extend({
  partners: z.tuple([text, text]),
  note: z.object({ title: text, body: text }).optional(),
  ceremonyId: id,
  events: z.array(eventSchema).min(1),
});

// A backend record and the local example use the same input. Derive the
// catalogue fields from a single ceremony, even when the schedule is reordered.
export function parseDemo(input: unknown) {
  const data = invitationSchema.parse(input);
  const events = data.events.map(event => {
    const instant = new Date(event.startsAt);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: event.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(instant);
    const fields = Object.fromEntries(parts.map(({type, value}) => [type, value]));
    return {
      ...event,
      date: `${fields.year}-${fields.month}-${fields.day}`,
      time: `${fields.hour}:${fields.minute}`,
    };
  }).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));

  if (new Set(events.map(event => event.id)).size !== events.length) {
    throw new Error('Each function needs a unique ID');
  }
  const ceremony = events.find(event => event.id === data.ceremonyId);
  if (!ceremony) throw new Error('ceremonyId must identify a scheduled function');

  const template = {
    ...data,
    events,
    title: data.partners.join(' & '),
    date: ceremony.startsAt,
    venue: ceremony.venue,
    ceremony,
  };
  return template satisfies Template;
}

export type BloomTemplate = ReturnType<typeof parseDemo>;
