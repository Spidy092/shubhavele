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

function marigoldBlossom(cx, cy, r, isOrange = true) {
  const outer = isOrange ? '#e88b23' : '#f4b53f';
  const mid = isOrange ? '#f4b53f' : '#ffd26a';
  const center = isOrange ? '#7a2e0e' : '#b84a12';
  const petals = Array.from({ length: 8 }, (_, i) => {
    const [px, py] = polar(cx, cy, r * 0.42, i * 45);
    return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${(r * 0.56).toFixed(1)}" fill="${outer}" />`;
  }).join('');
  return `<g>
    ${petals}
    <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 0.72).toFixed(1)}" fill="${mid}" stroke="#7a2e0e" stroke-width="1.5" />
    <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 0.34).toFixed(1)}" fill="${center}" />
  </g>`;
}

function marigoldSwag(x1, y1, x2, y2, sag, count = 11, radius = 18) {
  const nodes = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t + Math.sin(t * Math.PI) * sag;
    const leafAngle = -90 + (t - 0.5) * 40;
    nodes.push(
      `<ellipse cx="${x.toFixed(1)}" cy="${(y - radius * 0.85).toFixed(1)}" rx="6" ry="12" fill="#3d6b35" transform="rotate(${leafAngle.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" />`,
    );
    nodes.push(marigoldBlossom(x, y, radius, i % 2 === 0));
  }
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2 + sag * 1.25;
  return `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none" stroke="#3d6b35" stroke-width="5" />
  ${nodes.join('\n')}`;
}

function brassDiya(cx, cy, scale = 1) {
  return `<g transform="translate(${cx}, ${cy}) scale(${scale})">
    <ellipse cx="0" cy="-34" rx="22" ry="30" fill="#f4b53f" opacity="0.28" />
    <path d="M -36 0 Q 0 12 36 0 L 24 22 Q 0 30 -24 22 Z" fill="#c78323" stroke="#7a2e0e" stroke-width="2.5" />
    <ellipse cx="0" cy="0" rx="36" ry="8" fill="#f4b53f" stroke="#7a2e0e" stroke-width="2" />
    <path d="M -20 22 L 20 22 L 26 32 L -26 32 Z" fill="#7a2e0e" />
    <path d="M 0 -46 C 12 -28 14 -12 0 -4 C -14 -12 -12 -28 0 -46 Z" fill="#e88b23" />
    <path d="M 0 -36 C 6 -24 7 -13 0 -7 C -7 -13 -6 -24 0 -36 Z" fill="#fff3d6" />
  </g>`;
}

/**
 * Subject: Marigold garland swags, scalloped Rajasthani courtyard arch, and lit brass diyas.
 * Medium & crop: Flat vector architectural vignette on warm cream (#fff3d6) square canvas.
 * Intent: Captures the sunlit haveli entrance dressed for afternoon welcome rituals.
 */
function buildMarigoldDetailsSvg() {
  const pillarLeavesLeft = Array.from({ length: 7 }, (_, i) => {
    const y = 270 + i * 74;
    return marigoldBlossom(174, y, 16, i % 2 === 0);
  }).join('\n');
  const pillarLeavesRight = Array.from({ length: 7 }, (_, i) => {
    const y = 270 + i * 74;
    return marigoldBlossom(838, y, 16, i % 2 === 1);
  }).join('\n');
  const hangingStrings = [285, 506, 727].map((x, idx) => {
    const len = idx === 1 ? 150 : 120;
    const beads = Array.from({ length: idx === 1 ? 4 : 3 }, (__, j) =>
      marigoldBlossom(x, 225 + j * 38, 13, (j + idx) % 2 === 0),
    ).join('');
    return `<line x1="${x}" y1="200" x2="${x}" y2="${200 + len}" stroke="#3d6b35" stroke-width="3.5" />
    ${beads}
    <polygon points="${x},${215 + len} ${x - 10},${240 + len} ${x + 10},${240 + len}" fill="#7a2e0e" />`;
  }).join('\n');

  const courtyardTiles = Array.from({ length: 5 }, (_, i) => {
    const x = 180 + i * 163;
    return `<polygon points="${x},860 ${x + 48},836 ${x + 96},860 ${x + 48},884" fill="#f7dca4" stroke="#d89d4a" stroke-width="1.5" />`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="md-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fff7e2" />
      <stop offset="65%" stop-color="#ffe7b8" />
      <stop offset="100%" stop-color="#f7cf86" />
    </linearGradient>
    <linearGradient id="md-wall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f5d7a3" />
      <stop offset="100%" stop-color="#e3b671" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#md-sky)" />
  <circle cx="506" cy="430" r="190" fill="#fff8e8" opacity="0.72" />
  <rect x="64" y="790" width="884" height="158" fill="#f2cf94" />
  <rect x="64" y="790" width="884" height="14" fill="#c78323" />
  ${courtyardTiles}
  <!-- Haveli pillars and scalloped cusped arch -->
  <path d="M 110 810 L 110 140 L 902 140 L 902 810 L 820 810 L 820 390 Q 820 270 725 255 Q 675 180 590 198 Q 506 142 422 198 Q 337 180 287 255 Q 192 270 192 390 L 192 810 Z" fill="url(#md-wall)" stroke="#7a2e0e" stroke-width="4" />
  <rect x="148" y="210" width="48" height="580" fill="#edd09a" stroke="#7a2e0e" stroke-width="2.5" />
  <rect x="816" y="210" width="48" height="580" fill="#edd09a" stroke="#7a2e0e" stroke-width="2.5" />
  <rect x="134" y="760" width="76" height="32" rx="4" fill="#7a2e0e" />
  <rect x="802" y="760" width="76" height="32" rx="4" fill="#7a2e0e" />
  <!-- Background courtyard balustrade -->
  <rect x="210" y="640" width="592" height="18" fill="#d89d4a" stroke="#7a2e0e" stroke-width="2" />
  <rect x="210" y="658" width="592" height="132" fill="#faebd0" opacity="0.55" />
  ${hangingStrings}
  ${marigoldSwag(168, 224, 506, 200, 96, 8, 17)}
  ${marigoldSwag(506, 200, 844, 224, 96, 8, 17)}
  ${marigoldSwag(180, 315, 832, 315, 130, 14, 18)}
  ${pillarLeavesLeft}
  ${pillarLeavesRight}
  <!-- Three lit brass diyas on courtyard ledge -->
  ${brassDiya(320, 764, 1.05)}
  ${brassDiya(506, 756, 1.25)}
  ${brassDiya(692, 764, 1.05)}
  <rect x="38" y="38" width="936" height="936" fill="none" stroke="#7a2e0e" stroke-width="3.5" opacity="0.65" />
  <rect x="52" y="52" width="908" height="908" fill="none" stroke="#e88b23" stroke-width="1.5" opacity="0.65" />
</svg>`;
}

/**
 * Subject: Sunlit courtyard lotus fountain strewn with marigold petals and carved lovebirds perched at the rim.
 * Medium & crop: Flat vector vignette on warm cream (#fff3d6) square canvas.
 * Intent: Echoes the couple's story motif of warmth, sunshine, and Jaipur courtyard afternoon light.
 */
function buildMarigoldStorySvg() {
  const floatingPetals = [
    [350, 650, -20], [410, 680, 15], [470, 642, 42], [538, 675, -35],
    [605, 648, 22], [658, 672, -12], [440, 706, 8], [568, 700, -28],
  ].map(([x, y, rot]) =>
    `<ellipse cx="${x}" cy="${y}" rx="13" ry="7" fill="${rot > 0 ? '#e88b23' : '#f4b53f'}" stroke="#7a2e0e" stroke-width="1.2" transform="rotate(${rot} ${x} ${y})" />`,
  ).join('\n');

  const floatingBlossoms = [
    [310, 668], [496, 692], [690, 664],
  ].map(([x, y], i) => marigoldBlossom(x, y, 16, i % 2 === 0)).join('\n');

  const cornerFlowers = [
    [136, 136], [876, 136], [136, 876], [876, 876],
  ].map(([x, y], i) => marigoldBlossom(x, y, 22, i % 2 === 0)).join('\n');

  const rays = Array.from({ length: 13 }, (_, i) => {
    const deg = -165 + i * 12.5;
    const [x1, y1] = polar(506, 250, 88, deg);
    const [x2, y2] = polar(506, 250, 154, deg);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#e88b23" stroke-width="3" stroke-linecap="round" opacity="0.55" />`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="ms-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fff6dd" />
      <stop offset="100%" stop-color="#fae0ad" />
    </linearGradient>
    <linearGradient id="ms-water" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#6fa59b" />
      <stop offset="50%" stop-color="#96c7bc" />
      <stop offset="100%" stop-color="#6fa59b" />
    </linearGradient>
    <linearGradient id="ms-stone" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f7dfb3" />
      <stop offset="100%" stop-color="#d6a057" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#ms-bg)" />
  <circle cx="506" cy="250" r="70" fill="#f4b53f" opacity="0.9" />
  ${rays}
  <!-- Courtyard arched backdrop -->
  <path d="M 150 860 L 150 370 C 150 180 310 105 506 105 C 702 105 862 180 862 370 L 862 860 Z" fill="none" stroke="#7a2e0e" stroke-width="5" opacity="0.45" />
  <path d="M 190 860 L 190 388 C 190 218 332 146 506 146 C 680 146 822 218 822 388 L 822 860 Z" fill="#fff9ea" opacity="0.45" />
  <!-- Top marigold garland swag inside arch -->
  ${marigoldSwag(210, 290, 802, 290, 95, 11, 16)}
  <!-- Fountain pedestal and lower pool -->
  <rect x="470" y="470" width="72" height="150" fill="url(#ms-stone)" stroke="#7a2e0e" stroke-width="3" />
  <ellipse cx="506" cy="470" rx="110" ry="28" fill="#f7dfb3" stroke="#7a2e0e" stroke-width="3" />
  <path d="M 396 470 Q 506 530 616 470 Z" fill="#d6a057" stroke="#7a2e0e" stroke-width="3" />
  <!-- Water arcs from upper tier -->
  <path d="M 506 430 Q 446 410 420 510" fill="none" stroke="#96c7bc" stroke-width="6" stroke-linecap="round" opacity="0.8" />
  <path d="M 506 430 Q 566 410 592 510" fill="none" stroke="#96c7bc" stroke-width="6" stroke-linecap="round" opacity="0.8" />
  <path d="M 506 430 L 506 360" fill="none" stroke="#96c7bc" stroke-width="7" stroke-linecap="round" opacity="0.85" />
  <circle cx="506" cy="350" r="10" fill="#fff9ea" stroke="#6fa59b" stroke-width="2" />
  <!-- Lower scalloped fountain basin -->
  <ellipse cx="506" cy="675" rx="286" ry="74" fill="url(#ms-stone)" stroke="#7a2e0e" stroke-width="4" />
  <ellipse cx="506" cy="668" rx="250" ry="56" fill="url(#ms-water)" stroke="#7a2e0e" stroke-width="2.5" />
  <path d="M 220 680 L 245 790 Q 506 845 767 790 L 792 680 Q 506 755 220 680 Z" fill="url(#ms-stone)" stroke="#7a2e0e" stroke-width="4" />
  <rect x="330" y="795" width="352" height="32" rx="8" fill="#7a2e0e" />
  <!-- Floating marigold petals and blooms in basin -->
  ${floatingPetals}
  ${floatingBlossoms}
  <!-- Left lovebird perched on basin rim -->
  <g transform="translate(278, 608)">
    <path d="M -34 18 Q -18 -26 22 -18 Q 38 -14 42 4 Q 18 22 -16 26 L -48 36 Z" fill="#e88b23" stroke="#7a2e0e" stroke-width="2.5" />
    <circle cx="24" cy="-16" r="16" fill="#f4b53f" stroke="#7a2e0e" stroke-width="2.5" />
    <polygon points="38,-18 52,-12 38,-8" fill="#7a2e0e" />
    <circle cx="28" cy="-19" r="3" fill="#2b1a08" />
    <path d="M -6 2 Q 12 -4 20 10 Q 2 18 -14 14 Z" fill="#3d6b35" opacity="0.85" />
    <line x1="2" y1="24" x2="2" y2="38" stroke="#7a2e0e" stroke-width="3" />
    <line x1="14" y1="24" x2="14" y2="38" stroke="#7a2e0e" stroke-width="3" />
  </g>
  <!-- Right lovebird perched on basin rim facing left -->
  <g transform="translate(734, 608) scale(-1, 1)">
    <path d="M -34 18 Q -18 -26 22 -18 Q 38 -14 42 4 Q 18 22 -16 26 L -48 36 Z" fill="#f4b53f" stroke="#7a2e0e" stroke-width="2.5" />
    <circle cx="24" cy="-16" r="16" fill="#e88b23" stroke="#7a2e0e" stroke-width="2.5" />
    <polygon points="38,-18 52,-12 38,-8" fill="#7a2e0e" />
    <circle cx="28" cy="-19" r="3" fill="#2b1a08" />
    <path d="M -6 2 Q 12 -4 20 10 Q 2 18 -14 14 Z" fill="#3d6b35" opacity="0.85" />
    <line x1="2" y1="24" x2="2" y2="38" stroke="#7a2e0e" stroke-width="3" />
    <line x1="14" y1="24" x2="14" y2="38" stroke="#7a2e0e" stroke-width="3" />
  </g>
  <!-- Leaf sprigs flanking base -->
  <ellipse cx="265" cy="816" rx="34" ry="12" fill="#3d6b35" transform="rotate(-18 265 816)" />
  <ellipse cx="747" cy="816" rx="34" ry="12" fill="#3d6b35" transform="rotate(18 747 816)" />
  ${cornerFlowers}
  <rect x="38" y="38" width="936" height="936" fill="none" stroke="#7a2e0e" stroke-width="3.5" opacity="0.65" />
  <rect x="52" y="52" width="908" height="908" fill="none" stroke="#e88b23" stroke-width="1.5" opacity="0.65" />
</svg>`;
}

/**
 * Subject: Rose-coloured cloth envelope with a gold wax seal, scattered rose petals, vintage postage stamps, and a circular postmark ring.
 * Medium & crop: Flat vector flat-lay vignette on blush paper (#f9e8e4) square canvas.
 * Intent: Sets the tactile correspondence mood for Petal Post's wedding keepsakes and venue envelope.
 */
function buildPetalDetailsSvg() {
  const petals = [
    [176, 250, -32, 1.05, '#d46a84'],
    [240, 190, 24, 0.9, '#a63d5c'],
    [142, 680, 48, 1.1, '#e493a3'],
    [235, 815, -18, 0.95, '#a63d5c'],
    [795, 765, 36, 1.15, '#d46a84'],
    [860, 620, -44, 0.85, '#6e2438'],
    [680, 185, 16, 0.9, '#e493a3'],
    [350, 845, 58, 0.8, '#6e2438'],
  ]
    .map(
      ([x, y, rot, s, fill]) =>
        `<g transform="translate(${x}, ${y}) rotate(${rot}) scale(${s})">
          <path d="M 0 -24 C 18 -18 22 8 0 24 C -22 8 -18 -18 0 -24 Z" fill="${fill}" stroke="#6e2438" stroke-width="1.6" />
          <path d="M 0 -16 C 6 -4 5 10 0 18" fill="none" stroke="#f9e8e4" stroke-width="1.4" opacity="0.45" />
        </g>`,
    )
    .join('\n');

  const stampPerforations = (x, y, w, h) => {
    const dots = [];
    const step = 12;
    for (let px = x + 6; px <= x + w - 6; px += step) {
      dots.push(`<circle cx="${px}" cy="${y}" r="3.5" fill="#f9e8e4" />`);
      dots.push(`<circle cx="${px}" cy="${y + h}" r="3.5" fill="#f9e8e4" />`);
    }
    for (let py = y + 6; py <= y + h - 6; py += step) {
      dots.push(`<circle cx="${x}" cy="${py}" r="3.5" fill="#f9e8e4" />`);
      dots.push(`<circle cx="${x + w}" cy="${py}" r="3.5" fill="#f9e8e4" />`);
    }
    return dots.join('');
  };

  const sealScallops = Array.from({ length: 12 }, (_, i) => {
    const [sx, sy] = polar(506, 560, 44, i * 30);
    return `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="12" fill="#c9a227" stroke="#7d5c10" stroke-width="1.5" />`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="pd-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#fdf4f1" />
      <stop offset="100%" stop-color="#f3d6cf" />
    </linearGradient>
    <linearGradient id="pd-cloth" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#b94c6c" />
      <stop offset="100%" stop-color="#8b2d49" />
    </linearGradient>
    <linearGradient id="pd-flap" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#c95b7b" />
      <stop offset="100%" stop-color="#9e3756" />
    </linearGradient>
    <radialGradient id="pd-wax" cx="40%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#f2d675" />
      <stop offset="60%" stop-color="#c9a227" />
      <stop offset="100%" stop-color="#8f6b12" />
    </radialGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#pd-bg)" />
  <!-- Subtle paper texture lines -->
  <rect x="40" y="40" width="932" height="932" fill="none" stroke="#6e2438" stroke-width="2.5" opacity="0.35" />
  <rect x="56" y="56" width="900" height="900" fill="none" stroke="#c9a227" stroke-width="1.5" opacity="0.55" />

  <!-- Vintage postage stamps top right -->
  <g transform="translate(650, 128) rotate(5)">
    <rect x="0" y="0" width="118" height="142" fill="#fdf6f4" stroke="#6e2438" stroke-width="2" />
    ${stampPerforations(0, 0, 118, 142)}
    <rect x="12" y="12" width="94" height="118" fill="#f9e8e4" stroke="#c9a227" stroke-width="2" />
    <circle cx="59" cy="64" r="28" fill="#a63d5c" opacity="0.2" />
    <path d="M 59 42 C 70 54 70 72 59 84 C 48 72 48 54 59 42 Z" fill="#a63d5c" />
    <path d="M 43 66 Q 59 56 75 66" fill="none" stroke="#5b7654" stroke-width="2.5" />
    <text x="59" y="114" text-anchor="middle" font-family="Georgia, serif" font-size="14" font-weight="bold" fill="#6e2438">PUNE · 27</text>
  </g>
  <g transform="translate(778, 148) rotate(-6)">
    <rect x="0" y="0" width="96" height="114" fill="#fdf6f4" stroke="#6e2438" stroke-width="2" />
    ${stampPerforations(0, 0, 96, 114)}
    <rect x="10" y="10" width="76" height="94" fill="#f9e8e4" stroke="#a63d5c" stroke-width="1.8" />
    <circle cx="48" cy="52" r="20" fill="none" stroke="#c9a227" stroke-width="2.5" />
    <circle cx="48" cy="52" r="8" fill="#a63d5c" />
    <text x="48" y="92" text-anchor="middle" font-family="Georgia, serif" font-size="12" font-weight="bold" fill="#6e2438">AIR POST</text>
  </g>

  <!-- Rose-coloured cloth envelope shadow & body -->
  <g transform="translate(0, 26)">
    <rect x="162" y="316" width="700" height="440" rx="16" fill="#6e2438" opacity="0.14" />
    <rect x="150" y="300" width="700" height="440" rx="14" fill="url(#pd-cloth)" stroke="#6e2438" stroke-width="3.5" />
    <!-- Envelope pocket fold lines -->
    <path d="M 156 734 L 442 520 L 558 520 L 844 734" fill="#7c2841" stroke="#6e2438" stroke-width="2.5" opacity="0.55" />
    <path d="M 156 308 L 415 516 L 156 730 Z" fill="#9c3553" opacity="0.5" />
    <path d="M 844 308 L 585 516 L 844 730 Z" fill="#9c3553" opacity="0.5" />
    <!-- Gold stitching border -->
    <rect x="170" y="320" width="660" height="400" rx="8" fill="none" stroke="#e4c158" stroke-width="2" stroke-dasharray="10 7" opacity="0.7" />
    <!-- Top pointed cloth flap -->
    <path d="M 154 304 Q 500 304 846 304 L 534 556 Q 500 582 466 556 Z" fill="url(#pd-flap)" stroke="#6e2438" stroke-width="3.5" />
    <path d="M 182 316 L 500 562 L 818 316" fill="none" stroke="#e4c158" stroke-width="1.8" stroke-dasharray="8 6" opacity="0.75" />
  </g>

  <!-- Gold wax seal -->
  <g>
    <circle cx="506" cy="564" r="56" fill="#33201f" opacity="0.18" />
    ${sealScallops}
    <circle cx="506" cy="560" r="46" fill="url(#pd-wax)" stroke="#7d5c10" stroke-width="2" />
    <circle cx="506" cy="560" r="34" fill="none" stroke="#fdf4f1" stroke-width="1.5" opacity="0.7" />
    <path d="M 506 538 C 514 548 514 560 506 572 C 498 560 498 548 506 538 Z" fill="#7d5c10" opacity="0.75" />
    <path d="M 488 558 C 498 552 514 552 524 558 C 514 566 498 566 488 558 Z" fill="#7d5c10" opacity="0.65" />
    <circle cx="506" cy="558" r="5" fill="#fdf4f1" opacity="0.85" />
  </g>

  <!-- Circular ink postmark ring & cancellation waves -->
  <g transform="translate(274, 244) rotate(-14)" opacity="0.82">
    <circle cx="0" cy="0" r="78" fill="none" stroke="#6e2438" stroke-width="2.5" />
    <circle cx="0" cy="0" r="64" fill="none" stroke="#6e2438" stroke-width="1.2" stroke-dasharray="4 3" />
    <text x="0" y="-34" text-anchor="middle" font-family="Georgia, serif" font-size="13" letter-spacing="3" font-weight="bold" fill="#6e2438">PUNE · INDIA</text>
    <line x1="-52" y1="-12" x2="52" y2="-12" stroke="#6e2438" stroke-width="1.4" />
    <text x="0" y="6" text-anchor="middle" font-family="Georgia, serif" font-size="16" font-weight="bold" fill="#33201f">11 APR 2027</text>
    <line x1="-52" y1="16" x2="52" y2="16" stroke="#6e2438" stroke-width="1.4" />
    <text x="0" y="42" text-anchor="middle" font-family="Georgia, serif" font-size="11" letter-spacing="2" fill="#6e2438">PETAL POST</text>
    <path d="M 76 -22 Q 108 -34 140 -22 T 204 -22" fill="none" stroke="#6e2438" stroke-width="2" />
    <path d="M 80 -4 Q 112 -16 144 -4 T 208 -4" fill="none" stroke="#6e2438" stroke-width="2" />
    <path d="M 76 14 Q 108 2 140 14 T 204 14" fill="none" stroke="#6e2438" stroke-width="2" />
  </g>

  <!-- Scattered rose petals -->
  ${petals}
</svg>`;
}

/**
 * Subject: An open letter on blush paper with pressed rose petals, botanical sprigs, and a burgundy-and-gold fountain pen.
 * Medium & crop: Flat vector desk vignette on blush paper (#f9e8e4) square canvas.
 * Intent: Mirrors the couple's story of handwritten notes tucked into library books and posted across Pune.
 */
function buildPetalStorySvg() {
  const ruledLines = Array.from({ length: 8 }, (_, i) => {
    const y = 335 + i * 48;
    return `<line x1="274" y1="${y}" x2="738" y2="${y}" stroke="#d9a5b1" stroke-width="1.5" opacity="0.65" />`;
  }).join('\n');

  const inkStrokes = [
    'M 290 326 Q 350 314 410 324 T 520 322',
    'M 290 374 Q 370 364 460 374 T 640 372',
    'M 290 422 Q 360 412 440 422 T 680 420',
    'M 290 470 Q 380 460 490 470 T 620 468',
    'M 290 518 Q 355 508 430 518 T 665 516',
    'M 290 566 Q 345 556 420 566 T 550 564',
    'M 520 642 Q 585 628 655 642',
  ]
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="#33201f" stroke-width="2.6" stroke-linecap="round" opacity="0.72" />`,
    )
    .join('\n');

  const pressedPetals = [
    [188, 224, -22, 1.0, '#d46a84'],
    [814, 290, 32, 0.95, '#a63d5c'],
    [194, 770, 42, 1.1, '#a63d5c'],
    [320, 845, -18, 0.85, '#e493a3'],
    [790, 520, -35, 0.9, '#e493a3'],
  ]
    .map(
      ([x, y, rot, s, fill]) =>
        `<g transform="translate(${x}, ${y}) rotate(${rot}) scale(${s})">
          <path d="M 0 -22 C 16 -15 20 8 0 22 C -20 8 -16 -15 0 -22 Z" fill="${fill}" stroke="#6e2438" stroke-width="1.5" />
        </g>`,
    )
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="ps-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fdf4f1" />
      <stop offset="100%" stop-color="#f2d5ce" />
    </linearGradient>
    <linearGradient id="ps-sheet" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fff9f7" />
      <stop offset="100%" stop-color="#fae9e5" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#ps-bg)" />
  <rect x="40" y="40" width="932" height="932" fill="none" stroke="#6e2438" stroke-width="2.5" opacity="0.35" />
  <rect x="56" y="56" width="900" height="900" fill="none" stroke="#c9a227" stroke-width="1.5" opacity="0.55" />

  <!-- Open envelope underneath the letter -->
  <path d="M 190 420 L 506 238 L 822 420 L 822 830 L 190 830 Z" fill="#a63d5c" stroke="#6e2438" stroke-width="3.5" />
  <path d="M 190 420 L 506 600 L 822 420" fill="#7d2740" stroke="#6e2438" stroke-width="2.5" />

  <!-- Blush stationery letter sheet rising out of envelope -->
  <rect x="242" y="138" width="548" height="632" rx="10" fill="#33201f" opacity="0.12" transform="translate(8, 10)" />
  <rect x="232" y="130" width="548" height="632" rx="8" fill="url(#ps-sheet)" stroke="#6e2438" stroke-width="3" />
  <rect x="252" y="150" width="508" height="592" rx="4" fill="none" stroke="#c9a227" stroke-width="1.5" opacity="0.7" />

  <!-- Letter header floral emblem -->
  <g transform="translate(506, 212)">
    <circle cx="0" cy="0" r="28" fill="#f9e8e4" stroke="#c9a227" stroke-width="1.8" />
    <path d="M 0 -18 C 8 -8 8 6 0 16 C -8 6 -8 -8 0 -18 Z" fill="#a63d5c" />
    <path d="M -16 4 C -6 -2 6 -2 16 4 C 6 12 -6 12 -16 4 Z" fill="#d46a84" opacity="0.85" />
    <circle cx="0" cy="2" r="4" fill="#c9a227" />
  </g>
  <text x="506" y="274" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="28" fill="#6e2438">Dearest,</text>

  <!-- Ruled lines & handwritten ink flourishes -->
  ${ruledLines}
  ${inkStrokes}

  <!-- Pressed rose sprig tucked on the left side of the letter -->
  <g transform="translate(262, 595) rotate(-18)">
    <path d="M 0 140 Q 12 40 4 -60" fill="none" stroke="#5b7654" stroke-width="4.5" stroke-linecap="round" />
    <ellipse cx="-20" cy="52" rx="22" ry="10" fill="#5b7654" transform="rotate(-35 -20 52)" />
    <ellipse cx="26" cy="20" rx="22" ry="10" fill="#5b7654" transform="rotate(30 26 20)" />
    <circle cx="4" cy="-64" r="24" fill="#a63d5c" stroke="#6e2438" stroke-width="2" />
    <circle cx="-6" cy="-70" r="14" fill="#d46a84" />
    <circle cx="12" cy="-66" r="13" fill="#e493a3" />
    <circle cx="3" cy="-58" r="8" fill="#6e2438" />
  </g>

  <!-- Burgundy and gold fountain pen resting diagonally -->
  <g transform="translate(650, 725) rotate(-38)">
    <!-- Drop shadow -->
    <rect x="-185" y="-10" width="320" height="28" rx="12" fill="#33201f" opacity="0.16" transform="translate(6, 10)" />
    <!-- Pen barrel -->
    <path d="M -185 -12 L 80 -14 L 80 14 L -185 12 Q -205 0 -185 -12 Z" fill="#6e2438" stroke="#33201f" stroke-width="2.5" />
    <!-- Gold band & pocket clip -->
    <rect x="64" y="-15" width="16" height="30" fill="#c9a227" stroke="#33201f" stroke-width="1.5" />
    <rect x="-150" y="-17" width="88" height="6" rx="3" fill="#c9a227" stroke="#33201f" stroke-width="1.2" />
    <circle cx="-146" cy="-14" r="5" fill="#e4c158" stroke="#33201f" stroke-width="1.2" />
    <!-- Grip section -->
    <path d="M 80 -13 L 122 -9 L 122 9 L 80 13 Z" fill="#33201f" />
    <rect x="116" y="-10" width="8" height="20" fill="#c9a227" />
    <!-- Gold nib -->
    <path d="M 124 -9 L 178 0 L 124 9 Z" fill="#e4c158" stroke="#33201f" stroke-width="2" />
    <line x1="138" y1="0" x2="178" y2="0" stroke="#33201f" stroke-width="1.8" />
    <circle cx="140" cy="0" r="3" fill="#33201f" />
  </g>

  <!-- Pressed rose petals -->
  ${pressedPetals}
</svg>`;
}

/**
 * Subject: White geometric kolam drawn on terracotta floor tiles beside folded wine-coloured silk with gold zari border.
 * Medium & crop: Flat vector overhead vignette in warm paper (#f5e9d4), terracotta (#c96f4a), deep wine (#6b1f2e), and silk gold (#d9a441).
 * Intent: Celebrates the tactile Tamil wedding morning craft of hand-drawn rice-flour kolam and Kanchipuram zari silk.
 */
function buildKolamDetailsSvg() {
  const tileLines = [];
  for (let i = 1; i < 6; i += 1) {
    const pos = 70 + i * 145;
    tileLines.push(
      `<line x1="70" y1="${pos}" x2="942" y2="${pos}" stroke="#9b4b2c" stroke-width="2.5" opacity="0.45" />`,
    );
    tileLines.push(
      `<line x1="${pos}" y1="70" x2="${pos}" y2="942" stroke="#9b4b2c" stroke-width="2.5" opacity="0.45" />`,
    );
  }

  // 5x5 kolam pulli (dot) grid centered at (385, 455)
  const kcx = 385;
  const kcy = 455;
  const step = 54;
  const dots = [];
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      if (Math.abs(r) + Math.abs(c) <= 3) {
        dots.push(
          `<circle cx="${kcx + c * step}" cy="${kcy + r * step}" r="5.5" fill="#fffdf8" />`,
        );
      }
    }
  }

  // Interlocking kolam petal loops around the center
  const petalLoops = Array.from({ length: 8 }, (_, i) => {
    const deg = i * 45;
    return `<g transform="translate(${kcx}, ${kcy}) rotate(${deg})">
      <path d="M 0 -42 C 34 -96 52 -132 0 -178 C -52 -132 -34 -96 0 -42 Z" fill="none" stroke="#fffdf8" stroke-width="5.5" stroke-linejoin="round" />
      <path d="M 0 -58 C 20 -96 28 -124 0 -156 C -28 -124 -20 -96 0 -58 Z" fill="none" stroke="#fffdf8" stroke-width="2.4" opacity="0.85" />
    </g>`;
  }).join('\n');

  // Woven temple triangles (rekku) along the gold zari border
  const templeBorder = Array.from({ length: 14 }, (_, i) => {
    const y = 376 + i * 32;
    return `<polygon points="562,${y} 584,${y + 16} 562,${y + 32}" fill="#6b1f2e" />`;
  }).join('\n');

  const zariChecks = Array.from({ length: 10 }, (_, i) => {
    const y = 416 + i * 42;
    return `<polygon points="614,${y} 628,${y - 12} 642,${y} 628,${y + 12}" fill="none" stroke="#6b1f2e" stroke-width="2.2" />
    <circle cx="628" cy="${y}" r="3.5" fill="#6b1f2e" />`;
  }).join('\n');

  const tassels = Array.from({ length: 12 }, (_, i) => {
    const x = 526 + i * 30;
    return `<line x1="${x}" y1="848" x2="${x}" y2="892" stroke="#d9a441" stroke-width="3" stroke-linecap="round" />
    <circle cx="${x}" cy="895" r="4" fill="#ecc36b" />`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="kd-tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#d47a54" />
      <stop offset="55%" stop-color="#c96f4a" />
      <stop offset="100%" stop-color="#b45935" />
    </linearGradient>
    <linearGradient id="kd-silk" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#83283b" />
      <stop offset="55%" stop-color="#6b1f2e" />
      <stop offset="100%" stop-color="#49111d" />
    </linearGradient>
    <linearGradient id="kd-zari" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#c48e2c" />
      <stop offset="45%" stop-color="#ecc36b" />
      <stop offset="100%" stop-color="#d9a441" />
    </linearGradient>
  </defs>
  <!-- Warm paper outer mat -->
  <rect width="1012" height="1012" fill="#f5e9d4" />
  <!-- Terracotta floor tiles -->
  <rect x="70" y="70" width="872" height="872" rx="12" fill="url(#kd-tile)" stroke="#6b1f2e" stroke-width="4" />
  ${tileLines.join('\n')}
  <rect x="86" y="86" width="840" height="840" rx="8" fill="none" stroke="#f5e9d4" stroke-width="2" opacity="0.45" />

  <!-- White geometric kolam on terracotta tiles -->
  <g>
    <circle cx="${kcx}" cy="${kcy}" r="196" fill="none" stroke="#fffdf8" stroke-width="3" stroke-dasharray="10 8" opacity="0.85" />
    <rect x="${kcx - 134}" y="${kcy - 134}" width="268" height="268" rx="16" fill="none" stroke="#fffdf8" stroke-width="4.5" transform="rotate(45 ${kcx} ${kcy})" />
    <rect x="${kcx - 134}" y="${kcy - 134}" width="268" height="268" rx="16" fill="none" stroke="#fffdf8" stroke-width="4.5" />
    ${petalLoops}
    <circle cx="${kcx}" cy="${kcy}" r="42" fill="#b45935" stroke="#fffdf8" stroke-width="5" />
    <circle cx="${kcx}" cy="${kcy}" r="22" fill="#6b1f2e" stroke="#fffdf8" stroke-width="3" />
    <circle cx="${kcx}" cy="${kcy}" r="8" fill="#d9a441" />
    ${dots.join('\n')}
  </g>

  <!-- Folded wine-coloured Kanchipuram silk with gold zari border -->
  <g transform="rotate(-7 700 610)">
    <!-- Soft drop shadow on terracotta tiles -->
    <rect x="498" y="348" width="404" height="516" rx="18" fill="#2e1a12" opacity="0.28" transform="translate(14, 18)" />
    <!-- Lower silk fold layer -->
    <rect x="510" y="330" width="396" height="492" rx="14" fill="#49111d" stroke="#2e1a12" stroke-width="3" />
    <!-- Upper folded silk body -->
    <rect x="488" y="362" width="400" height="486" rx="14" fill="url(#kd-silk)" stroke="#2e1a12" stroke-width="3" />
    <!-- Subtle silk pleat creases -->
    <path d="M 670 366 Q 740 500 680 844" fill="none" stroke="#8f3246" stroke-width="4" opacity="0.65" />
    <path d="M 755 366 Q 810 530 765 844" fill="none" stroke="#49111d" stroke-width="5" opacity="0.7" />
    <path d="M 825 366 Q 860 560 832 844" fill="none" stroke="#8f3246" stroke-width="3" opacity="0.5" />
    <!-- Gold zari border band -->
    <rect x="514" y="365" width="144" height="480" fill="url(#kd-zari)" stroke="#6b1f2e" stroke-width="2.5" />
    <line x1="532" y1="365" x2="532" y2="845" stroke="#6b1f2e" stroke-width="2" />
    <line x1="650" y1="365" x2="650" y2="845" stroke="#6b1f2e" stroke-width="2" />
    <line x1="562" y1="365" x2="562" y2="845" stroke="#6b1f2e" stroke-width="2.2" />
    ${templeBorder}
    ${zariChecks}
    <!-- Silk tassels along bottom edge -->
    ${tassels}
  </g>

  <!-- Outer editorial hairline -->
  <rect x="36" y="36" width="940" height="940" fill="none" stroke="#6b1f2e" stroke-width="3" opacity="0.75" />
  <rect x="50" y="50" width="912" height="912" fill="none" stroke="#d9a441" stroke-width="1.5" opacity="0.8" />
</svg>`;
}

/**
 * Subject: Doorstep kolam with a lit brass oil lamp, white jasmine strings, and draped wine-and-gold silk.
 * Medium & crop: Flat vector architectural vignette in warm paper (#f5e9d4), terracotta (#c96f4a), deep wine (#6b1f2e), and silk gold (#d9a441).
 * Intent: Depicts the morning welcome ritual at the doorway where Meera draws a kolam every day.
 */
function buildKolamStorySvg() {
  const jasmineStrand = (x, startY, count) => {
    const buds = Array.from({ length: count }, (_, i) => {
      const y = startY + i * 28;
      return `<ellipse cx="${x - 8}" cy="${y}" rx="9" ry="5" fill="#fffdf8" stroke="#c9b89e" stroke-width="1" transform="rotate(-25 ${x - 8} ${y})" />
      <ellipse cx="${x + 8}" cy="${y + 8}" rx="9" ry="5" fill="#fffdf8" stroke="#c9b89e" stroke-width="1" transform="rotate(25 ${x + 8} ${y + 8})" />`;
    }).join('');
    return `<line x1="${x}" y1="${startY - 14}" x2="${x}" y2="${startY + count * 28}" stroke="#4d6b43" stroke-width="2.8" />
    ${buds}
    <circle cx="${x}" cy="${startY + count * 28 + 8}" r="7" fill="#c96f4a" stroke="#6b1f2e" stroke-width="1.5" />`;
  };

  // Doorstep kolam petals around (506, 738)
  const kcx = 506;
  const kcy = 742;
  const kolamPetals = Array.from({ length: 12 }, (_, i) => {
    const deg = i * 30;
    return `<g transform="translate(${kcx}, ${kcy}) rotate(${deg})">
      <path d="M 0 -58 C 22 -94 26 -124 0 -150 C -26 -124 -22 -94 0 -58 Z" fill="none" stroke="#fffdf8" stroke-width="4.2" />
      <circle cx="0" cy="-164" r="4.5" fill="#fffdf8" />
    </g>`;
  }).join('\n');

  const smallDiya = (cx, cy) => `<g transform="translate(${cx}, ${cy})">
    <ellipse cx="0" cy="-24" rx="14" ry="20" fill="#ecc36b" opacity="0.34" />
    <path d="M -24 0 Q 0 12 24 0 L 16 14 Q 0 20 -16 14 Z" fill="#d9a441" stroke="#6b1f2e" stroke-width="2" />
    <ellipse cx="0" cy="0" rx="24" ry="6" fill="#ecc36b" stroke="#6b1f2e" stroke-width="1.5" />
    <path d="M 0 -34 C 9 -20 10 -8 0 -2 C -10 -8 -9 -20 0 -34 Z" fill="#ecc36b" stroke="#c96f4a" stroke-width="1.2" />
    <path d="M 0 -26 C 4 -17 5 -9 0 -4 C -5 -9 -4 -17 0 -26 Z" fill="#fffdf8" />
  </g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="ks-wall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f5e9d4" />
      <stop offset="100%" stop-color="#ead7b9" />
    </linearGradient>
    <linearGradient id="ks-floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#c96f4a" />
      <stop offset="100%" stop-color="#a8502e" />
    </linearGradient>
    <linearGradient id="ks-silk" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#84283b" />
      <stop offset="100%" stop-color="#6b1f2e" />
    </linearGradient>
    <linearGradient id="ks-brass" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#b88425" />
      <stop offset="50%" stop-color="#ecc36b" />
      <stop offset="100%" stop-color="#c9932e" />
    </linearGradient>
  </defs>
  <!-- Background wall & terracotta doorstep floor -->
  <rect width="1012" height="1012" fill="url(#ks-wall)" />
  <rect x="64" y="545" width="884" height="403" fill="url(#ks-floor)" />
  <!-- Tile grout lines on floor -->
  <line x1="64" y1="670" x2="948" y2="670" stroke="#8c3f21" stroke-width="2" opacity="0.4" />
  <line x1="64" y1="815" x2="948" y2="815" stroke="#8c3f21" stroke-width="2" opacity="0.4" />
  <line x1="280" y1="545" x2="190" y2="948" stroke="#8c3f21" stroke-width="2" opacity="0.4" />
  <line x1="732" y1="545" x2="822" y2="948" stroke="#8c3f21" stroke-width="2" opacity="0.4" />

  <!-- Carved teak & wine doorway frame -->
  <rect x="190" y="96" width="632" height="450" fill="#49111d" stroke="#2e1a12" stroke-width="4" />
  <rect x="234" y="136" width="544" height="410" fill="#2e1a12" />
  <!-- Warm interior courtyard light peeking inside doorway -->
  <rect x="270" y="168" width="472" height="346" fill="#6b1f2e" opacity="0.55" />
  <rect x="330" y="210" width="352" height="304" fill="#d9a441" opacity="0.16" />

  <!-- Brass doorway threshold sill -->
  <rect x="172" y="514" width="668" height="34" rx="4" fill="#6b1f2e" stroke="#2e1a12" stroke-width="3" />
  <line x1="184" y1="531" x2="828" y2="531" stroke="#d9a441" stroke-width="3" stroke-dasharray="18 14" />

  <!-- Draped wine silk with gold zari border across doorway lintel -->
  <path d="M 164 116 Q 340 245 506 168 Q 672 245 848 116 L 848 168 Q 674 295 506 218 Q 338 295 164 168 Z" fill="url(#ks-silk)" stroke="#2e1a12" stroke-width="3" />
  <path d="M 164 156 Q 338 282 506 206 Q 674 282 848 156" fill="none" stroke="#ecc36b" stroke-width="9" />
  <path d="M 164 168 Q 338 295 506 218 Q 674 295 848 168" fill="none" stroke="#6b1f2e" stroke-width="2.5" />
  <!-- Side silk swag -->
  <path d="M 164 148 Q 140 310 184 468 L 238 456 Q 214 310 220 185 Z" fill="url(#ks-silk)" stroke="#2e1a12" stroke-width="2.5" />
  <path d="M 218 188 Q 204 315 232 456" fill="none" stroke="#d9a441" stroke-width="7" />

  <!-- Hanging white jasmine strings -->
  ${jasmineStrand(275, 224, 8)}
  ${jasmineStrand(332, 238, 6)}
  ${jasmineStrand(680, 238, 6)}
  ${jasmineStrand(737, 224, 8)}

  <!-- White geometric doorstep kolam on terracotta floor -->
  <g transform="translate(0, 0)">
    <ellipse cx="${kcx}" cy="${kcy}" rx="280" ry="136" fill="none" stroke="#fffdf8" stroke-width="5" />
    <ellipse cx="${kcx}" cy="${kcy}" rx="250" ry="118" fill="none" stroke="#fffdf8" stroke-width="2.5" stroke-dasharray="10 8" />
    <g transform="translate(${kcx}, ${kcy}) scale(1.25, 0.6) translate(${-kcx}, ${-kcy})">
      ${kolamPetals}
      <circle cx="${kcx}" cy="${kcy}" r="60" fill="#6b1f2e" stroke="#fffdf8" stroke-width="5" />
    </g>
  </g>

  <!-- Tall traditional brass kuthuvilakku lamp resting at the doorstep kolam -->
  <g transform="translate(506, 678)">
    <!-- Soft lamp glow -->
    <ellipse cx="0" cy="-168" rx="56" ry="64" fill="#ecc36b" opacity="0.28" />
    <!-- Tiered base -->
    <ellipse cx="0" cy="48" rx="46" ry="12" fill="url(#ks-brass)" stroke="#6b1f2e" stroke-width="2.5" />
    <path d="M -32 46 L -12 18 L 12 18 L 32 46 Z" fill="url(#ks-brass)" stroke="#6b1f2e" stroke-width="2.5" />
    <!-- Stem -->
    <rect x="-8" y="-108" width="16" height="128" fill="url(#ks-brass)" stroke="#6b1f2e" stroke-width="2.2" />
    <ellipse cx="0" cy="-42" rx="16" ry="7" fill="#ecc36b" stroke="#6b1f2e" stroke-width="2" />
    <!-- Oil bowl -->
    <path d="M -42 -120 Q 0 -92 42 -120 L 28 -102 Q 0 -86 -28 -102 Z" fill="url(#ks-brass)" stroke="#6b1f2e" stroke-width="2.5" />
    <ellipse cx="0" cy="-120" rx="42" ry="9" fill="#ecc36b" stroke="#6b1f2e" stroke-width="2" />
    <!-- Finial & flames -->
    <path d="M -10 -120 L 0 -146 L 10 -120 Z" fill="#d9a441" stroke="#6b1f2e" stroke-width="2" />
    <path d="M -34 -162 C -26 -144 -26 -130 -34 -122 C -42 -130 -42 -144 -34 -162 Z" fill="#ecc36b" stroke="#c96f4a" stroke-width="1.2" />
    <path d="M 34 -162 C 42 -144 42 -130 34 -122 C 26 -130 26 -144 34 -162 Z" fill="#ecc36b" stroke="#c96f4a" stroke-width="1.2" />
    <path d="M 0 -196 C 12 -174 14 -154 0 -144 C -14 -154 -12 -174 0 -196 Z" fill="#ecc36b" stroke="#c96f4a" stroke-width="1.5" />
    <path d="M 0 -184 C 6 -169 7 -156 0 -148 C -7 -156 -6 -169 0 -184 Z" fill="#fffdf8" />
  </g>

  <!-- Flanking small brass diyas -->
  ${smallDiya(276, 742)}
  ${smallDiya(736, 742)}

  <!-- Outer editorial border -->
  <rect x="36" y="36" width="940" height="940" fill="none" stroke="#6b1f2e" stroke-width="3" opacity="0.75" />
  <rect x="50" y="50" width="912" height="912" fill="none" stroke="#d9a441" stroke-width="1.5" opacity="0.8" />
</svg>`;
}

/**
 * Subject: Carved teak front door with brass knocker and lamp, mango-leaf toran overhead, and a small rangoli at the threshold.
 * Medium & crop: Flat vector architectural vignette on warm clay (#f1e6cf) square canvas in teak (#7a4a2b), brass (#c9973f), terracotta (#b4552d), leaf green (#5a6b3f), and ink (#2e2118).
 * Intent: Captures the welcoming Jayanagar doorway prepared for a housewarming afternoon.
 */
function buildNamManeDetailsSvg() {
  const mangoLeaves = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const x = 236 + t * 540;
    const sag = Math.sin(t * Math.PI) * 34;
    const y = 220 + sag;
    const rot = (t - 0.5) * 18;
    const flower =
      i % 2 === 0
        ? `<circle cx="${x.toFixed(1)}" cy="${(y - 2).toFixed(1)}" r="8" fill="#c9973f" stroke="#2e2118" stroke-width="1.5" />
           <circle cx="${x.toFixed(1)}" cy="${(y - 2).toFixed(1)}" r="3.5" fill="#b4552d" />`
        : '';
    return `<g transform="translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${rot.toFixed(1)})">
      <path d="M 0 0 C 13 24 11 54 0 74 C -11 54 -13 24 0 0 Z" fill="${i % 2 === 0 ? '#5a6b3f' : '#46562e'}" stroke="#2e2118" stroke-width="1.8" />
      <line x1="0" y1="6" x2="0" y2="66" stroke="#c9973f" stroke-width="1.2" opacity="0.7" />
    </g>
    ${flower}`;
  }).join('\n');

  const doorStuds = [];
  for (const sx of [332, 398, 464, 548, 614, 680]) {
    doorStuds.push(`<circle cx="${sx}" cy="242" r="5" fill="#c9973f" stroke="#2e2118" stroke-width="1.2" />`);
  }

  const rangoliPetals = Array.from({ length: 8 }, (_, i) => {
    const deg = i * 45;
    return `<g transform="translate(506, 822) rotate(${deg})">
      <path d="M 0 -22 C 14 -42 18 -58 0 -72 C -18 -58 -14 -42 0 -22 Z" fill="none" stroke="#fffdf7" stroke-width="3.5" />
      <circle cx="0" cy="-82" r="4" fill="#c9973f" />
    </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="nmd-wall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f6eedc" />
      <stop offset="100%" stop-color="#e3d2b0" />
    </linearGradient>
    <linearGradient id="nmd-teak" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#8b5835" />
      <stop offset="55%" stop-color="#7a4a2b" />
      <stop offset="100%" stop-color="#53301a" />
    </linearGradient>
    <linearGradient id="nmd-floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#b4552d" />
      <stop offset="100%" stop-color="#8e3d1b" />
    </linearGradient>
    <linearGradient id="nmd-brass" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#9e7122" />
      <stop offset="50%" stop-color="#e5be6c" />
      <stop offset="100%" stop-color="#c9973f" />
    </linearGradient>
  </defs>
  <!-- Clay plaster facade -->
  <rect width="1012" height="1012" fill="url(#nmd-wall)" />
  <rect x="64" y="610" width="884" height="90" fill="#d9c29b" opacity="0.65" />
  <!-- Terracotta porch floor -->
  <rect x="64" y="700" width="884" height="248" fill="url(#nmd-floor)" />
  <line x1="64" y1="775" x2="948" y2="775" stroke="#6c2a10" stroke-width="2" opacity="0.45" />
  <line x1="64" y1="860" x2="948" y2="860" stroke="#6c2a10" stroke-width="2" opacity="0.45" />
  <line x1="250" y1="700" x2="180" y2="948" stroke="#6c2a10" stroke-width="2" opacity="0.4" />
  <line x1="762" y1="700" x2="832" y2="948" stroke="#6c2a10" stroke-width="2" opacity="0.4" />

  <!-- Carved teak doorway frame -->
  <rect x="216" y="138" width="580" height="562" rx="10" fill="#53301a" stroke="#2e2118" stroke-width="4" />
  <rect x="246" y="168" width="520" height="532" fill="#3a2011" stroke="#2e2118" stroke-width="3" />
  <!-- Left and right teak door leaves -->
  <rect x="256" y="178" width="248" height="502" fill="url(#nmd-teak)" stroke="#2e2118" stroke-width="2.5" />
  <rect x="508" y="178" width="248" height="502" fill="url(#nmd-teak)" stroke="#2e2118" stroke-width="2.5" />
  <!-- Recessed carved panels -->
  <rect x="290" y="278" width="180" height="170" rx="6" fill="#63391f" stroke="#c9973f" stroke-width="2" />
  <rect x="304" y="292" width="152" height="142" rx="4" fill="#7a4a2b" stroke="#2e2118" stroke-width="1.5" />
  <rect x="290" y="472" width="180" height="168" rx="6" fill="#63391f" stroke="#c9973f" stroke-width="2" />
  <rect x="304" y="486" width="152" height="140" rx="4" fill="#7a4a2b" stroke="#2e2118" stroke-width="1.5" />
  <rect x="542" y="278" width="180" height="170" rx="6" fill="#63391f" stroke="#c9973f" stroke-width="2" />
  <rect x="556" y="292" width="152" height="142" rx="4" fill="#7a4a2b" stroke="#2e2118" stroke-width="1.5" />
  <rect x="542" y="472" width="180" height="168" rx="6" fill="#63391f" stroke="#c9973f" stroke-width="2" />
  <rect x="556" y="486" width="152" height="140" rx="4" fill="#7a4a2b" stroke="#2e2118" stroke-width="1.5" />
  <!-- Top transom rail & brass studs -->
  <rect x="256" y="218" width="500" height="46" fill="#53301a" stroke="#2e2118" stroke-width="2" />
  ${doorStuds.join('\n')}

  <!-- Brass door knockers / ring handles -->
  <g transform="translate(476, 460)">
    <circle cx="0" cy="0" r="18" fill="url(#nmd-brass)" stroke="#2e2118" stroke-width="2" />
    <circle cx="0" cy="18" r="16" fill="none" stroke="#e5be6c" stroke-width="5" />
    <circle cx="0" cy="18" r="16" fill="none" stroke="#2e2118" stroke-width="1.5" />
  </g>
  <g transform="translate(536, 460)">
    <circle cx="0" cy="0" r="18" fill="url(#nmd-brass)" stroke="#2e2118" stroke-width="2" />
    <circle cx="0" cy="18" r="16" fill="none" stroke="#e5be6c" stroke-width="5" />
    <circle cx="0" cy="18" r="16" fill="none" stroke="#2e2118" stroke-width="1.5" />
  </g>

  <!-- Stone & teak threshold sill -->
  <rect x="196" y="678" width="620" height="30" rx="4" fill="#53301a" stroke="#2e2118" stroke-width="3" />
  <line x1="212" y1="693" x2="800" y2="693" stroke="#c9973f" stroke-width="2.5" stroke-dasharray="16 12" />

  <!-- Mango-leaf toran across doorway lintel -->
  <path d="M 226 218 Q 506 276 786 218" fill="none" stroke="#c9973f" stroke-width="4.5" />
  ${mangoLeaves}

  <!-- Small doorstep rangoli at the threshold -->
  <g>
    <ellipse cx="506" cy="822" rx="196" ry="86" fill="none" stroke="#fffdf7" stroke-width="3.5" opacity="0.9" />
    <g transform="translate(506, 822) scale(1.22, 0.56) translate(-506, -822)">
      ${rangoliPetals}
      <circle cx="506" cy="822" r="24" fill="#b4552d" stroke="#fffdf7" stroke-width="4" />
      <circle cx="506" cy="822" r="9" fill="#c9973f" />
    </g>
  </g>

  <!-- Standing brass lamp on left threshold -->
  <g transform="translate(174, 718)">
    <ellipse cx="0" cy="-168" rx="46" ry="54" fill="#e5be6c" opacity="0.32" />
    <ellipse cx="0" cy="48" rx="40" ry="11" fill="url(#nmd-brass)" stroke="#2e2118" stroke-width="2.5" />
    <path d="M -26 46 L -10 18 L 10 18 L 26 46 Z" fill="url(#nmd-brass)" stroke="#2e2118" stroke-width="2.2" />
    <rect x="-7" y="-108" width="14" height="126" fill="url(#nmd-brass)" stroke="#2e2118" stroke-width="2" />
    <ellipse cx="0" cy="-42" rx="15" ry="6" fill="#e5be6c" stroke="#2e2118" stroke-width="1.8" />
    <path d="M -36 -118 Q 0 -92 36 -118 L 24 -102 Q 0 -86 -24 -102 Z" fill="url(#nmd-brass)" stroke="#2e2118" stroke-width="2.2" />
    <ellipse cx="0" cy="-118" rx="36" ry="8" fill="#e5be6c" stroke="#2e2118" stroke-width="1.8" />
    <path d="M -8 -118 L 0 -142 L 8 -118 Z" fill="#c9973f" stroke="#2e2118" stroke-width="1.8" />
    <path d="M 0 -184 C 11 -164 12 -148 0 -140 C -12 -148 -11 -164 0 -184 Z" fill="#e5be6c" stroke="#b4552d" stroke-width="1.5" />
    <path d="M 0 -174 C 5 -161 6 -150 0 -144 C -6 -150 -5 -161 0 -174 Z" fill="#fffdf7" />
  </g>

  <!-- Terracotta potted plant on right threshold -->
  <g transform="translate(838, 706)">
    <path d="M -10 -30 Q -48 -88 -66 -128" fill="none" stroke="#5a6b3f" stroke-width="5" stroke-linecap="round" />
    <path d="M 0 -30 Q 2 -106 4 -152" fill="none" stroke="#5a6b3f" stroke-width="5.5" stroke-linecap="round" />
    <path d="M 10 -30 Q 48 -84 68 -118" fill="none" stroke="#5a6b3f" stroke-width="5" stroke-linecap="round" />
    <ellipse cx="-48" cy="-110" rx="26" ry="12" fill="#5a6b3f" stroke="#2e2118" stroke-width="1.6" transform="rotate(-38 -48 -110)" />
    <ellipse cx="4" cy="-142" rx="14" ry="30" fill="#6b7f4b" stroke="#2e2118" stroke-width="1.6" />
    <ellipse cx="50" cy="-102" rx="26" ry="12" fill="#5a6b3f" stroke="#2e2118" stroke-width="1.6" transform="rotate(36 50 -102)" />
    <ellipse cx="-24" cy="-74" rx="22" ry="10" fill="#6b7f4b" stroke="#2e2118" stroke-width="1.5" transform="rotate(-24 -24 -74)" />
    <ellipse cx="26" cy="-70" rx="22" ry="10" fill="#6b7f4b" stroke="#2e2118" stroke-width="1.5" transform="rotate(24 26 -70)" />
    <polygon points="-44,-30 44,-30 34,54 -34,54" fill="#b4552d" stroke="#2e2118" stroke-width="2.5" />
    <rect x="-50" y="-42" width="100" height="16" rx="4" fill="#c7663c" stroke="#2e2118" stroke-width="2.5" />
  </g>

  <!-- Outer editorial hairline -->
  <rect x="36" y="36" width="940" height="940" fill="none" stroke="#7a4a2b" stroke-width="3" opacity="0.75" />
  <rect x="50" y="50" width="912" height="912" fill="none" stroke="#c9973f" stroke-width="1.5" opacity="0.8" />
</svg>`;
}

/**
 * Subject: Shaded Jayanagar courtyard with a lit brass lamp, two filter-coffee davara-tumblers on a teak bench, and potted plants.
 * Medium & crop: Flat vector courtyard vignette on warm clay (#f1e6cf) square canvas in teak (#7a4a2b), brass (#c9973f), terracotta (#b4552d), leaf green (#5a6b3f), and ink (#2e2118).
 * Intent: Mirrors the unhurried housewarming mood — afternoon light under the courtyard tree and filter coffee with friends.
 */
function buildNamManeStorySvg() {
  const canopyLeaves = [
    [168, 128, -22], [234, 154, 14], [308, 118, -10], [386, 152, 24],
    [624, 144, -20], [702, 118, 16], [776, 154, -14], [844, 128, 22],
    [194, 206, 18], [282, 214, -28], [732, 210, 26], [818, 202, -16],
  ]
    .map(
      ([x, y, rot], idx) =>
        `<ellipse cx="${x}" cy="${y}" rx="34" ry="14" fill="${idx % 2 === 0 ? '#5a6b3f' : '#46562e'}" stroke="#2e2118" stroke-width="1.8" transform="rotate(${rot} ${x} ${y})" />`,
    )
    .join('\n');

  const coffeeSet = (x, y) => `<g transform="translate(${x}, ${y})">
    <!-- Steam wisps -->
    <path d="M -8 -58 Q -16 -76 -6 -94" fill="none" stroke="#fffdf7" stroke-width="3" stroke-linecap="round" opacity="0.82" />
    <path d="M 8 -54 Q 16 -72 6 -90" fill="none" stroke="#fffdf7" stroke-width="2.5" stroke-linecap="round" opacity="0.72" />
    <!-- Tumbler inside davara -->
    <polygon points="-16,-44 16,-44 12,-6 -12,-6" fill="#e5be6c" stroke="#2e2118" stroke-width="2" />
    <ellipse cx="0" cy="-44" rx="16" ry="5" fill="#7a4a2b" stroke="#2e2118" stroke-width="1.8" />
    <ellipse cx="0" cy="-43" rx="12" ry="3.2" fill="#f1e6cf" opacity="0.65" />
    <!-- Davara saucer bowl -->
    <path d="M -26 -14 Q 0 -4 26 -14 L 20 8 Q 0 16 -20 8 Z" fill="#c9973f" stroke="#2e2118" stroke-width="2" />
    <ellipse cx="0" cy="-14" rx="26" ry="6" fill="none" stroke="#2e2118" stroke-width="1.8" />
  </g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="nms-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f7efe0" />
      <stop offset="100%" stop-color="#e5d3b0" />
    </linearGradient>
    <linearGradient id="nms-floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#b4552d" />
      <stop offset="100%" stop-color="#8b3b19" />
    </linearGradient>
    <linearGradient id="nms-teak" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8e5b38" />
      <stop offset="100%" stop-color="#653b21" />
    </linearGradient>
    <linearGradient id="nms-brass" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#9e7122" />
      <stop offset="50%" stop-color="#e5be6c" />
      <stop offset="100%" stop-color="#c9973f" />
    </linearGradient>
  </defs>
  <!-- Courtyard plaster backdrop -->
  <rect width="1012" height="1012" fill="url(#nms-sky)" />
  <!-- Open sunlit courtyard arch recess -->
  <path d="M 190 660 L 190 310 C 190 165 330 110 506 110 C 682 110 822 165 822 310 L 822 660 Z" fill="#fffaf0" stroke="#7a4a2b" stroke-width="4" opacity="0.88" />
  <circle cx="506" cy="310" r="145" fill="#e5be6c" opacity="0.22" />

  <!-- Overhead courtyard branches & leaf canopy -->
  <path d="M 80 120 Q 250 180 410 150" fill="none" stroke="#53301a" stroke-width="10" stroke-linecap="round" />
  <path d="M 932 120 Q 760 180 600 150" fill="none" stroke="#53301a" stroke-width="10" stroke-linecap="round" />
  ${canopyLeaves}

  <!-- Hanging brass courtyard bell-lantern -->
  <g transform="translate(506, 210)">
    <line x1="0" y1="-98" x2="0" y2="0" stroke="#2e2118" stroke-width="3" />
    <path d="M -32 28 Q 0 -10 32 28 Z" fill="url(#nms-brass)" stroke="#2e2118" stroke-width="2.2" />
    <ellipse cx="0" cy="38" rx="18" ry="12" fill="#fffdf7" stroke="#c9973f" stroke-width="2" />
    <polygon points="-24,52 24,52 16,64 -16,64" fill="#7a4a2b" stroke="#2e2118" stroke-width="2" />
  </g>

  <!-- Terracotta courtyard floor -->
  <rect x="64" y="660" width="884" height="288" fill="url(#nms-floor)" />
  <line x1="64" y1="740" x2="948" y2="740" stroke="#6c2a10" stroke-width="2" opacity="0.45" />
  <line x1="64" y1="835" x2="948" y2="835" stroke="#6c2a10" stroke-width="2" opacity="0.45" />
  <line x1="270" y1="660" x2="195" y2="948" stroke="#6c2a10" stroke-width="2" opacity="0.4" />
  <line x1="742" y1="660" x2="817" y2="948" stroke="#6c2a10" stroke-width="2" opacity="0.4" />

  <!-- Wooden teak bench -->
  <g>
    <!-- Bench shadow -->
    <ellipse cx="506" cy="792" rx="236" ry="22" fill="#2e2118" opacity="0.22" />
    <!-- Bench back slats -->
    <rect x="306" y="458" width="400" height="26" rx="4" fill="url(#nms-teak)" stroke="#2e2118" stroke-width="2.5" />
    <rect x="306" y="502" width="400" height="26" rx="4" fill="url(#nms-teak)" stroke="#2e2118" stroke-width="2.5" />
    <rect x="316" y="440" width="22" height="160" rx="3" fill="#53301a" stroke="#2e2118" stroke-width="2.5" />
    <rect x="674" y="440" width="22" height="160" rx="3" fill="#53301a" stroke="#2e2118" stroke-width="2.5" />
    <!-- Bench legs -->
    <rect x="316" y="608" width="26" height="166" rx="3" fill="#53301a" stroke="#2e2118" stroke-width="2.5" />
    <rect x="670" y="608" width="26" height="166" rx="3" fill="#53301a" stroke="#2e2118" stroke-width="2.5" />
    <rect x="342" y="688" width="328" height="16" fill="#653b21" stroke="#2e2118" stroke-width="2" />
    <!-- Bench seat -->
    <rect x="278" y="582" width="456" height="32" rx="6" fill="url(#nms-teak)" stroke="#2e2118" stroke-width="3" />
    <line x1="292" y1="596" x2="720" y2="596" stroke="#c9973f" stroke-width="1.5" opacity="0.55" />
  </g>

  <!-- Two steaming filter-coffee davara-tumbler cups on the bench -->
  ${coffeeSet(436, 568)}
  ${coffeeSet(560, 568)}

  <!-- Small brass lamp resting on a corner of the bench -->
  <g transform="translate(656, 566)">
    <ellipse cx="0" cy="-26" rx="18" ry="22" fill="#e5be6c" opacity="0.34" />
    <path d="M -22 0 Q 0 10 22 0 L 14 12 Q 0 18 -14 12 Z" fill="url(#nms-brass)" stroke="#2e2118" stroke-width="2" />
    <ellipse cx="0" cy="0" rx="22" ry="6" fill="#e5be6c" stroke="#2e2118" stroke-width="1.5" />
    <path d="M 0 -36 C 8 -22 9 -10 0 -3 C -9 -10 -8 -22 0 -36 Z" fill="#e5be6c" stroke="#b4552d" stroke-width="1.4" />
    <path d="M 0 -27 C 4 -18 5 -10 0 -5 C -5 -10 -4 -18 0 -27 Z" fill="#fffdf7" />
  </g>

  <!-- Left terracotta planter with courtyard greens -->
  <g transform="translate(178, 704)">
    <path d="M -12 -32 Q -52 -106 -64 -168" fill="none" stroke="#5a6b3f" stroke-width="5.5" stroke-linecap="round" />
    <path d="M 0 -32 Q 0 -122 6 -188" fill="none" stroke="#5a6b3f" stroke-width="6" stroke-linecap="round" />
    <path d="M 12 -32 Q 46 -98 56 -148" fill="none" stroke="#5a6b3f" stroke-width="5" stroke-linecap="round" />
    <ellipse cx="-52" cy="-148" rx="30" ry="13" fill="#5a6b3f" stroke="#2e2118" stroke-width="1.8" transform="rotate(-42 -52 -148)" />
    <ellipse cx="6" cy="-176" rx="15" ry="34" fill="#6b7f4b" stroke="#2e2118" stroke-width="1.8" />
    <ellipse cx="44" cy="-130" rx="28" ry="13" fill="#5a6b3f" stroke="#2e2118" stroke-width="1.8" transform="rotate(34 44 -130)" />
    <ellipse cx="-26" cy="-94" rx="24" ry="11" fill="#6b7f4b" stroke="#2e2118" stroke-width="1.6" transform="rotate(-24 -26 -94)" />
    <polygon points="-46,-32 46,-32 35,64 -35,64" fill="#b4552d" stroke="#2e2118" stroke-width="2.5" />
    <rect x="-52" y="-46" width="104" height="18" rx="4" fill="#c7663c" stroke="#2e2118" stroke-width="2.5" />
  </g>

  <!-- Right terracotta planter with courtyard greens -->
  <g transform="translate(834, 712)">
    <path d="M -10 -30 Q -40 -94 -52 -142" fill="none" stroke="#5a6b3f" stroke-width="5" stroke-linecap="round" />
    <path d="M 0 -30 Q 4 -116 4 -174" fill="none" stroke="#5a6b3f" stroke-width="6" stroke-linecap="round" />
    <path d="M 12 -30 Q 50 -98 62 -154" fill="none" stroke="#5a6b3f" stroke-width="5.5" stroke-linecap="round" />
    <ellipse cx="-42" cy="-126" rx="26" ry="12" fill="#5a6b3f" stroke="#2e2118" stroke-width="1.8" transform="rotate(-36 -42 -126)" />
    <ellipse cx="4" cy="-164" rx="14" ry="32" fill="#6b7f4b" stroke="#2e2118" stroke-width="1.8" />
    <ellipse cx="50" cy="-136" rx="28" ry="12" fill="#5a6b3f" stroke="#2e2118" stroke-width="1.8" transform="rotate(40 50 -136)" />
    <ellipse cx="26" cy="-86" rx="24" ry="11" fill="#6b7f4b" stroke="#2e2118" stroke-width="1.6" transform="rotate(24 26 -86)" />
    <polygon points="-44,-30 44,-30 34,60 -34,60" fill="#b4552d" stroke="#2e2118" stroke-width="2.5" />
    <rect x="-50" y="-44" width="100" height="16" rx="4" fill="#c7663c" stroke="#2e2118" stroke-width="2.5" />
  </g>

  <!-- Outer editorial hairline -->
  <rect x="36" y="36" width="940" height="940" fill="none" stroke="#7a4a2b" stroke-width="3" opacity="0.75" />
  <rect x="50" y="50" width="912" height="912" fill="none" stroke="#c9973f" stroke-width="1.5" opacity="0.8" />
</svg>`;
}

const specs = [
  { id: 'marigold-details', build: buildMarigoldDetailsSvg },
  { id: 'marigold-story', build: buildMarigoldStorySvg },
  { id: 'petal-details', build: buildPetalDetailsSvg },
  { id: 'petal-story', build: buildPetalStorySvg },
  { id: 'kolam-details', build: buildKolamDetailsSvg },
  { id: 'kolam-story', build: buildKolamStorySvg },
  { id: 'nam-mane-details', build: buildNamManeDetailsSvg },
  { id: 'nam-mane-story', build: buildNamManeStorySvg },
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
