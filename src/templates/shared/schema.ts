import { z } from 'zod';

export const localClock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const category = z.enum(['wedding', 'birthday', 'housewarming', 'baby-shower', 'new-year']);
const artPath = z.string().regex(/^\/art\/[a-z0-9-]+\.webp$/);
const asset = z.object({
  src: artPath,
  alt: z.string().min(1),
});
const requiredText = z.string().trim().min(1);
export const templateSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  version: z.literal(1),
  category,
  theme: category,
  // Optional story milestones (year, title, body) for templates whose layout
  // renders a story timeline instead of a single story paragraph.
  milestones: z.array(z.object({
    year: requiredText,
    title: requiredText,
    body: requiredText,
  })).optional(),
  // Optional family lines for the invitation ("Parents of the Groom" etc.).
  // Each value is the full display line, e.g. "Suresh Nair & Kavita Nair".
  families: z.object({
    groom: requiredText,
    bride: requiredText,
  }).optional(),
  name: requiredText,
  occasion: requiredText,
  title: requiredText.max(160),
  subtitle: requiredText,
  date: z.iso.datetime({ offset: true }),
  calendar: z.boolean().optional(),
  city: requiredText,
  venue: requiredText.optional(),
  description: requiredText.max(500),
  scene: requiredText,
  art: asset,
  assets: z.object({ couple: asset.optional(), venue: asset.optional() }).optional(),
  gallery: z.array(asset).optional(),
  story: z.object({ title: requiredText, body: requiredText, art: asset }).optional(),
  greeting: requiredText.optional(),
  languages: z.array(z.enum(['en', 'kn'])).min(1),
  features: z.object({ music: z.boolean(), share: z.boolean(), countdown: z.boolean() }),
  opening: z.object({
    type: z.enum([
      'doors',
      'book',
      'threshold',
      'clouds',
      'lamps',
      'jasmine',
      'garlands',
      'envelope',
      'kolam',
      'peacock-arch',
      'temple-doors',
      'wax-seal',
      'card-3d',
      'vinyl',
    ]),
    label: requiredText,
    duration: z.number().int().min(0).max(1200),
    cover: artPath.optional(),
    hint: requiredText.optional(),
    cardLine: requiredText.optional(),
  }),
  schedule: z.array(z.object({
    time: localClock,
    label: requiredText,
  })).default([]),
  events: z.array(z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: localClock,
    label: requiredText,
    venue: requiredText,
    dressCode: requiredText.optional(),
  })).optional(),
});
export type Template = z.infer<typeof templateSchema>;

