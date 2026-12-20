import { z } from 'zod';
import { localClock, templateSchema, type Template } from '../shared/schema';
import { programme } from './time';

const text = z.string().trim().min(1);
const color = z.string().regex(/^#[\da-f]{6}$/i);
const file = (suffix: string) => z.string().regex(new RegExp('^/(?:media|art|audio)/(?:[a-z0-9_-]+/)*[a-z0-9_-]+[.](' + suffix + ')$'));
const picture = file('webp|png|jpg|avif');
const https = z.url({ protocol: /^https$/ }).refine(value => !new URL(value).username && !new URL(value).password);
const section = z.enum(['artist', 'programme', 'venue', 'farewell']);
const schema = templateSchema.extend({
  category: z.literal('new-year'),
  theme: z.literal('new-year'),
  languages: z.tuple([z.enum(['en', 'kn'])]),
  opening: templateSchema.shape.opening.extend({
    type: z.literal('vinyl'), duration: z.number().int().min(0).max(2400),
  }),
  host: text,
  guest: text.max(60).optional(),
  timeZone: text.refine(zone => {
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; }
    catch { return false; }
  }, 'Invalid venue time zone'),
  style: z.object({
    ink: color, paper: color, gold: color, flare: color, glow: color,
    display: z.enum(['fraunces', 'serif', 'sans']), body: z.enum(['sans', 'serif']),
  }),
  sleeve: picture,
  smallSleeve: picture.optional(),
  socialImage: picture.optional(),
  soundtrack: file('mp3|m4a|ogg').optional(),
  sticker: text.max(6).optional(),
  sections: z.array(section).min(1).refine(rows => new Set(rows).size === rows.length, 'Duplicate section'),
  artist: z.object({
    name: text, message: text, photo: picture.optional(), alt: text.optional(),
    film: z.object({ src: file('mp4|webm'), label: text, captions: file('vtt'), transcript: text }).optional(),
  }).optional(),
  programme: z.object({
    title: text, doors: text,
    tracks: z.array(z.object({
      time: localClock,
      nextDay: z.boolean().optional(), artist: z.boolean().optional(), label: text,
    })),
  }),
  entry: text.optional(),
  venueNote: text.optional(),
  // Supplying a link is explicit permission in the fixture. Never infer it from a venue.
  map: z.object({ href: https, approved: z.literal(true), label: text }).optional(),
  links: z.array(z.object({ label: text, href: z.union([https, z.string().regex(/^mailto:[\w.+-]+@[\w.-]+$/)]) })).default([]),
  calendar: z.boolean().default(true),
  farewell: text.optional(),
  labels: z.record(z.string(), text).optional(),
});

export function parseDemo(input: unknown) {
  const data = schema.parse(input);
  const times = programme(new Date(data.date), data.timeZone, data.programme.tracks);
  if (!times) throw new Error('Use valid venue times in order after doors, marking next-day tracks.');
  const endDate = times.length > 1 ? times[times.length - 1].toISOString() : undefined;
  return { ...data, times, endDate } satisfies Template & { times: Date[]; endDate?: string };
}
export type Groove = ReturnType<typeof parseDemo>;
