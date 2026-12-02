import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const outDir = resolve(rootDir, 'public/art');

/**
 * Mysuru Royal Details
 * Subject: Filigree gold jaali lattice window framed by ivory jasmine garlands on a dark obsidian-plum palace wall.
 * Crop: Symmetrical square close-up centered on a scalloped cusped palace arch.
 * Medium: Flat geometric vector illustration with warm gold gradients.
 * Emotional intent: Regal, nocturnal quietude and ceremonial richness before dawn.
 */
function buildMysuruRoyalDetailsSvg() {
  const latticeLines = [];
  for (let i = -6; i <= 6; i += 1) {
    const offset = i * 54;
    latticeLines.push(
      `<line x1="${506 + offset - 260}" y1="260" x2="${506 + offset + 260}" y2="780" stroke="#d4af37" stroke-width="2" opacity="0.32" />`,
      `<line x1="${506 + offset + 260}" y1="260" x2="${506 + offset - 260}" y2="780" stroke="#d4af37" stroke-width="2" opacity="0.32" />`,
    );
  }
  const latticeStars = [];
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      const cx = 310 + col * 98;
      const cy = 330 + row * 98;
      latticeStars.push(
        `<polygon points="${cx},${cy - 18} ${cx + 6},${cy - 6} ${cx + 18},${cy} ${cx + 6},${cy + 6} ${cx},${cy + 18} ${cx - 6},${cy + 6} ${cx - 18},${cy} ${cx - 6},${cy - 6}" fill="#e8c97a" opacity="0.55" />`,
      );
    }
  }
  const jasmineGarland = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    const x = 180 + t * 652;
    const y = 780 + Math.sin(t * Math.PI) * 70;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="#f5ecd7" stroke="#a89878" stroke-width="2" />
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#d4af37" />`;
  }).join('\n');

  const cornerStuds = [
    [92, 92],
    [920, 92],
    [92, 920],
    [920, 920],
  ]
    .map(
      ([cx, cy]) =>
        `<circle cx="${cx}" cy="${cy}" r="18" fill="none" stroke="#d4af37" stroke-width="2.5" />
        <circle cx="${cx}" cy="${cy}" r="6" fill="#e8c97a" />`,
    )
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="mrd-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#14100c" />
      <stop offset="50%" stop-color="#1e1610" />
      <stop offset="100%" stop-color="#0d0a07" />
    </linearGradient>
    <linearGradient id="mrd-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f5ecd7" />
      <stop offset="45%" stop-color="#e8c97a" />
      <stop offset="100%" stop-color="#a88424" />
    </linearGradient>
    <clipPath id="mrd-arch-clip">
      <path d="M 226 850 L 226 420 C 226 260 360 190 506 146 C 652 190 786 260 786 420 L 786 850 Z" />
    </clipPath>
  </defs>
  <rect width="1012" height="1012" fill="url(#mrd-bg)" />
  <rect x="44" y="44" width="924" height="924" fill="none" stroke="#d4af37" stroke-width="3" opacity="0.7" />
  <rect x="64" y="64" width="884" height="884" fill="none" stroke="#a89878" stroke-width="1.2" opacity="0.45" />
  ${cornerStuds}
  <path d="M 196 876 L 196 410 C 196 232 344 156 506 108 C 668 156 816 232 816 410 L 816 876 Z" fill="#18120d" stroke="url(#mrd-gold)" stroke-width="8" />
  <g clip-path="url(#mrd-arch-clip)">
    <rect x="226" y="146" width="560" height="704" fill="#251a12" />
    ${latticeLines.join('\n')}
    ${latticeStars.join('\n')}
  </g>
  <path d="M 226 850 L 226 420 C 226 260 360 190 506 146 C 652 190 786 260 786 420 L 786 850 Z" fill="none" stroke="#e8c97a" stroke-width="4" />
  <circle cx="506" cy="240" r="34" fill="#14100c" stroke="#d4af37" stroke-width="3" />
  <circle cx="506" cy="240" r="14" fill="#e8c97a" />
  <path d="M 180 780 Q 506 890 832 780" fill="none" stroke="#a89878" stroke-width="3" />
  ${jasmineGarland}
</svg>`;
}

/**
 * Mysuru Royal Story
 * Subject: A nocturnal palace courtyard framed by scalloped royal arches, colonnade steps, and glowing brass oil lamps.
 * Crop: Wide architectural elevation centered on three palace arches beneath a crescent moon.
 * Medium: Flat vector architectural silhouettes with soft warm lamp halos.
 * Emotional intent: Intimate royal evening atmosphere, timeless grandeur.
 */
function buildMysuruRoyalStorySvg() {
  const arches = [0, 1, 2].map((i) => {
    const cx = 256 + i * 250;
    return `<path d="M ${cx - 96} 760 L ${cx - 96} 470 C ${cx - 96} 368 ${cx - 48} 320 ${cx} 296 C ${cx + 48} 320 ${cx + 96} 368 ${cx + 96} 470 L ${cx + 96} 760 Z" fill="#14100c" stroke="#d4af37" stroke-width="4" />
    <path d="M ${cx - 72} 760 L ${cx - 72} 480 C ${cx - 72} 396 ${cx - 34} 356 ${cx} 336 C ${cx + 34} 356 ${cx + 72} 396 ${cx + 72} 480 L ${cx + 72} 760 Z" fill="#221911" stroke="#a89878" stroke-width="1.5" opacity="0.7" />`;
  }).join('\n');

  const lamps = [0, 1, 2, 3, 4].map((i) => {
    const x = 166 + i * 170;
    return `<circle cx="${x}" cy="792" r="36" fill="#d4af37" opacity="0.16" />
      <rect x="${x - 8}" y="796" width="16" height="42" fill="#a88424" />
      <ellipse cx="${x}" cy="840" rx="20" ry="6" fill="#d4af37" />
      <ellipse cx="${x}" cy="796" rx="18" ry="7" fill="#e8c97a" />
      <path d="M ${x - 6} 792 Q ${x} 760 ${x + 6} 792 Z" fill="#f5ecd7" />`;
  }).join('\n');

  const stars = [
    [180, 140], [280, 190], [380, 120], [640, 130], [740, 180], [840, 145], [210, 240], [800, 230],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" fill="#f5ecd7" opacity="0.8" />`)
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="mrs-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0d0a07" />
      <stop offset="65%" stop-color="#1e1610" />
      <stop offset="100%" stop-color="#2c2015" />
    </linearGradient>
    <radialGradient id="mrs-glow" cx="50%" cy="68%" r="48%">
      <stop offset="0%" stop-color="#e8c97a" stop-opacity="0.24" />
      <stop offset="100%" stop-color="#14100c" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#mrs-sky)" />
  ${stars}
  <circle cx="506" cy="156" r="44" fill="#f5ecd7" />
  <circle cx="524" cy="144" r="38" fill="#120e0a" />
  <rect x="86" y="250" width="840" height="530" fill="#1b140e" stroke="#d4af37" stroke-width="3" />
  <rect x="86" y="220" width="840" height="30" fill="#2a1f15" stroke="#d4af37" stroke-width="2" />
  <path d="M 426 220 C 436 146 576 146 586 220 Z" fill="#2a1f15" stroke="#d4af37" stroke-width="3" />
  <line x1="506" y1="126" x2="506" y2="165" stroke="#e8c97a" stroke-width="3" />
  ${arches}
  <rect width="1012" height="1012" fill="url(#mrs-glow)" />
  <rect x="70" y="760" width="872" height="44" fill="#261c14" stroke="#d4af37" stroke-width="2" />
  <rect x="52" y="804" width="908" height="44" fill="#1e1610" stroke="#a89878" stroke-width="1.5" />
  <rect x="34" y="848" width="944" height="130" fill="#14100c" />
  ${lamps}
  <rect x="44" y="44" width="924" height="924" fill="none" stroke="#d4af37" stroke-width="2.5" opacity="0.6" />
</svg>`;
}

/**
 * Lotus Lights Details
 * Subject: Pink lotus blooms and round green lily pads resting on calm aqua-teal pond water.
 * Crop: Overhead botanical study balanced across still water ripples.
 * Medium: Flat pastel vector shapes with soft petal layering.
 * Emotional intent: Gentle, airy serenity and twilight water calm.
 */
function buildLotusLightsDetailsSvg() {
  function lotus(cx, cy, scale) {
    const outer = [-52, -26, 0, 26, 52]
      .map(
        (deg) =>
          `<ellipse cx="${cx}" cy="${cy - 44 * scale}" rx="${20 * scale}" ry="${56 * scale}" fill="#f6dfe4" stroke="#d96a8b" stroke-width="2" transform="rotate(${deg} ${cx} ${cy})" />`,
      )
      .join('\n');
    const inner = [-30, 0, 30]
      .map(
        (deg) =>
          `<ellipse cx="${cx}" cy="${cy - 34 * scale}" rx="${16 * scale}" ry="${44 * scale}" fill="#e89cb2" stroke="#d96a8b" stroke-width="2" transform="rotate(${deg} ${cx} ${cy})" />`,
      )
      .join('\n');
    return `<g>${outer}${inner}<circle cx="${cx}" cy="${cy + 4 * scale}" r="${16 * scale}" fill="#c9a86a" /></g>`;
  }

  const pads = [
    [250, 300, 128, 35],
    [740, 280, 114, -140],
    [290, 740, 134, 110],
    [710, 720, 146, -45],
  ]
    .map(
      ([cx, cy, r, rot]) =>
        `<g transform="translate(${cx}, ${cy}) rotate(${rot})">
          <path d="M 0 0 L ${r} -24 A ${r} ${r} 0 1 1 ${r} 24 Z" fill="#88c2b3" stroke="#14524e" stroke-width="3" opacity="0.88" />
          <circle cx="0" cy="0" r="${r * 0.14}" fill="#e8f4f1" opacity="0.6" />
        </g>`,
    )
    .join('\n');

  const ripples = [
    [506, 506, 220],
    [506, 506, 290],
    [250, 300, 165],
    [710, 720, 185],
  ]
    .map(
      ([cx, cy, r]) =>
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#ffffff" stroke-width="2" opacity="0.45" stroke-dasharray="18 14" />`,
    )
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <radialGradient id="lld-water" cx="50%" cy="50%" r="65%">
      <stop offset="0%" stop-color="#d7eee8" />
      <stop offset="60%" stop-color="#b9dfd6" />
      <stop offset="100%" stop-color="#96c9bd" />
    </radialGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#lld-water)" />
  ${ripples}
  ${pads}
  ${lotus(506, 520, 1.45)}
  ${lotus(260, 290, 0.85)}
  ${lotus(735, 700, 0.95)}
  <rect x="44" y="44" width="924" height="924" rx="48" fill="none" stroke="#c9a86a" stroke-width="3" opacity="0.7" />
</svg>`;
}

/**
 * Lotus Lights Story
 * Subject: Brass oil lamps and soft pink lotus blossoms floating across calm dusk water beneath a lavender sky.
 * Crop: Horizon composition with sky reflection above and glowing lamp ripples below.
 * Medium: Soft pastel vector layering with gentle golden halos.
 * Emotional intent: Romantic evening anticipation by the water.
 */
function buildLotusLightsStorySvg() {
  const lamps = [
    [260, 650, 1.0],
    [506, 580, 1.25],
    [760, 680, 0.95],
    [390, 780, 1.15],
    [650, 810, 0.9],
  ]
    .map(([x, y, s]) => {
      return `<ellipse cx="${x}" cy="${y + 24 * s}" rx="${52 * s}" ry="${16 * s}" fill="#ffffff" opacity="0.32" />
        <circle cx="${x}" cy="${y - 16 * s}" r="${42 * s}" fill="#f6dfe4" opacity="0.35" />
        <path d="M ${x - 36 * s} ${y} Q ${x} ${y + 22 * s} ${x + 36 * s} ${y} Z" fill="#c9a86a" stroke="#14524e" stroke-width="2" />
        <path d="M ${x - 7 * s} ${y - 4 * s} Q ${x} ${y - 34 * s} ${x + 7 * s} ${y - 4 * s} Z" fill="#f8d478" />
        <ellipse cx="${x}" cy="${y - 14 * s}" rx="${4 * s}" ry="${8 * s}" fill="#fffdf7" />`;
    })
    .join('\n');

  const stars = [
    [180, 140], [310, 110], [450, 160], [620, 120], [780, 150], [850, 210],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#fffdf7" opacity="0.85" />`)
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="lls-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#c9c2e2" />
      <stop offset="48%" stop-color="#f6dfe4" />
      <stop offset="50%" stop-color="#a8d5ca" />
      <stop offset="100%" stop-color="#5c9b92" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#lls-sky)" />
  ${stars}
  <circle cx="506" cy="270" r="68" fill="#fffdf7" opacity="0.82" />
  <path d="M 44 430 Q 260 390 480 426 Q 740 462 968 418 L 968 490 L 44 490 Z" fill="#77b2a6" opacity="0.65" />
  <line x1="44" y1="490" x2="968" y2="490" stroke="#c9a86a" stroke-width="3" opacity="0.7" />
  <ellipse cx="220" cy="610" rx="64" ry="18" fill="#7cb8a9" stroke="#14524e" stroke-width="2" />
  <ellipse cx="800" cy="600" rx="58" ry="16" fill="#7cb8a9" stroke="#14524e" stroke-width="2" />
  ${lamps}
  <rect x="44" y="44" width="924" height="924" rx="48" fill="none" stroke="#c9a86a" stroke-width="3" opacity="0.75" />
</svg>`;
}

/**
 * Mallige Morning Details
 * Subject: Fresh ivory jasmine buds and trailing green leaves arranged on soft cream linen.
 * Crop: Overhead still-life flatlay along a gentle diagonal garland curve.
 * Medium: Clean botanical flat vector art in crisp white and leaf greens.
 * Emotional intent: Fresh, fragrant morning purity and sunlit simplicity.
 */
function buildMalligeMorningDetailsSvg() {
  const leaves = Array.from({ length: 12 }, (_, i) => {
    const t = i / 11;
    const x = 160 + t * 692;
    const y = 506 + Math.sin(t * Math.PI * 2) * 140;
    const angle = (i % 2 === 0 ? -38 : 38) + t * 25;
    return `<g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${angle.toFixed(1)})">
      <path d="M 0 0 C 22 -36 52 -36 74 0 C 52 36 22 36 0 0 Z" fill="#3e7a4e" stroke="#1f4028" stroke-width="2" />
      <line x1="6" y1="0" x2="62" y2="0" stroke="#a6cca8" stroke-width="1.5" />
    </g>`;
  }).join('\n');

  const buds = Array.from({ length: 18 }, (_, i) => {
    const t = i / 17;
    const x = 140 + t * 732;
    const y = 506 + Math.sin(t * Math.PI * 2) * 140 + (i % 2 === 0 ? -24 : 24);
    const rot = -35 + (i % 5) * 18;
    return `<g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${rot})">
      <path d="M -8 18 L 0 -24 L 8 18 Z" fill="#fffdf7" stroke="#c9bfa6" stroke-width="2" />
      <circle cx="0" cy="-2" r="11" fill="#ffffff" stroke="#d9d1bc" stroke-width="1.5" />
      <rect x="-3" y="16" width="6" height="12" rx="2" fill="#3e7a4e" />
    </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="mmd-cloth" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fffdf7" />
      <stop offset="100%" stop-color="#f3ecda" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#mmd-cloth)" />
  <rect x="44" y="44" width="924" height="924" fill="none" stroke="#3e7a4e" stroke-width="2.5" opacity="0.45" />
  <rect x="66" y="66" width="880" height="880" fill="none" stroke="#e8a33d" stroke-width="1.5" opacity="0.45" />
  <path d="M 140 506 Q 320 340 506 506 Q 692 672 872 506" fill="none" stroke="#3e7a4e" stroke-width="4" stroke-linecap="round" />
  ${leaves}
  ${buds}
  <circle cx="506" cy="240" r="34" fill="#fffdf7" stroke="#3e7a4e" stroke-width="2.5" />
  <circle cx="506" cy="240" r="10" fill="#e8a33d" />
</svg>`;
}

/**
 * Mallige Morning Story
 * Subject: A gleaming brass nilavilakku lamp and draped jasmine garland on a warm teak verandah in early dawn light.
 * Crop: Verandah doorway composition framed by slender timber pillars and rising morning sunrays.
 * Medium: Flat vector illustration with warm amber sunrise glow and crisp green foliage.
 * Emotional intent: Warm South Indian morning hospitality and dawn stillness.
 */
function buildMalligeMorningStorySvg() {
  const garland = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    const x = 230 + t * 552;
    const y = 320 + Math.sin(t * Math.PI) * 90;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="#fffdf7" stroke="#b9b098" stroke-width="2" />
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#3e7a4e" />`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="mms-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fffdf7" />
      <stop offset="52%" stop-color="#f9e6b9" />
      <stop offset="100%" stop-color="#e8f0e2" />
    </linearGradient>
    <linearGradient id="mms-teak" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8b5a2b" />
      <stop offset="100%" stop-color="#5e3a19" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#mms-sky)" />
  <circle cx="506" cy="460" r="140" fill="#e8a33d" opacity="0.24" />
  <circle cx="506" cy="460" r="88" fill="#e8a33d" opacity="0.45" />
  <path d="M 140 780 Q 506 700 872 780 L 872 820 L 140 820 Z" fill="#3e7a4e" opacity="0.82" />
  <rect x="140" y="180" width="44" height="640" fill="url(#mms-teak)" />
  <rect x="828" y="180" width="44" height="640" fill="url(#mms-teak)" />
  <rect x="120" y="160" width="772" height="40" rx="4" fill="#6b421f" />
  <rect x="92" y="810" width="828" height="140" fill="#734822" />
  <rect x="92" y="810" width="828" height="16" fill="#3e7a4e" opacity="0.35" />
  <path d="M 184 260 Q 506 420 828 260" fill="none" stroke="#3e7a4e" stroke-width="3" />
  ${garland}
  <g transform="translate(506, 742)">
    <ellipse cx="0" cy="64" rx="54" ry="14" fill="#c79232" stroke="#5e3a19" stroke-width="2.5" />
    <rect x="-8" y="-26" width="16" height="90" fill="#d4a64a" stroke="#5e3a19" stroke-width="2" />
    <path d="M -38 -26 Q 0 -4 38 -26 L 28 -44 L -28 -44 Z" fill="#e8b84a" stroke="#5e3a19" stroke-width="2" />
    <path d="M -6 -48 Q 0 -86 6 -48 Z" fill="#e8a33d" />
    <circle cx="0" cy="-64" r="6" fill="#fffdf7" />
  </g>
  <rect x="44" y="44" width="924" height="924" fill="none" stroke="#3e7a4e" stroke-width="3" opacity="0.6" />
</svg>`;
}

/**
 * Woodland Birthday Details
 * Subject: A curious red fox nestled among spotted toadstool mushrooms and green ferns in an enchanted forest clearing.
 * Crop: Storybook square vignette centered on the sitting fox.
 * Medium: Hand-crafted flat vector storybook illustration with warm earth and moss tones.
 * Emotional intent: Playful, gentle woodland wonder for a seventh birthday.
 */
function buildWoodlandBirthdayDetailsSvg() {
  const ferns = [
    [170, 760, -25],
    [230, 810, -10],
    [790, 780, 20],
    [840, 730, 35],
  ]
    .map(
      ([x, y, rot]) =>
        `<g transform="translate(${x}, ${y}) rotate(${rot})">
          <path d="M 0 0 Q 12 -90 42 -150" fill="none" stroke="#4a6b3a" stroke-width="6" stroke-linecap="round" />
          <ellipse cx="12" cy="-50" rx="18" ry="8" fill="#7a9a4d" transform="rotate(-25 12 -50)" />
          <ellipse cx="24" cy="-92" rx="16" ry="7" fill="#7a9a4d" transform="rotate(-25 24 -92)" />
          <ellipse cx="34" cy="-126" rx="12" ry="6" fill="#7a9a4d" transform="rotate(-25 34 -126)" />
        </g>`,
    )
    .join('\n');

  const mushrooms = [
    [270, 790, 1.0],
    [740, 810, 0.85],
    [340, 840, 0.65],
  ]
    .map(
      ([x, y, s]) =>
        `<g transform="translate(${x}, ${y}) scale(${s})">
          <rect x="-12" y="0" width="24" height="46" rx="8" fill="#fbf3df" stroke="#6b4a2f" stroke-width="2.5" />
          <path d="M -42 6 C -42 -36 42 -36 42 6 Z" fill="#d97b2f" stroke="#6b4a2f" stroke-width="2.5" />
          <circle cx="-14" cy="-12" r="6" fill="#fbf3df" />
          <circle cx="14" cy="-8" r="5" fill="#fbf3df" />
          <circle cx="2" cy="-22" r="4" fill="#fbf3df" />
        </g>`,
    )
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="wbd-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#bcd8e8" />
      <stop offset="65%" stop-color="#dfecd4" />
      <stop offset="100%" stop-color="#9ab872" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#wbd-sky)" />
  <circle cx="220" cy="240" r="140" fill="#7a9a4d" opacity="0.55" />
  <circle cx="790" cy="220" r="160" fill="#4a6b3a" opacity="0.45" />
  <rect x="130" y="250" width="44" height="580" fill="#6b4a2f" opacity="0.85" />
  <rect x="830" y="220" width="52" height="610" fill="#6b4a2f" opacity="0.85" />
  <ellipse cx="506" cy="830" rx="430" ry="110" fill="#7a9a4d" />
  <ellipse cx="506" cy="840" rx="340" ry="70" fill="#4a6b3a" opacity="0.45" />
  ${ferns}
  ${mushrooms}
  <g transform="translate(510, 620)">
    <path d="M -90 120 Q -170 90 -140 20 Q -105 40 -70 90 Z" fill="#d97b2f" stroke="#6b4a2f" stroke-width="3" />
    <path d="M -140 20 Q -155 40 -132 58 Q -118 40 -122 25 Z" fill="#fbf3df" />
    <ellipse cx="0" cy="80" rx="74" ry="96" fill="#d97b2f" stroke="#6b4a2f" stroke-width="3" />
    <ellipse cx="0" cy="100" rx="42" ry="66" fill="#fbf3df" />
    <polygon points="-58,-44 -76,-126 -14,-66" fill="#d97b2f" stroke="#6b4a2f" stroke-width="3" />
    <polygon points="58,-44 76,-126 14,-66" fill="#d97b2f" stroke="#6b4a2f" stroke-width="3" />
    <circle cx="0" cy="-20" r="68" fill="#d97b2f" stroke="#6b4a2f" stroke-width="3" />
    <path d="M -64 -16 Q -30 34 0 38 Q 30 34 64 -16 Q 34 10 0 8 Q -34 10 -64 -16 Z" fill="#fbf3df" />
    <circle cx="-24" cy="-28" r="7" fill="#3a2718" />
    <circle cx="24" cy="-28" r="7" fill="#3a2718" />
    <circle cx="0" cy="8" r="9" fill="#3a2718" />
  </g>
  <rect x="44" y="44" width="924" height="924" rx="32" fill="none" stroke="#6b4a2f" stroke-width="4" stroke-dasharray="14 10" opacity="0.6" />
</svg>`;
}

/**
 * Woodland Birthday Story
 * Subject: A wooden picnic table beneath bright yellow birthday pennants with a seven-candle cake ready in the woods.
 * Crop: Storybook scene centered on the picnic table under leafy canopy.
 * Medium: Flat vector storybook shapes in moss green, bark brown, cream and celebratory yellow/fox-orange.
 * Emotional intent: Joyful birthday anticipation and outdoor togetherness.
 */
function buildWoodlandBirthdayStorySvg() {
  const pennants = Array.from({ length: 10 }, (_, i) => {
    const x = 140 + i * 74;
    const y = 210 + Math.sin((i / 9) * Math.PI) * 54;
    const color = i % 2 === 0 ? '#f4c44e' : '#d97b2f';
    return `<polygon points="${x},${y} ${x + 56},${y} ${x + 28},${y + 64}" fill="${color}" stroke="#6b4a2f" stroke-width="2" />`;
  }).join('\n');

  const candles = Array.from({ length: 7 }, (_, i) => {
    const x = 440 + i * 22;
    return `<rect x="${x - 4}" y="470" width="8" height="44" rx="2" fill="${i % 2 === 0 ? '#bcd8e8' : '#f4c44e'}" stroke="#6b4a2f" stroke-width="1.5" />
      <path d="M ${x - 4} 466 Q ${x} 448 ${x + 4} 466 Z" fill="#d97b2f" />`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="wbs-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#bcd8e8" />
      <stop offset="65%" stop-color="#e5f0d9" />
      <stop offset="100%" stop-color="#7a9a4d" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#wbs-sky)" />
  <rect x="110" y="140" width="44" height="680" fill="#6b4a2f" />
  <rect x="858" y="140" width="44" height="680" fill="#6b4a2f" />
  <circle cx="150" cy="140" r="120" fill="#4a6b3a" />
  <circle cx="860" cy="140" r="130" fill="#4a6b3a" />
  <path d="M 130 205 Q 506 275 882 205" fill="none" stroke="#6b4a2f" stroke-width="3" />
  ${pennants}
  <ellipse cx="506" cy="840" rx="430" ry="110" fill="#7a9a4d" />
  <g>
    <rect x="330" y="680" width="28" height="120" fill="#6b4a2f" />
    <rect x="654" y="680" width="28" height="120" fill="#6b4a2f" />
    <rect x="270" y="644" width="472" height="42" rx="6" fill="#8b5e3c" stroke="#6b4a2f" stroke-width="3" />
    <rect x="240" y="748" width="130" height="22" rx="4" fill="#8b5e3c" stroke="#6b4a2f" stroke-width="2" />
    <rect x="642" y="748" width="130" height="22" rx="4" fill="#8b5e3c" stroke="#6b4a2f" stroke-width="2" />
  </g>
  <g>
    <rect x="410" y="556" width="192" height="88" rx="12" fill="#fbf3df" stroke="#6b4a2f" stroke-width="3" />
    <rect x="426" y="514" width="160" height="46" rx="10" fill="#f6dfe4" stroke="#6b4a2f" stroke-width="3" />
    <path d="M 410 578 Q 438 604 466 578 Q 494 604 522 578 Q 550 604 578 578 L 602 578 L 602 556 L 410 556 Z" fill="#d97b2f" opacity="0.75" />
    ${candles}
  </g>
  <rect x="44" y="44" width="924" height="924" rx="32" fill="none" stroke="#6b4a2f" stroke-width="4" stroke-dasharray="14 10" opacity="0.6" />
</svg>`;
}

const specs = [
  { id: 'mysuru-royal-details', build: buildMysuruRoyalDetailsSvg },
  { id: 'mysuru-royal-story', build: buildMysuruRoyalStorySvg },
  { id: 'lotus-lights-details', build: buildLotusLightsDetailsSvg },
  { id: 'lotus-lights-story', build: buildLotusLightsStorySvg },
  { id: 'mallige-morning-details', build: buildMalligeMorningDetailsSvg },
  { id: 'mallige-morning-story', build: buildMalligeMorningStorySvg },
  { id: 'woodland-birthday-details', build: buildWoodlandBirthdayDetailsSvg },
  { id: 'woodland-birthday-story', build: buildWoodlandBirthdayStorySvg },
];

async function main() {
  await mkdir(outDir, { recursive: true });
  for (const { id, build } of specs) {
    const svgBuffer = Buffer.from(build(), 'utf8');
    const mainPath = resolve(outDir, `${id}.webp`);
    const smallPath = resolve(outDir, `${id}-small.webp`);

    await sharp(svgBuffer).resize(506, 506).webp({ quality: 90 }).toFile(mainPath);
    await sharp(svgBuffer).resize(380, 380).webp({ quality: 88 }).toFile(smallPath);

    for (const filePath of [mainPath, smallPath]) {
      const meta = await sharp(filePath).metadata();
      console.log(`${filePath}: ${meta.format} ${meta.width}x${meta.height}`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
