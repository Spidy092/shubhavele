// Palette and opening cues from the existing src/templates/<id>/styles.css and demo metadata.
// This registry deliberately contains no invitation content, photos, addresses, or demo defaults.
const definitions = [
  // id, catalogue name, category, opening cue, composition, ground, paper, ink, trim
  ["mysuru-royal", "Mysuru Royal", "wedding", "doors", "framed", "#14100c", "#281d15", "#f5ecd7", "#d4af37"],
  ["lotus-lights", "Lotus Lights", "wedding", "lotus", "garden", "#e8f4f1", "#fff7fa", "#14524e", "#d96a8b"],
  ["mallige-morning", "Mallige Morning", "wedding", "jasmine", "garden", "#f6f1e3", "#fffdf7", "#1f4028", "#3e7a4e"],
  ["marigold-courtyard", "Marigold Courtyard", "wedding", "garlands", "framed", "#fff3d6", "#fffaf0", "#4f1c07", "#e88b23"],
  ["petal-post", "Petal Post", "wedding", "envelope", "letter", "#f9e8e4", "#fdf6f4", "#4a1524", "#a63d5c"],
  ["silk-and-kolam", "Silk & Kolam", "wedding", "kolam", "framed", "#ead8ba", "#fbf4e6", "#48111c", "#c96f4a"],
  ["emerald-arch", "Emerald Arch", "wedding", "peacock", "arch", "#07241d", "#0f4a3a", "#faf5e9", "#e3c878"],
  ["temple-doors", "Temple Doors", "wedding", "temple", "temple", "#f9ecdc", "#fdf6ea", "#351308", "#b4552d"],
  ["sealed-in-gold", "Sealed in Gold", "wedding", "seal", "letter", "#4e1019", "#7a1f2b", "#fbf5ea", "#f3deb0"],
  ["peacock-hall-3d", "Peacock Hall 3D", "wedding", "fan", "arch", "#072b33", "#0b3c46", "#f7f3e6", "#8fe0d2"],
  ["naadu", "Naadu", "wedding", "rail", "letter", "#dceef5", "#fffdf4", "#123a2a", "#9c4106"],
  ["woodland-birthday", "Woodland Birthday", "birthday", "leaf", "storybook", "#fbf3df", "#fffaf0", "#2c3d22", "#7a9a4d"],
  ["nam-mane", "Nam Mane", "housewarming", "home", "temple", "#f1e6cf", "#fffdf7", "#4f2d18", "#b4552d"],
  ["little-moon", "Little Moon", "baby-shower", "moon", "celestial", "#121830", "#222c4f", "#e8e6f2", "#b9a8e3"],
  ["royal-nikah-emerald", "Royal Nikah Emerald", "wedding", "ogive", "arch", "#041610", "#0c3125", "#f7f0de", "#d8b25c"],
  ["kalyanam", "Kalyanam", "wedding", "lotus", "garden", "#efe3b6", "#f8f1d8", "#0f3a26", "#b84a06"],
  ["deepa-muhurtham", "Deepa Muhurtham", "wedding", "lamp", "temple", "#f8e9ce", "#fff4dc", "#38261c", "#8b5d2d"],
  ["chandni-mahal-3d", "Chandni Mahal 3D", "wedding", "crescent", "celestial", "#040814", "#0d1633", "#f4f1e8", "#e2b45a"],
  ["classic-ivory", "Classic Ivory", "wedding", "rule", "editorial", "#f2ebdd", "#faf6ee", "#1c1714", "#8b261d"],
  ["rajdwar", "Rajdwar", "wedding", "gate", "temple", "#181210", "#2d201c", "#f6efe4", "#e6b85c"],
  ["blush-minimal", "Blush Minimal", "wedding", "stem", "minimal", "#f4eae4", "#fbf6f2", "#22171a", "#ab344c"],
  ["deepotsav", "Deepotsav", "wedding", "sparks", "celestial", "#0d1226", "#19203a", "#f7ead2", "#f2a33c"],
  ["ivory-editorial", "Ivory Editorial", "wedding", "columns", "editorial", "#eeeadf", "#faf7f0", "#1a1714", "#1f4d3a"],
  ["cinematic-night", "Cinematic Night", "wedding", "frame", "cinema", "#0a1128", "#171f3c", "#eef1f6", "#d4a94e"],
  ["thiruvathira", "Thiruvathira", "wedding", "bell", "framed", "#efe3c2", "#f6eed8", "#203b2e", "#a48341"],
  ["kankotri", "Kankotri", "wedding", "fold", "letter", "#f7e5ba", "#fff4d8", "#3f2b24", "#7f342d"],
  ["panna", "Panna", "wedding", "gem", "split", "#d0d8bc", "#f6f3e8", "#12382a", "#677a60"],
  ["bengaluru-in-bloom", "Bengaluru in Bloom", "wedding", "bloom", "arch", "#053530", "#fff6df", "#381821", "#802d32"],
  ["midnight-groove", "Midnight Groove", "new-year", "vinyl", "record", "#180f1b", "#29172a", "#fff1d5", "#ffbf5b"],
];

export const INVITATION_TEMPLATES = Object.freeze(Object.fromEntries(definitions.map(
  ([id, name, category, motif, layout, ground, paper, ink, trim]) => [id,
    Object.freeze({ id, name, category, motif, layout, ground, paper, ink, trim })],
)));
