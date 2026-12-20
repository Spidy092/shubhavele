import { templateSchema, type Template } from './schema';

const files = import.meta.glob<{ default: unknown }>('../*/demo.json', { eager: true });
// A design can validate and map its own input to the common catalogue fields.
const parsers = import.meta.glob<(input: unknown) => Template>('../*/parse.ts', {
  import: 'parseDemo',
  eager: true,
});
const catalogue = new Map<string, Template>();
for (const [path, { default: input }] of Object.entries(files)) {
  const [, id] = path.split('/');
  const parse = parsers[`../${id}/parse.ts`] ?? templateSchema.parse;
  let template: Template;
  try {
    template = parse(input);
  } catch (error) {
    throw new Error(`Invalid template ${path}: ${error}`, { cause: error });
  }
  if (id !== template.id) {
    throw new Error(`Template folder must match its ID: ${path}`);
  }
  if (catalogue.has(template.id)) throw new Error(`Duplicate template ID: ${template.id}`);
  catalogue.set(template.id, template);
}
const order = ['wedding', 'birthday', 'housewarming', 'baby-shower', 'new-year'];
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
  'royal-nikah-emerald',
  'kalyanam',
  'deepa-muhurtham',
  'chandni-mahal-3d',
  'classic-ivory',
  'rajdwar',
  'blush-minimal',
  'deepotsav',
  'ivory-editorial',
  'cinematic-night',
  'thiruvathira',
  'kankotri',
  'panna',
  'bengaluru-in-bloom',
  'midnight-groove',
];
export const templates = [...catalogue.values()].sort(
  (a, b) =>
    order.indexOf(a.category) - order.indexOf(b.category) ||
    sequence.indexOf(a.id) - sequence.indexOf(b.id),
);

