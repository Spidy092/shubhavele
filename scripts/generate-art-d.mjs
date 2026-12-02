import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const outDir = resolve(rootDir, 'public/art');

function polar(cx, cy, r, deg) {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

/**
 * Art direction — sealed-gold-letter:
 * Subject: Ivory cotton letter paper on a deep crimson desk blotter, sealed with a
 *   crimson-and-gold wax seal and radial filigree, beside an ornate brass letter-opener
 *   and dried crimson roses with sage stems.
 * Crop: Overhead square flat-lay (1012x1012 viewBox) inside a double gold rule frame.
 * Medium: Flat geometric vector art in crimson (#7a1f2b), gold (#d4a64a), and ivory (#fbf5ea).
 * Emotional intent: Tactile heirloom stationery and unhurried letterpress intimacy.
 */
function buildSealedGoldLetterSvg() {
  const sealNotches = Array.from({ length: 20 }, (_, i) => {
    const a = i * 18;
    const r = i % 2 === 0 ? 104 : 96;
    const [x, y] = polar(480, 560, r, a);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="#7a1f2b" stroke="#d4a64a" stroke-width="1.5" />`;
  }).join('\n');

  const filigree = Array.from({ length: 16 }, (_, i) => {
    const a = i * 22.5;
    return `<ellipse cx="480" cy="508" rx="7" ry="26" fill="none" stroke="#f3deb0" stroke-width="2" opacity="0.8" transform="rotate(${a} 480 560)" />`;
  }).join('\n');

  const driedRoses = [
    { cx: 230, cy: 760, r: 44, rot: -18 },
    { cx: 310, cy: 816, r: 34, rot: 14 },
    { cx: 764, cy: 238, r: 38, rot: 28 },
  ]
    .map(
      ({ cx, cy, r, rot }) => `
    <g transform="translate(${cx}, ${cy}) rotate(${rot})">
      <path d="M 0 ${r} Q -18 ${r + 56} -42 ${r + 98}" fill="none" stroke="#6f724d" stroke-width="5" stroke-linecap="round" />
      <ellipse cx="-16" cy="${r + 42}" rx="18" ry="8" fill="#6f724d" transform="rotate(-32 -16 ${r + 42})" />
      <circle cx="0" cy="0" r="${r}" fill="#8f2433" stroke="#4e1019" stroke-width="2.5" />
      <circle cx="0" cy="0" r="${(r * 0.72).toFixed(1)}" fill="#a83344" />
      <path d="M ${(-r * 0.48).toFixed(1)} 0 A ${(r * 0.48).toFixed(1)} ${(r * 0.48).toFixed(1)} 0 1 1 ${(r * 0.48).toFixed(1)} 0" fill="none" stroke="#f3deb0" stroke-width="2.2" opacity="0.65" />
      <circle cx="0" cy="0" r="${(r * 0.34).toFixed(1)}" fill="#691622" />
    </g>`,
    )
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <radialGradient id="sgl-bg" cx="50%" cy="46%" r="65%">
      <stop offset="0%" stop-color="#8b2533" />
      <stop offset="60%" stop-color="#6a1824" />
      <stop offset="100%" stop-color="#420c14" />
    </radialGradient>
    <linearGradient id="sgl-paper" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fffdf8" />
      <stop offset="65%" stop-color="#f7efe1" />
      <stop offset="100%" stop-color="#eadbc3" />
    </linearGradient>
    <linearGradient id="sgl-brass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fae4b2" />
      <stop offset="48%" stop-color="#d4a64a" />
      <stop offset="100%" stop-color="#8b5e18" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#sgl-bg)" />
  <rect x="42" y="42" width="928" height="928" fill="none" stroke="#d4a64a" stroke-width="3" opacity="0.75" />
  <rect x="58" y="58" width="896" height="896" fill="none" stroke="#f3deb0" stroke-width="1.2" opacity="0.45" />

  <!-- Subtle background sheet -->
  <g transform="rotate(-7 480 490)">
    <rect x="190" y="160" width="580" height="680" rx="6" fill="#2b070d" opacity="0.35" transform="translate(12 16)" />
    <rect x="190" y="160" width="580" height="680" rx="6" fill="#efe3cf" stroke="#c8a86b" stroke-width="2" />
    <line x1="250" y1="246" x2="540" y2="246" stroke="#c8a86b" stroke-width="2" opacity="0.6" />
    <line x1="250" y1="278" x2="480" y2="278" stroke="#c8a86b" stroke-width="2" opacity="0.45" />
  </g>

  <!-- Main ivory envelope / letter -->
  <g transform="rotate(3 480 510)">
    <rect x="176" y="230" width="608" height="530" rx="8" fill="#2b070d" opacity="0.35" transform="translate(10 14)" />
    <rect x="176" y="230" width="608" height="530" rx="8" fill="url(#sgl-paper)" stroke="#d4a64a" stroke-width="3" />
    <rect x="198" y="252" width="564" height="486" rx="4" fill="none" stroke="#7a1f2b" stroke-width="1.4" opacity="0.35" />
    <!-- Letterpress lines at top -->
    <line x1="330" y1="300" x2="630" y2="300" stroke="#7a1f2b" stroke-width="2" opacity="0.45" />
    <line x1="380" y1="326" x2="580" y2="326" stroke="#d4a64a" stroke-width="2" opacity="0.7" />
    <!-- Envelope folds -->
    <polygon points="176,230 784,230 480,552" fill="#f3e7d4" stroke="#d4a64a" stroke-width="2.5" />
    <polygon points="176,760 784,760 480,540" fill="#efe0c8" stroke="#c89e4c" stroke-width="2" />
    <line x1="176" y1="230" x2="480" y2="552" stroke="#d4a64a" stroke-width="2.5" />
    <line x1="784" y1="230" x2="480" y2="552" stroke="#d4a64a" stroke-width="2.5" />
  </g>

  <!-- Crimson wax seal with gold filigree -->
  <circle cx="486" cy="568" r="118" fill="#2b070d" opacity="0.38" />
  ${sealNotches}
  <circle cx="480" cy="560" r="96" fill="#7a1f2b" stroke="#d4a64a" stroke-width="3.5" />
  <circle cx="480" cy="560" r="78" fill="none" stroke="#f3deb0" stroke-width="2.2" opacity="0.85" />
  ${filigree}
  <circle cx="480" cy="560" r="36" fill="url(#sgl-brass)" stroke="#4e1019" stroke-width="2.5" />
  <polygon points="480,536 488,552 505,554 492,566 495,582 480,574 465,582 468,566 455,554 472,552" fill="#7a1f2b" />

  <!-- Brass letter-opener -->
  <g transform="translate(768, 560) rotate(-22)">
    <ellipse cx="4" cy="8" rx="18" ry="230" fill="#2b070d" opacity="0.35" />
    <path d="M 0 -220 L 14 -20 L 8 40 L -8 40 L -14 -20 Z" fill="url(#sgl-brass)" stroke="#5c3d0c" stroke-width="2.5" />
    <line x1="0" y1="-210" x2="0" y2="30" stroke="#fff4d2" stroke-width="2" opacity="0.65" />
    <rect x="-24" y="34" width="48" height="16" rx="6" fill="#d4a64a" stroke="#5c3d0c" stroke-width="2.5" />
    <path d="M -12 50 L 12 50 L 16 186 Q 0 212 -16 186 Z" fill="#4e1019" stroke="#d4a64a" stroke-width="3" />
    <circle cx="0" cy="196" r="14" fill="url(#sgl-brass)" stroke="#5c3d0c" stroke-width="2" />
  </g>

  ${driedRoses}
</svg>`;
}

/**
 * Art direction — sealed-gold-courtyard:
 * Subject: A candlelit gilded courtyard at dusk with scalloped cream drapes, crimson-and-gold
 *   arched colonnade bays, glowing hanging brass lanterns, and stepped pillar candles.
 * Crop: Symmetrical architectural vista within 1012x1012 viewBox.
 * Medium: Flat geometric vector art in crimson (#7a1f2b), gold (#d4a64a), cream (#fbf5ea),
 *   and twilight plum (#2b111d).
 * Emotional intent: Warm evening hospitality under glowing lanterns and candlelight.
 */
function buildSealedGoldCourtyardSvg() {
  const arches = [0, 1, 2]
    .map((i) => {
      const cx = 253 + i * 253;
      return `
      <path d="M ${cx - 102} 810 L ${cx - 102} 490 C ${cx - 102} 365 ${cx - 55} 312 ${cx} 302 C ${cx + 55} 312 ${cx + 102} 365 ${cx + 102} 490 L ${cx + 102} 810 Z" fill="#4e1019" stroke="#d4a64a" stroke-width="5" />
      <path d="M ${cx - 82} 810 L ${cx - 82} 496 C ${cx - 82} 388 ${cx - 42} 342 ${cx} 334 C ${cx + 42} 342 ${cx + 82} 388 ${cx + 82} 496 L ${cx + 82} 810 Z" fill="#2a0a13" stroke="#f3deb0" stroke-width="2" opacity="0.85" />`;
    })
    .join('\n');

  const drapes = [0, 1, 2, 3]
    .map((i) => {
      const x1 = 110 + i * 198;
      const x2 = x1 + 198;
      const mx = (x1 + x2) / 2;
      return `<path d="M ${x1} 236 Q ${mx} 324 ${x2} 236 L ${x2} 254 Q ${mx} 348 ${x1} 254 Z" fill="#fbf5ea" stroke="#d4a64a" stroke-width="2.5" opacity="0.95" />`;
    })
    .join('\n');

  const lanterns = [253, 506, 759]
    .map(
      (x, idx) => `
    <line x1="${x}" y1="260" x2="${x}" y2="${idx === 1 ? 378 : 398}" stroke="#d4a64a" stroke-width="3" />
    <circle cx="${x}" cy="${idx === 1 ? 430 : 446}" r="52" fill="#f5b921" opacity="0.18" />
    <polygon points="${x},${idx === 1 ? 378 : 398} ${x + 26},${idx === 1 ? 410 : 430} ${x + 18},${idx === 1 ? 464 : 482} ${x - 18},${idx === 1 ? 464 : 482} ${x - 26},${idx === 1 ? 410 : 430}" fill="#4e1019" stroke="#f3deb0" stroke-width="3" />
    <ellipse cx="${x}" cy="${idx === 1 ? 428 : 446}" rx="10" ry="18" fill="#ffe18c" />
    <ellipse cx="${x}" cy="${idx === 1 ? 426 : 444}" rx="5" ry="9" fill="#fffdf8" />`,
    )
    .join('\n');

  const candles = [166, 224, 344, 668, 788, 846]
    .map((x, idx) => {
      const h = 48 + (idx % 2) * 26;
      const y = 856 - h;
      return `
      <rect x="${x - 14}" y="${y}" width="28" height="${h}" rx="3" fill="#fbf5ea" stroke="#d4a64a" stroke-width="2" />
      <rect x="${x - 18}" y="854" width="36" height="10" rx="2" fill="#d4a64a" />
      <ellipse cx="${x}" cy="${y - 14}" rx="7" ry="13" fill="#f5b921" />
      <ellipse cx="${x}" cy="${y - 12}" rx="3.5" ry="7" fill="#fffdf8" />`;
    })
    .join('\n');

  const stars = [
    [180, 130], [290, 96], [420, 148], [620, 118], [740, 142], [835, 102],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" fill="#f3deb0" opacity="0.8" />`)
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="sgc-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#240c16" />
      <stop offset="52%" stop-color="#4e1623" />
      <stop offset="100%" stop-color="#8a323e" />
    </linearGradient>
    <linearGradient id="sgc-floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f2e4cc" />
      <stop offset="100%" stop-color="#d4b98d" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#sgc-sky)" />
  ${stars}
  <!-- Crescent moon -->
  <circle cx="506" cy="134" r="38" fill="#fae4b2" />
  <circle cx="520" cy="126" r="32" fill="#2c0e1a" />

  <!-- Courtyard structure -->
  <rect x="108" y="230" width="796" height="580" fill="#7a1f2b" stroke="#d4a64a" stroke-width="4" />
  <rect x="92" y="210" width="828" height="32" rx="4" fill="#d4a64a" stroke="#4e1019" stroke-width="2.5" />
  ${arches}
  ${drapes}
  ${lanterns}

  <!-- Side cream curtains -->
  <path d="M 108 240 L 182 240 Q 150 520 132 810 L 108 810 Z" fill="#fbf5ea" opacity="0.92" stroke="#d4a64a" stroke-width="2" />
  <path d="M 904 240 L 830 240 Q 862 520 880 810 L 904 810 Z" fill="#fbf5ea" opacity="0.92" stroke="#d4a64a" stroke-width="2" />

  <!-- Courtyard terrace & steps -->
  <rect x="86" y="810" width="840" height="54" fill="url(#sgc-floor)" stroke="#d4a64a" stroke-width="3" />
  <rect x="64" y="864" width="884" height="44" fill="#7a1f2b" stroke="#d4a64a" stroke-width="3" />
  <rect x="44" y="908" width="924" height="60" fill="#4e1019" />
  ${candles}

  <rect x="40" y="40" width="932" height="932" fill="none" stroke="#d4a64a" stroke-width="3" opacity="0.65" />
</svg>`;
}

/**
 * Art direction — sealed-gold-story:
 * Subject: A neat stack of three ivory deckle-edge letters bound with crimson ribbon and a gold
 *   wax seal, resting beside an upright brass-and-rosewood wax seal stamp and droplets of gold wax.
 * Crop: Centered tabletop vignette within 1012x1012 ivory letterpress mat and crimson border.
 * Medium: Flat geometric vector art in ivory (#fbf5ea), crimson (#7a1f2b), and gold (#d4a64a).
 * Emotional intent: Two years of correspondence crossing between Bengaluru and Pune, tied until the seal breaks.
 */
function buildSealedGoldStorySvg() {
  const waxDrops = [
    [232, 796, 16],
    [274, 814, 11],
    [618, 822, 13],
  ]
    .map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#d4a64a" stroke="#7a1f2b" stroke-width="2" />`)
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="sgs-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fbf5ea" />
      <stop offset="100%" stop-color="#efe2cb" />
    </linearGradient>
    <linearGradient id="sgs-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fae4b2" />
      <stop offset="50%" stop-color="#d4a64a" />
      <stop offset="100%" stop-color="#8b5e18" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#sgs-bg)" />
  <rect x="44" y="44" width="924" height="924" fill="none" stroke="#7a1f2b" stroke-width="4" opacity="0.7" />
  <rect x="64" y="64" width="884" height="884" fill="none" stroke="#d4a64a" stroke-width="2" opacity="0.7" />

  <!-- Arch motif behind letters -->
  <path d="M 190 830 L 190 420 C 190 250 326 160 506 150 C 686 160 822 250 822 420 L 822 830 Z" fill="#7a1f2b" opacity="0.08" stroke="#d4a64a" stroke-width="2" />

  <!-- Tabletop shadow -->
  <ellipse cx="480" cy="790" rx="310" ry="38" fill="#4e1019" opacity="0.16" />

  <!-- Stack of three letters -->
  <g transform="rotate(-4 430 620)">
    <rect x="176" y="590" width="510" height="186" rx="6" fill="#e5d3b5" stroke="#7a1f2b" stroke-width="2.5" />
    <line x1="176" y1="628" x2="686" y2="628" stroke="#c8ab7b" stroke-width="2" />
  </g>
  <g transform="rotate(2 430 560)">
    <rect x="184" y="510" width="510" height="186" rx="6" fill="#f3e6d0" stroke="#7a1f2b" stroke-width="2.5" />
    <line x1="184" y1="548" x2="694" y2="548" stroke="#c8ab7b" stroke-width="2" />
  </g>
  <g>
    <rect x="190" y="388" width="510" height="260" rx="8" fill="#fffdf8" stroke="#7a1f2b" stroke-width="3" />
    <rect x="210" y="408" width="470" height="220" rx="4" fill="none" stroke="#d4a64a" stroke-width="1.8" />
    <!-- Postmark circle top-right -->
    <circle cx="604" cy="462" r="32" fill="none" stroke="#7a1f2b" stroke-width="2" opacity="0.45" />
    <circle cx="604" cy="462" r="24" fill="none" stroke="#7a1f2b" stroke-width="1.2" opacity="0.45" />
    <line x1="560" y1="456" x2="648" y2="456" stroke="#7a1f2b" stroke-width="1.5" opacity="0.45" />
    <line x1="560" y1="468" x2="648" y2="468" stroke="#7a1f2b" stroke-width="1.5" opacity="0.45" />
    <!-- Envelope flap -->
    <polygon points="190,388 700,388 445,528" fill="#f6ecdc" stroke="#d4a64a" stroke-width="2.5" />
  </g>

  <!-- Crimson ribbon wrapping the stack -->
  <rect x="424" y="384" width="42" height="398" fill="#7a1f2b" stroke="#4e1019" stroke-width="2" />
  <rect x="434" y="384" width="22" height="398" fill="#942636" />
  <rect x="186" y="498" width="518" height="36" fill="#7a1f2b" stroke="#4e1019" stroke-width="2" />
  <rect x="186" y="507" width="518" height="18" fill="#942636" />

  <!-- Ribbon tails -->
  <path d="M 426 534 L 350 612 L 382 618 L 434 544 Z" fill="#7a1f2b" stroke="#4e1019" stroke-width="2" />
  <path d="M 464 534 L 542 612 L 510 618 L 456 544 Z" fill="#7a1f2b" stroke="#4e1019" stroke-width="2" />

  <!-- Gold wax seal on ribbon intersection -->
  <circle cx="445" cy="516" r="56" fill="#4e1019" opacity="0.28" transform="translate(4 6)" />
  <circle cx="445" cy="516" r="54" fill="url(#sgs-gold)" stroke="#4e1019" stroke-width="3" />
  <circle cx="445" cy="516" r="38" fill="none" stroke="#7a1f2b" stroke-width="2.5" />
  <circle cx="445" cy="516" r="16" fill="#7a1f2b" />
  <circle cx="445" cy="516" r="6" fill="#fae4b2" />

  <!-- Upright brass & rosewood wax seal stamp -->
  <g transform="translate(772, 650)">
    <ellipse cx="0" cy="116" rx="68" ry="18" fill="#4e1019" opacity="0.24" />
    <ellipse cx="0" cy="108" rx="62" ry="18" fill="url(#sgs-gold)" stroke="#4e1019" stroke-width="3" />
    <rect x="-42" y="76" width="84" height="32" fill="url(#sgs-gold)" stroke="#4e1019" stroke-width="2.5" />
    <ellipse cx="0" cy="76" rx="42" ry="12" fill="#fae4b2" stroke="#4e1019" stroke-width="2" />
    <path d="M -20 74 L -14 -40 Q -48 -110 0 -146 Q 48 -110 14 -40 L 20 74 Z" fill="#5e1620" stroke="#d4a64a" stroke-width="3" />
    <ellipse cx="0" cy="-142" rx="22" ry="10" fill="#7a1f2b" stroke="#d4a64a" stroke-width="2" />
  </g>

  ${waxDrops}
</svg>`;
}

/**
 * Art direction — peacock-feather:
 * Subject: A large peacock feather drawn in deep teal, peacock green, aqua, and gold ink
 *   on warm cream watercolor paper, accompanied by a small teal inkwell and brass dip pen.
 * Crop: Diagonal study inside a 1012x1012 square framed by a fine teal-and-gold hairline.
 * Medium: Flat geometric vector art in deep teal (#0e4f5c), peacock green (#14655a),
 *   aqua (#4ab5a5), gold (#d4a64a), and cream paper (#faf5eb).
 * Emotional intent: The shared still-life subject that brought Ishita and Nikhil together.
 */
function buildPeacockFeatherSvg() {
  const barbs = Array.from({ length: 28 }, (_, i) => {
    const t = i / 27;
    const bx = 250 + t * 390;
    const by = 810 - t * 470;
    const len = 80 + Math.sin(t * Math.PI) * 145;
    const color = i % 3 === 0 ? '#0e4f5c' : i % 3 === 1 ? '#14655a' : '#4ab5a5';
    const goldTip = i % 4 === 0 ? '#d4a64a' : color;
    return `
      <path d="M ${bx.toFixed(1)} ${by.toFixed(1)} Q ${(bx - len * 0.65).toFixed(1)} ${(by - len * 0.25).toFixed(1)} ${(bx - len * 0.95).toFixed(1)} ${(by - len * 0.72).toFixed(1)}" fill="none" stroke="${color}" stroke-width="4.2" stroke-linecap="round" opacity="0.88" />
      <path d="M ${bx.toFixed(1)} ${by.toFixed(1)} Q ${(bx + len * 0.25).toFixed(1)} ${(by + len * 0.65).toFixed(1)} ${(bx + len * 0.72).toFixed(1)} ${(by + len * 0.92).toFixed(1)}" fill="none" stroke="${goldTip}" stroke-width="4.2" stroke-linecap="round" opacity="0.88" />`;
  }).join('\n');

  const eyeRays = Array.from({ length: 24 }, (_, i) => {
    const a = i * 15;
    const [x1, y1] = polar(635, 345, 118, a);
    const [x2, y2] = polar(635, 345, 178, a);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${i % 2 === 0 ? '#d4a64a' : '#4ab5a5'}" stroke-width="3" stroke-linecap="round" opacity="0.72" />`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <radialGradient id="pf-paper" cx="50%" cy="48%" r="70%">
      <stop offset="0%" stop-color="#fffdf6" />
      <stop offset="70%" stop-color="#f6efe0" />
      <stop offset="100%" stop-color="#e8dcc4" />
    </radialGradient>
    <linearGradient id="pf-gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f4dc9c" />
      <stop offset="55%" stop-color="#d4a64a" />
      <stop offset="100%" stop-color="#9b7021" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#pf-paper)" />
  <rect x="40" y="40" width="932" height="932" fill="none" stroke="#0e4f5c" stroke-width="3.5" opacity="0.78" />
  <rect x="58" y="58" width="896" height="896" fill="none" stroke="#d4a64a" stroke-width="2" opacity="0.8" />

  <!-- Faint geometric construction arcs -->
  <circle cx="635" cy="345" r="228" fill="none" stroke="#4ab5a5" stroke-width="1.5" stroke-dasharray="8 8" opacity="0.45" />
  <circle cx="635" cy="345" r="268" fill="none" stroke="#d4a64a" stroke-width="1.2" opacity="0.35" />

  <!-- Feather barbs along shaft -->
  ${barbs}

  <!-- Central feather eye -->
  ${eyeRays}
  <ellipse cx="635" cy="345" rx="126" ry="152" transform="rotate(38 635 345)" fill="#14655a" stroke="#d4a64a" stroke-width="4" opacity="0.95" />
  <ellipse cx="635" cy="345" rx="96" ry="118" transform="rotate(38 635 345)" fill="url(#pf-gold)" />
  <ellipse cx="635" cy="345" rx="70" ry="88" transform="rotate(38 635 345)" fill="#4ab5a5" stroke="#0e4f5c" stroke-width="3" />
  <ellipse cx="632" cy="348" rx="44" ry="56" transform="rotate(38 632 348)" fill="#0e4f5c" />
  <path d="M 612 320 A 32 38 0 1 1 654 374 L 632 348 Z" fill="#062830" />
  <circle cx="648" cy="322" r="9" fill="#fffdf6" opacity="0.85" />

  <!-- Quill shaft -->
  <path d="M 192 872 Q 418 598 635 345" fill="none" stroke="#d4a64a" stroke-width="9" stroke-linecap="round" />
  <path d="M 192 872 Q 418 598 635 345" fill="none" stroke="#f7e7b8" stroke-width="3" stroke-linecap="round" />

  <!-- Teal inkwell in bottom-right -->
  <g transform="translate(796, 804)">
    <ellipse cx="0" cy="48" rx="58" ry="14" fill="#0e4f5c" opacity="0.18" />
    <rect x="-42" y="-12" width="84" height="58" rx="14" fill="#0e4f5c" stroke="#d4a64a" stroke-width="3" />
    <rect x="-24" y="-34" width="48" height="24" rx="5" fill="#14655a" stroke="#d4a64a" stroke-width="2.5" />
    <ellipse cx="0" cy="-34" rx="20" ry="6" fill="#062830" />
    <circle cx="0" cy="18" r="16" fill="#4ab5a5" stroke="#f4dc9c" stroke-width="2" />
  </g>
</svg>`;
}

/**
 * Art direction — peacock-hall:
 * Subject: Interior of The Peacock Hall in deep teal and peacock green with three gilded arches,
 *   draped peacock-feather garlands, glowing aqua-and-gold lanterns, and an inlaid marble aisle.
 * Crop: Symmetrical architectural vista within 1012x1012 viewBox.
 * Medium: Flat geometric vector art in deep teal (#0e4f5c), peacock green (#14655a),
 *   aqua (#4ab5a5), and brushed gold (#d4a64a).
 * Emotional intent: Grand ceremonial hall illuminated by gold arches and feather garlands.
 */
function buildPeacockHallSvg() {
  const pillars = [120, 354, 658, 892]
    .map(
      (x) => `
    <rect x="${x - 22}" y="260" width="44" height="530" fill="#0b3d48" stroke="#d4a64a" stroke-width="3" />
    <rect x="${x - 30}" y="244" width="60" height="24" rx="4" fill="#d4a64a" />
    <rect x="${x - 30}" y="776" width="60" height="24" rx="4" fill="#d4a64a" />`,
    )
    .join('\n');

  const arches = [
    { cx: 237, w: 96, top: 326 },
    { cx: 506, w: 132, top: 274 },
    { cx: 775, w: 96, top: 326 },
  ]
    .map(
      ({ cx, w, top }) => `
    <path d="M ${cx - w} 790 L ${cx - w} 470 Q ${cx - w} ${top + 52} ${cx} ${top} Q ${cx + w} ${top + 52} ${cx + w} 470 L ${cx + w} 790 Z" fill="#062830" stroke="#d4a64a" stroke-width="5" />
    <path d="M ${cx - w + 18} 790 L ${cx - w + 18} 476 Q ${cx - w + 18} ${top + 72} ${cx} ${top + 24} Q ${cx + w - 18} ${top + 72} ${cx + w - 18} 476 L ${cx + w - 18} 790 Z" fill="#0a3944" stroke="#4ab5a5" stroke-width="2" opacity="0.85" />`,
    )
    .join('\n');

  const featherGarlands = [0, 1, 2]
    .map((i) => {
      const x1 = 120 + i * 257;
      const x2 = x1 + 257;
      const mx = (x1 + x2) / 2;
      const drops = [0.22, 0.38, 0.5, 0.62, 0.78]
        .map((t) => {
          const px = x1 + (x2 - x1) * t;
          const py = 248 + 4 * t * (1 - t) * 76;
          return `
          <ellipse cx="${px.toFixed(1)}" cy="${(py + 22).toFixed(1)}" rx="11" ry="18" fill="#14655a" stroke="#d4a64a" stroke-width="2" />
          <circle cx="${px.toFixed(1)}" cy="${(py + 24).toFixed(1)}" r="6" fill="#4ab5a5" />
          <circle cx="${px.toFixed(1)}" cy="${(py + 25).toFixed(1)}" r="2.8" fill="#062830" />`;
        })
        .join('\n');
      return `
        <path d="M ${x1} 248 Q ${mx} 324 ${x2} 248" fill="none" stroke="#d4a64a" stroke-width="4" />
        ${drops}`;
    })
    .join('\n');

  const lanterns = [
    { x: 237, y: 406 },
    { x: 506, y: 368 },
    { x: 775, y: 406 },
  ]
    .map(
      ({ x, y }) => `
    <line x1="${x}" y1="296" x2="${x}" y2="${y}" stroke="#d4a64a" stroke-width="3" />
    <circle cx="${x}" cy="${y + 42}" r="54" fill="#4ab5a5" opacity="0.18" />
    <polygon points="${x},${y} ${x + 24},${y + 28} ${x + 16},${y + 78} ${x - 16},${y + 78} ${x - 24},${y + 28}" fill="#0e4f5c" stroke="#d4a64a" stroke-width="3" />
    <ellipse cx="${x}" cy="${y + 44}" rx="10" ry="18" fill="#f4dc9c" />
    <ellipse cx="${x}" cy="${y + 42}" rx="5" ry="9" fill="#ffffff" />`,
    )
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="ph-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#06262e" />
      <stop offset="55%" stop-color="#0e4f5c" />
      <stop offset="100%" stop-color="#14655a" />
    </linearGradient>
    <linearGradient id="ph-floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0a3944" />
      <stop offset="100%" stop-color="#052128" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#ph-bg)" />

  <!-- Ceiling cornice -->
  <rect x="78" y="132" width="856" height="96" fill="#093640" stroke="#d4a64a" stroke-width="3.5" />
  <circle cx="506" cy="180" r="34" fill="#14655a" stroke="#d4a64a" stroke-width="3" />
  <circle cx="506" cy="180" r="18" fill="#4ab5a5" />
  <circle cx="506" cy="180" r="8" fill="#062830" />

  <!-- Arches and columns -->
  ${arches}
  ${pillars}

  <!-- Central glowing peacock mandala window -->
  <circle cx="506" cy="594" r="78" fill="none" stroke="#d4a64a" stroke-width="2.5" opacity="0.7" />
  <circle cx="506" cy="594" r="52" fill="#14655a" stroke="#4ab5a5" stroke-width="2" opacity="0.65" />
  <circle cx="506" cy="594" r="24" fill="#d4a64a" opacity="0.75" />

  <!-- Garlands & hanging lanterns -->
  ${featherGarlands}
  ${lanterns}

  <!-- Marble hall floor & golden aisle -->
  <rect x="64" y="790" width="884" height="162" fill="url(#ph-floor)" stroke="#d4a64a" stroke-width="3" />
  <polygon points="410,790 602,790 706,952 306,952" fill="#14655a" stroke="#d4a64a" stroke-width="2.5" opacity="0.85" />
  <line x1="506" y1="790" x2="506" y2="952" stroke="#4ab5a5" stroke-width="2" opacity="0.5" />

  <!-- Border -->
  <rect x="40" y="40" width="932" height="932" fill="none" stroke="#d4a64a" stroke-width="3" opacity="0.75" />
</svg>`;
}

/**
 * Art direction — peacock-story:
 * Subject: Two open artist sketchbooks resting side by side on a deep teal studio table,
 *   their spreads united by a shared peacock-feather ink drawing in teal and gold, with two pencils.
 * Crop: Overhead tabletop vignette inside 1012x1012 viewBox.
 * Medium: Flat geometric vector art in deep teal (#0e4f5c), peacock green (#14655a),
 *   aqua (#4ab5a5), gold (#d4a64a), and cream paper (#faf5eb).
 * Emotional intent: Two art students sketching the same peacock feather from opposite ends of the room.
 */
function buildPeacockStorySvg() {
  const sharedBarbs = Array.from({ length: 14 }, (_, i) => {
    const t = i / 13;
    const x = 350 + t * 310;
    const y = 590 - t * 170;
    const c = i % 2 === 0 ? '#14655a' : '#4ab5a5';
    return `
      <path d="M ${x.toFixed(1)} ${y.toFixed(1)} Q ${(x - 36).toFixed(1)} ${(y - 46).toFixed(1)} ${(x - 62).toFixed(1)} ${(y - 74).toFixed(1)}" fill="none" stroke="${c}" stroke-width="3.5" stroke-linecap="round" />
      <path d="M ${x.toFixed(1)} ${y.toFixed(1)} Q ${(x + 28).toFixed(1)} ${(y + 44).toFixed(1)} ${(x + 56).toFixed(1)} ${(y + 68).toFixed(1)}" fill="none" stroke="#d4a64a" stroke-width="3.2" stroke-linecap="round" />`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <radialGradient id="ps-bg" cx="50%" cy="48%" r="65%">
      <stop offset="0%" stop-color="#14655a" />
      <stop offset="62%" stop-color="#0e4f5c" />
      <stop offset="100%" stop-color="#062830" />
    </radialGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#ps-bg)" />
  <rect x="42" y="42" width="928" height="928" fill="none" stroke="#d4a64a" stroke-width="3" opacity="0.72" />
  <rect x="60" y="60" width="892" height="892" fill="none" stroke="#4ab5a5" stroke-width="1.5" opacity="0.45" />

  <!-- Left sketchbook (tilted slightly) -->
  <g transform="translate(308, 490) rotate(-6)">
    <rect x="-176" y="-232" width="352" height="464" rx="10" fill="#041b21" opacity="0.4" transform="translate(8 12)" />
    <rect x="-176" y="-232" width="352" height="464" rx="10" fill="#d4a64a" stroke="#062830" stroke-width="3" />
    <rect x="-162" y="-218" width="324" height="436" rx="6" fill="#faf5eb" />
    <line x1="0" y1="-218" x2="0" y2="218" stroke="#d4c7ac" stroke-width="3" />
    <line x1="-132" y1="-166" x2="-30" y2="-166" stroke="#4ab5a5" stroke-width="2" opacity="0.55" />
    <line x1="-132" y1="-146" x2="-52" y2="-146" stroke="#d4a64a" stroke-width="2" opacity="0.65" />
  </g>

  <!-- Right sketchbook (tilted slightly opposite) -->
  <g transform="translate(700, 504) rotate(5)">
    <rect x="-176" y="-232" width="352" height="464" rx="10" fill="#041b21" opacity="0.4" transform="translate(8 12)" />
    <rect x="-176" y="-232" width="352" height="464" rx="10" fill="#14655a" stroke="#d4a64a" stroke-width="3" />
    <rect x="-162" y="-218" width="324" height="436" rx="6" fill="#fffdf6" />
    <line x1="0" y1="-218" x2="0" y2="218" stroke="#d4c7ac" stroke-width="3" />
    <line x1="34" y1="158" x2="132" y2="158" stroke="#0e4f5c" stroke-width="2" opacity="0.45" />
    <line x1="34" y1="178" x2="112" y2="178" stroke="#d4a64a" stroke-width="2" opacity="0.65" />
  </g>

  <!-- Shared peacock feather drawing spanning across both open sketchbooks -->
  ${sharedBarbs}
  <path d="M 278 632 Q 460 520 676 410" fill="none" stroke="#d4a64a" stroke-width="7" stroke-linecap="round" />
  <ellipse cx="688" cy="404" rx="74" ry="88" transform="rotate(58 688 404)" fill="#14655a" stroke="#d4a64a" stroke-width="3.5" />
  <ellipse cx="688" cy="404" rx="52" ry="64" transform="rotate(58 688 404)" fill="#d4a64a" />
  <ellipse cx="688" cy="404" rx="34" ry="44" transform="rotate(58 688 404)" fill="#4ab5a5" stroke="#0e4f5c" stroke-width="2.5" />
  <ellipse cx="688" cy="404" rx="18" ry="24" transform="rotate(58 688 404)" fill="#062830" />

  <!-- Two artist pencils -->
  <g transform="translate(274, 796) rotate(-18)">
    <rect x="-130" y="-8" width="240" height="16" rx="3" fill="#4ab5a5" stroke="#062830" stroke-width="2" />
    <polygon points="110,-8 138,0 110,8" fill="#f4dc9c" stroke="#062830" stroke-width="2" />
    <polygon points="128,-3 138,0 128,3" fill="#062830" />
  </g>
  <g transform="translate(724, 804) rotate(14)">
    <rect x="-130" y="-8" width="240" height="16" rx="3" fill="#d4a64a" stroke="#062830" stroke-width="2" />
    <polygon points="-130,-8 -158,0 -130,8" fill="#faf5eb" stroke="#062830" stroke-width="2" />
    <polygon points="-148,-3 -158,0 -148,3" fill="#062830" />
  </g>
</svg>`;
}

/**
 * Art direction — little-moon-stars:
 * Subject: A luminous silver crescent moon suspended in a deep night navy sky, surrounded by
 *   scattered four-point silver and pale-gold stars, faint constellation lines, and soft
 *   lavender and soft-blue clouds drifting across the base.
 * Crop: Centered nocturnal sky square (1012x1012 viewBox) with fine silver-lavender rules.
 * Medium: Flat geometric vector art in night navy (#1b2340), lavender (#b9a8e3), silver (#e8e6f2),
 *   soft blue (#7fa8d9), and warm starlight (#f5e5b8).
 * Emotional intent: A calm, dreamy lullaby sky waiting for a new arrival.
 */
function buildLittleMoonStarsSvg() {
  const starPoints = [
    [220, 210, 18, '#f5e5b8'],
    [786, 200, 16, '#e8e6f2'],
    [164, 460, 14, '#e8e6f2'],
    [840, 442, 18, '#f5e5b8'],
    [326, 152, 12, '#b9a8e3'],
    [682, 138, 13, '#f5e5b8'],
    [270, 584, 15, '#e8e6f2'],
    [742, 566, 14, '#b9a8e3'],
  ];

  const sparkles = starPoints
    .map(
      ([x, y, s, fill]) =>
        `<path d="M ${x} ${y - s} Q ${x} ${y} ${x + s} ${y} Q ${x} ${y} ${x} ${y + s} Q ${x} ${y} ${x - s} ${y} Q ${x} ${y} ${x} ${y - s} Z" fill="${fill}" opacity="0.92" />`,
    )
    .join('\n');

  const dustDots = [
    [140, 140, 3], [290, 270, 2.5], [390, 118, 3], [590, 128, 2.5], [730, 290, 3.5],
    [872, 160, 3], [888, 310, 2.5], [130, 340, 2.8], [210, 660, 3], [360, 520, 2.5],
    [640, 520, 2.5], [812, 630, 3], [460, 180, 2], [560, 610, 2.5], [690, 410, 2.2],
  ]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#e8e6f2" opacity="0.72" />`)
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <radialGradient id="lms-sky" cx="50%" cy="38%" r="68%">
      <stop offset="0%" stop-color="#2a3562" />
      <stop offset="56%" stop-color="#1b2340" />
      <stop offset="100%" stop-color="#0f1428" />
    </radialGradient>
    <radialGradient id="lms-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#e8e6f2" stop-opacity="0.34" />
      <stop offset="55%" stop-color="#b9a8e3" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#1b2340" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="lms-moon" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="58%" stop-color="#e8e6f2" />
      <stop offset="100%" stop-color="#b9a8e3" />
    </linearGradient>
    <linearGradient id="lms-cloud-back" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#7fa8d9" stop-opacity="0.72" />
      <stop offset="100%" stop-color="#3c4f82" stop-opacity="0.92" />
    </linearGradient>
    <linearGradient id="lms-cloud-front" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#d5ccf0" />
      <stop offset="55%" stop-color="#b9a8e3" />
      <stop offset="100%" stop-color="#7c87bf" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#lms-sky)" />

  <!-- Faint constellation lines -->
  <polyline points="220,210 326,152 460,180" fill="none" stroke="#7fa8d9" stroke-width="1.4" stroke-dasharray="5 6" opacity="0.45" />
  <polyline points="682,138 786,200 840,442" fill="none" stroke="#b9a8e3" stroke-width="1.4" stroke-dasharray="5 6" opacity="0.4" />

  <!-- Moon halo and crescent -->
  <circle cx="506" cy="368" r="248" fill="url(#lms-halo)" />
  <circle cx="506" cy="368" r="174" fill="none" stroke="#b9a8e3" stroke-width="1.5" stroke-dasharray="6 8" opacity="0.4" />
  <path d="M 548 214 A 152 152 0 1 0 644 452 A 120 120 0 1 1 548 214 Z" fill="url(#lms-moon)" />

  <!-- Hanging star charm from the crescent tip -->
  <line x1="542" y1="224" x2="542" y2="332" stroke="#e8e6f2" stroke-width="2" opacity="0.75" />
  <polygon points="542,332 549,348 566,350 553,361 557,378 542,369 527,378 531,361 518,350 535,348" fill="#f5e5b8" stroke="#e8e6f2" stroke-width="1.5" />

  ${dustDots}
  ${sparkles}

  <!-- Back soft-blue cloud bank -->
  <path d="M 0 740 Q 96 664 198 696 Q 272 612 396 654 Q 496 604 596 660 Q 714 606 814 674 Q 920 646 1012 720 L 1012 1012 L 0 1012 Z" fill="url(#lms-cloud-back)" />

  <!-- Front lavender cloud puffs -->
  <path d="M 0 822 Q 112 730 242 770 Q 332 696 462 746 Q 558 708 666 762 Q 778 712 886 776 Q 954 756 1012 794 L 1012 1012 L 0 1012 Z" fill="url(#lms-cloud-front)" opacity="0.94" />
  <path d="M 0 894 Q 168 830 336 868 Q 506 812 692 868 Q 852 828 1012 884 L 1012 1012 L 0 1012 Z" fill="#232e54" opacity="0.45" />

  <!-- Frame hairlines -->
  <rect x="40" y="40" width="932" height="932" fill="none" stroke="#b9a8e3" stroke-width="2.5" opacity="0.65" />
  <rect x="56" y="56" width="900" height="900" fill="none" stroke="#e8e6f2" stroke-width="1.2" opacity="0.35" />
</svg>`;
}

/**
 * Art direction — little-moon-tea:
 * Subject: A garden tea table at dusk beneath a silver crescent moon and warm string lights,
 *   set with a lavender-and-silver teapot, two teacups on saucers, and a plate of moon-shaped
 *   biscuits surrounded by dark botanical silhouettes.
 * Crop: Symmetrical dusk garden vignette (1012x1012 viewBox).
 * Medium: Flat geometric vector art in deep night navy (#1b2340), lavender (#b9a8e3),
 *   periwinkle (#9ea8e4), soft blue (#7fa8d9), silver (#e8e6f2), and biscuit cream (#f5e5b8).
 * Emotional intent: Intimate afternoon tea fading into early moonrise at Lalbagh.
 */
function buildLittleMoonTeaSvg() {
  const lanterns = [
    [156, 224], [274, 268], [392, 286], [620, 286], [738, 268], [856, 224],
  ]
    .map(
      ([x, y]) => `
    <circle cx="${x}" cy="${y}" r="22" fill="#f5e5b8" opacity="0.22" />
    <circle cx="${x}" cy="${y}" r="9" fill="#f5e5b8" stroke="#e8e6f2" stroke-width="1.5" />`,
    )
    .join('\n');

  const stars = [
    [168, 122], [296, 98], [412, 148], [624, 114], [748, 144], [860, 106],
  ]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="#e8e6f2" opacity="0.82" />`)
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="lmt-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#131932" />
      <stop offset="52%" stop-color="#1b2340" />
      <stop offset="100%" stop-color="#354678" />
    </linearGradient>
    <linearGradient id="lmt-cloth" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#e8e6f2" />
      <stop offset="65%" stop-color="#c6bce8" />
      <stop offset="100%" stop-color="#9ea8e4" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#lmt-sky)" />
  ${stars}

  <!-- Crescent moon -->
  <circle cx="506" cy="148" r="64" fill="#e8e6f2" opacity="0.12" />
  <path d="M 526 96 A 50 50 0 1 0 558 176 A 40 40 0 1 1 526 96 Z" fill="#e8e6f2" />

  <!-- Botanical garden arch & foliage silhouettes -->
  <path d="M 88 780 Q 108 320 264 176 L 88 176 Z" fill="#141b36" opacity="0.88" />
  <path d="M 924 780 Q 904 320 748 176 L 924 176 Z" fill="#141b36" opacity="0.88" />
  <path d="M 86 780 C 120 670 230 650 320 730 C 420 680 592 680 692 730 C 782 650 892 670 926 780 Z" fill="#233059" opacity="0.9" />

  <!-- Draped dusk string lights -->
  <path d="M 84 196 Q 506 340 928 196" fill="none" stroke="#b9a8e3" stroke-width="2.5" opacity="0.7" />
  ${lanterns}

  <!-- Garden table legs & draped tablecloth -->
  <rect x="488" y="694" width="36" height="176" fill="#2b3763" stroke="#7fa8d9" stroke-width="2" />
  <ellipse cx="506" cy="874" rx="146" ry="26" fill="#121830" opacity="0.55" />
  <path d="M 380 870 Q 506 840 632 870 L 584 854 L 428 854 Z" fill="#7fa8d9" />
  <path d="M 224 584 Q 506 550 788 584 L 748 730 Q 626 756 506 724 Q 386 756 264 730 Z" fill="url(#lmt-cloth)" stroke="#7fa8d9" stroke-width="3" />
  <ellipse cx="506" cy="582" rx="284" ry="44" fill="#f1eff9" stroke="#b9a8e3" stroke-width="3" />

  <!-- Teapot (left-center) -->
  <g transform="translate(370, 522)">
    <path d="M 48 -14 Q 82 -24 78 14 Q 74 42 44 34" fill="none" stroke="#e8e6f2" stroke-width="9" stroke-linecap="round" />
    <path d="M -46 6 Q -78 -16 -84 -32 L -70 -36 Q -58 -16 -38 -6 Z" fill="#b9a8e3" stroke="#5c679c" stroke-width="2" />
    <ellipse cx="0" cy="14" rx="52" ry="44" fill="#b9a8e3" stroke="#5c679c" stroke-width="2.5" />
    <ellipse cx="0" cy="-26" rx="30" ry="11" fill="#e8e6f2" stroke="#5c679c" stroke-width="2" />
    <circle cx="0" cy="-38" r="8" fill="#7fa8d9" stroke="#5c679c" stroke-width="2" />
    <path d="M 10 -2 A 16 16 0 1 0 22 24 A 13 13 0 1 1 10 -2 Z" fill="#e8e6f2" />
  </g>

  <!-- Plate of crescent-moon biscuits (center) -->
  <g transform="translate(524, 578)">
    <ellipse cx="0" cy="4" rx="76" ry="20" fill="#7fa8d9" stroke="#5c679c" stroke-width="2" />
    <ellipse cx="0" cy="0" rx="68" ry="16" fill="#e8e6f2" />
    <path d="M -22 -14 A 16 16 0 1 0 -2 10 A 13 13 0 1 1 -22 -14 Z" fill="#f5e5b8" stroke="#c8a86b" stroke-width="1.5" />
    <path d="M 6 -18 A 16 16 0 1 0 26 6 A 13 13 0 1 1 6 -18 Z" fill="#f5e5b8" stroke="#c8a86b" stroke-width="1.5" />
    <path d="M 28 -10 A 14 14 0 1 0 44 10 A 11 11 0 1 1 28 -10 Z" fill="#ead298" stroke="#c8a86b" stroke-width="1.5" />
  </g>

  <!-- Two teacups on saucers (right & front) -->
  <g transform="translate(658, 558)">
    <ellipse cx="0" cy="24" rx="34" ry="10" fill="#b9a8e3" stroke="#5c679c" stroke-width="2" />
    <path d="M -22 2 L 22 2 Q 20 24 0 24 Q -20 24 -22 2 Z" fill="#e8e6f2" stroke="#5c679c" stroke-width="2" />
    <path d="M 21 6 Q 34 6 32 16 Q 30 22 18 20" fill="none" stroke="#e8e6f2" stroke-width="4" />
    <ellipse cx="0" cy="2" rx="22" ry="6" fill="#8b6f56" />
  </g>
  <g transform="translate(430, 594)">
    <ellipse cx="0" cy="24" rx="32" ry="9" fill="#b9a8e3" stroke="#5c679c" stroke-width="2" />
    <path d="M -20 2 L 20 2 Q 18 22 0 22 Q -18 22 -20 2 Z" fill="#e8e6f2" stroke="#5c679c" stroke-width="2" />
    <path d="M 19 6 Q 31 6 29 15 Q 27 20 17 18" fill="none" stroke="#e8e6f2" stroke-width="4" />
    <ellipse cx="0" cy="2" rx="20" ry="5" fill="#8b6f56" />
  </g>

  <!-- Border -->
  <rect x="40" y="40" width="932" height="932" fill="none" stroke="#b9a8e3" stroke-width="2.5" opacity="0.6" />
  <rect x="56" y="56" width="900" height="900" fill="none" stroke="#7fa8d9" stroke-width="1.2" opacity="0.4" />
</svg>`;
}

/**
 * Art direction — little-moon-story:
 * Subject: Overhead vignette of moon-shaped biscuits on a porcelain dish, a small silver-trimmed
 *   teapot, and a gleaming silver crescent charm resting on soft periwinkle linen.
 * Crop: Centered overhead flat-lay (1012x1012 viewBox) with delicate silver rules.
 * Medium: Flat geometric vector art in periwinkle (#9ea8e4), deep navy (#1b2340),
 *   lavender (#b9a8e3), silver (#e8e6f2), and warm biscuit cream (#f5e5b8).
 * Emotional intent: Quiet anticipation — tea, little biscuits, and a keepsake charm before baby arrives.
 */
function buildLittleMoonStorySvg() {
  const weaveH = Array.from({ length: 14 }, (_, i) => {
    const y = 90 + i * 64;
    return `<line x1="60" y1="${y}" x2="952" y2="${y}" stroke="#ffffff" stroke-width="1" opacity="0.14" />`;
  }).join('\n');

  const weaveV = Array.from({ length: 14 }, (_, i) => {
    const x = 90 + i * 64;
    return `<line x1="${x}" y1="60" x2="${x}" y2="952" stroke="#1b2340" stroke-width="1" opacity="0.08" />`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <radialGradient id="lmst-linen" cx="50%" cy="48%" r="68%">
      <stop offset="0%" stop-color="#bcc4f0" />
      <stop offset="64%" stop-color="#9ea8e4" />
      <stop offset="100%" stop-color="#7c88cc" />
    </radialGradient>
    <linearGradient id="lmst-silver" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffffff" />
      <stop offset="55%" stop-color="#e8e6f2" />
      <stop offset="100%" stop-color="#b9a8e3" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#lmst-linen)" />
  ${weaveH}
  ${weaveV}

  <!-- Folded silver-white linen napkin on left -->
  <g transform="translate(260, 580) rotate(-10)">
    <rect x="-150" y="-190" width="300" height="380" rx="14" fill="#1b2340" opacity="0.16" transform="translate(10 14)" />
    <rect x="-150" y="-190" width="300" height="380" rx="14" fill="#f1eff9" stroke="#7fa8d9" stroke-width="2.5" />
    <rect x="-132" y="-172" width="264" height="344" rx="8" fill="none" stroke="#b9a8e3" stroke-width="1.5" stroke-dasharray="6 5" />
  </g>

  <!-- Overhead ceramic teapot (top-left) -->
  <g transform="translate(342, 344)">
    <circle cx="8" cy="14" r="142" fill="#1b2340" opacity="0.18" />
    <!-- Spout & handle -->
    <path d="M 96 -74 L 166 -124 L 182 -100 L 116 -38 Z" fill="#b9a8e3" stroke="#1b2340" stroke-width="2.5" />
    <path d="M -98 56 Q -176 92 -128 148 Q -84 186 -38 118" fill="none" stroke="#e8e6f2" stroke-width="18" stroke-linecap="round" />
    <circle cx="0" cy="0" r="134" fill="#b9a8e3" stroke="#1b2340" stroke-width="3" />
    <circle cx="0" cy="0" r="108" fill="#d7cef0" stroke="#7fa8d9" stroke-width="2" />
    <circle cx="0" cy="0" r="66" fill="#e8e6f2" stroke="#5c679c" stroke-width="2.5" />
    <circle cx="0" cy="0" r="20" fill="#7fa8d9" stroke="#1b2340" stroke-width="2" />
  </g>

  <!-- Porcelain plate with moon-shaped biscuits (right-center) -->
  <g transform="translate(650, 566)">
    <circle cx="10" cy="14" r="186" fill="#1b2340" opacity="0.18" />
    <circle cx="0" cy="0" r="182" fill="#e8e6f2" stroke="#5c679c" stroke-width="3" />
    <circle cx="0" cy="0" r="142" fill="#f7f5fc" stroke="#b9a8e3" stroke-width="2" />

    <!-- Three crescent-moon biscuits -->
    <g transform="translate(-44, -42) rotate(-14)">
      <path d="M 10 -46 A 46 46 0 1 0 36 32 A 36 36 0 1 1 10 -46 Z" fill="#f5e5b8" stroke="#b59456" stroke-width="2.5" />
      <circle cx="-18" cy="-8" r="3.5" fill="#ffffff" />
      <circle cx="-10" cy="14" r="2.8" fill="#ffffff" />
    </g>
    <g transform="translate(46, -12) rotate(22)">
      <path d="M 10 -46 A 46 46 0 1 0 36 32 A 36 36 0 1 1 10 -46 Z" fill="#eed698" stroke="#b59456" stroke-width="2.5" />
      <circle cx="-16" cy="-4" r="3" fill="#ffffff" />
      <circle cx="-6" cy="16" r="3" fill="#ffffff" />
    </g>
    <g transform="translate(-14, 62) rotate(48)">
      <path d="M 8 -40 A 40 40 0 1 0 30 28 A 31 31 0 1 1 8 -40 Z" fill="#f5e5b8" stroke="#b59456" stroke-width="2.5" />
    </g>
  </g>

  <!-- Silver crescent charm on a lavender ribbon (bottom-left) -->
  <g transform="translate(310, 728)">
    <path d="M -130 96 Q -40 14 0 -10 Q 52 24 128 88" fill="none" stroke="#b9a8e3" stroke-width="10" stroke-linecap="round" />
    <circle cx="0" cy="-14" r="12" fill="none" stroke="#e8e6f2" stroke-width="4" />
    <circle cx="4" cy="48" r="56" fill="#1b2340" opacity="0.2" />
    <path d="M 14 -6 A 54 54 0 1 0 48 82 A 42 42 0 1 1 14 -6 Z" fill="url(#lmst-silver)" stroke="#5c679c" stroke-width="2.5" />
    <polygon points="28,30 32,40 42,42 34,48 36,58 28,52 20,58 22,48 14,42 24,40" fill="#f5e5b8" stroke="#5c679c" stroke-width="1.2" />
  </g>

  <!-- Scattered sugar stars -->
  <circle cx="728" cy="240" r="8" fill="#e8e6f2" opacity="0.7" />
  <circle cx="770" cy="276" r="5" fill="#f5e5b8" opacity="0.85" />
  <circle cx="204" cy="202" r="6" fill="#e8e6f2" opacity="0.7" />

  <!-- Outer hairline border -->
  <rect x="42" y="42" width="928" height="928" fill="none" stroke="#1b2340" stroke-width="2.5" opacity="0.35" />
  <rect x="58" y="58" width="896" height="896" fill="none" stroke="#e8e6f2" stroke-width="1.5" opacity="0.65" />
</svg>`;
}

const specs = [
  { id: 'sealed-gold-letter', build: buildSealedGoldLetterSvg },
  { id: 'sealed-gold-courtyard', build: buildSealedGoldCourtyardSvg },
  { id: 'sealed-gold-story', build: buildSealedGoldStorySvg },
  { id: 'peacock-feather', build: buildPeacockFeatherSvg },
  { id: 'peacock-hall', build: buildPeacockHallSvg },
  { id: 'peacock-story', build: buildPeacockStorySvg },
  { id: 'little-moon-stars', build: buildLittleMoonStarsSvg },
  { id: 'little-moon-tea', build: buildLittleMoonTeaSvg },
  { id: 'little-moon-story', build: buildLittleMoonStorySvg },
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
