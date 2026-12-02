import { z } from 'zod';

const category = z.enum(['wedding', 'birthday', 'housewarming', 'baby-shower']);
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
  // Optional per-template layout: when set, src/pages/invitations/[id].astro
  // renders src/components/invitations/<layout>.astro instead of the shared
  // legacy shell. The layout name must match the component file name.
  // Templates without `layout` keep the legacy shared shell unchanged.
  layout: z.string().regex(/^[a-z0-9-]+$/).optional(),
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
  city: requiredText,
  venue: requiredText.optional(),
  description: requiredText.max(500),
  scene: requiredText,
  art: asset,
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
    ]),
    label: requiredText,
    duration: z.number().int().min(0).max(1200),
    cover: artPath.optional(),
    hint: requiredText.optional(),
    cardLine: requiredText.optional(),
  }),
  schedule: z.array(z.object({
    time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    label: requiredText,
  })).default([]),
});
export type Template = z.infer<typeof templateSchema>;

const files = import.meta.glob<{ default: unknown }>('../../templates/*/*.json', { eager: true });
const catalogue = new Map<string, Template>();
for (const [path, { default: input }] of Object.entries(files)) {
  const result = templateSchema.safeParse(input);
  if (!result.success) throw new Error(`Invalid template ${path}: ${result.error.message}`);
  const template = result.data;
  if (catalogue.has(template.id)) throw new Error(`Duplicate template ID: ${template.id}`);
  catalogue.set(template.id, template);
}
const order = ['wedding', 'birthday', 'housewarming', 'baby-shower'];
const sequence = [
  'mysuru-royal',
  'lotus-lights',
  'mallige-morning',
  'marigold-courtyard',
  'petal-post',
  'silk-and-kolam',
  'emerald-arch',
  'temple-doors',
  'sealed-in-gold',
  'peacock-hall-3d',
  'naadu',
  'woodland-birthday',
  'nam-mane',
  'little-moon',
];
export const templates = [...catalogue.values()].sort(
  (a, b) =>
    order.indexOf(a.category) - order.indexOf(b.category) ||
    sequence.indexOf(a.id) - sequence.indexOf(b.id),
);

export const formatDate = (date: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' }).format(new Date(date));

export function formatTime(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'pm' : 'am'}`;
}
