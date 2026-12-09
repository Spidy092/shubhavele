import type { saveDateArt } from './save-date-art';

export interface SaveDateDesign {
  id: string;
  art: keyof typeof saveDateArt;
  name: string;
  category: string;
  action: string;
  note: string;
  durationMs: number;
}

export const saveDates: readonly SaveDateDesign[] = [
  { id: 'rose-post', art: 'bloom', name: 'Rose Post', category: 'Garden', action: 'Open the rose', note: 'At sunrise on the backwaters, a rose opens and a sealed note unfolds.', durationMs: 2900 },
  { id: 'first-flame', art: 'diya', name: 'First Flame', category: 'Tradition', action: 'Light the lamp', note: 'A single flame wakes the brass arch.', durationMs: 1650 },
  { id: 'monsoon-plume', art: 'peacock', name: 'Monsoon Plume', category: 'Tradition', action: 'Unfurl the plume', note: 'A folded fan of feathers opens in a sweep.', durationMs: 1700 },
  { id: 'blossom-passage', art: 'sakura', name: 'Blossom Passage', category: 'Garden', action: 'Open the gate', note: 'Step through a dusk garden as petals pass.', durationMs: 1700 },
  { id: 'wingbeat', art: 'butterfly', name: 'Wingbeat', category: 'Garden', action: 'Release the butterflies', note: 'A cocoon opens and the first wings take flight.', durationMs: 1750 },
  { id: 'silver-tide', art: 'moon', name: 'Silver Tide', category: 'After dark', action: 'Raise the moon', note: 'Moonrise sends ribbons of light across the water.', durationMs: 1800 },
  { id: 'golden-coordinates', art: 'treasure', name: 'Golden Coordinates', category: 'Adventure', action: 'Follow the map', note: 'A dotted trail leads to a chest of warm light.', durationMs: 1850 },
];

export const saveDateExample = { first: 'Anika', second: 'Neel', date: '2027-02-14', dateLabel: '14 February 2027' } as const;
