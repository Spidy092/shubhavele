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

function marigoldChain(points, radius = 13) {
  return points
    .map(([x, y], i) => {
      const fill = i % 2 === 0 ? '#e88b23' : '#f4b53f';
      const inner = i % 2 === 0 ? '#ffd87a' : '#d86e16';
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius}" fill="${fill}" stroke="#7a3e08" stroke-width="1.5" />
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(radius * 0.48).toFixed(1)}" fill="${inner}" />`;
    })
    .join('\n');
}

function buildEmeraldArchSvg() {
  const garlandPts = [];
  for (let i = 0; i <= 14; i += 1) {
    const t = i / 14;
    const x = 190 + t * 632;
    const y = 370 + Math.sin(t * Math.PI) * 105;
    garlandPts.push([x, y]);
  }
  const archRays = Array.from({ length: 19 }, (_, i) => {
    const angle = -175 + i * (170 / 18);
    const [x1, y1] = polar(506, 365, 110, angle);
    const [x2, y2] = polar(506, 365, 295, angle);
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#d4a64a" stroke-width="2" opacity="0.55" />
    <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="7" fill="#d4a64a" opacity="0.85" />`;
  }).join('\n');

  const mandalaPetals = Array.from({ length: 16 }, (_, i) => {
    const angle = i * 22.5;
    return `<ellipse cx="506" cy="520" rx="18" ry="62" fill="none" stroke="#d4a64a" stroke-width="2.2" opacity="0.65" transform="rotate(${angle} 506 595)" />`;
  }).join('\n');

  const palmFrondsLeft = Array.from({ length: 7 }, (_, i) => {
    const a = -72 + i * 16;
    return `<path d="M 85 950 Q ${130 + i * 28} ${780 - i * 18} ${230 + i * 32} ${730 + i * 14}" fill="none" stroke="#1b5944" stroke-width="11" stroke-linecap="round" opacity="0.7" transform="rotate(${a * 0.15} 85 950)" />`;
  }).join('\n');

  const palmFrondsRight = Array.from({ length: 7 }, (_, i) => {
    const a = 72 - i * 16;
    return `<path d="M 927 950 Q ${882 - i * 28} ${780 - i * 18} ${782 - i * 32} ${730 + i * 14}" fill="none" stroke="#1b5944" stroke-width="11" stroke-linecap="round" opacity="0.7" transform="rotate(${a * 0.15} 927 950)" />`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="em-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0c2920" />
      <stop offset="55%" stop-color="#133b2e" />
      <stop offset="100%" stop-color="#0a2019" />
    </linearGradient>
    <radialGradient id="em-glow" cx="50%" cy="46%" r="52%">
      <stop offset="0%" stop-color="#f8f3e8" />
      <stop offset="72%" stop-color="#efe6d1" />
      <stop offset="100%" stop-color="#d7ccb1" />
    </radialGradient>
    <linearGradient id="em-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f0cb78" />
      <stop offset="50%" stop-color="#d4a64a" />
      <stop offset="100%" stop-color="#9e7424" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#em-bg)" />
  <rect x="34" y="34" width="944" height="944" fill="none" stroke="#d4a64a" stroke-width="3" opacity="0.6" />
  <rect x="52" y="52" width="908" height="908" fill="none" stroke="#d4a64a" stroke-width="1.2" opacity="0.38" />
  <path d="M 146 956 L 146 430 C 146 210 315 112 506 88 C 697 112 866 210 866 430 L 866 956 Z" fill="url(#em-glow)" stroke="url(#em-gold)" stroke-width="10" />
  <path d="M 176 956 L 176 440 C 176 246 330 148 506 126 C 682 148 836 246 836 440 L 836 956" fill="none" stroke="#133b2e" stroke-width="5" opacity="0.85" />
  <path d="M 192 956 L 192 448 C 192 266 340 172 506 150 C 672 172 820 266 820 448 L 820 956" fill="none" stroke="#d4a64a" stroke-width="2.5" stroke-dasharray="10 8" />
  ${archRays}
  <circle cx="506" cy="245" r="46" fill="#133b2e" stroke="#d4a64a" stroke-width="4" />
  <circle cx="506" cy="245" r="24" fill="#e88b23" />
  <circle cx="506" cy="245" r="10" fill="#f8f3e8" />
  ${marigoldChain(garlandPts, 15)}
  <g>
    ${mandalaPetals}
    <circle cx="506" cy="595" r="118" fill="none" stroke="#133b2e" stroke-width="4" opacity="0.7" />
    <circle cx="506" cy="595" r="96" fill="#133b2e" opacity="0.1" />
    <circle cx="506" cy="595" r="42" fill="url(#em-gold)" stroke="#133b2e" stroke-width="3" />
    <circle cx="506" cy="595" r="18" fill="#e88b23" />
  </g>
  <rect x="176" y="796" width="660" height="160" fill="#133b2e" opacity="0.14" />
  <line x1="176" y1="796" x2="836" y2="796" stroke="#d4a64a" stroke-width="4" />
  ${palmFrondsLeft}
  ${palmFrondsRight}
</svg>`;
}

function buildTempleDoorsSvg() {
  function doorPanel(offsetX) {
    const studs = [];
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const sx = offsetX + 58 + col * 84;
        const sy = 250 + row * 170;
        studs.push(
          `<circle cx="${sx}" cy="${sy}" r="14" fill="#d4a64a" stroke="#5c2f1a" stroke-width="2.5" />`,
          `<circle cx="${sx}" cy="${sy}" r="5.5" fill="#fff0d4" />`,
        );
      }
    }
    const cx = offsetX + 142;
    const rosette = Array.from({ length: 12 }, (_, i) => {
      const a = i * 30;
      return `<ellipse cx="${cx}" cy="442" rx="14" ry="44" fill="#d4a64a" opacity="0.88" stroke="#5c2f1a" stroke-width="1.5" transform="rotate(${a} ${cx} 504)" />`;
    }).join('\n');
    return `
      <rect x="${offsetX}" y="168" width="284" height="752" rx="6" fill="url(#td-wood)" stroke="#d4a64a" stroke-width="5" />
      <rect x="${offsetX + 20}" y="190" width="244" height="708" fill="none" stroke="#f6dfb8" stroke-width="2" opacity="0.7" />
      <rect x="${offsetX + 34}" y="294" width="216" height="420" rx="4" fill="#7c3318" stroke="#d4a64a" stroke-width="3" />
      ${rosette}
      <circle cx="${cx}" cy="504" r="24" fill="#faf0de" stroke="#5c2f1a" stroke-width="3" />
      <circle cx="${cx}" cy="504" r="10" fill="#b4552d" />
      ${studs.join('\n')}
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="td-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f9ecdc" />
      <stop offset="100%" stop-color="#ebd2b5" />
    </linearGradient>
    <linearGradient id="td-stone" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#c9683b" />
      <stop offset="50%" stop-color="#b4552d" />
      <stop offset="100%" stop-color="#87381a" />
    </linearGradient>
    <linearGradient id="td-wood" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#9e4322" />
      <stop offset="50%" stop-color="#b4552d" />
      <stop offset="100%" stop-color="#6d2a13" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#td-bg)" />
  <rect x="44" y="44" width="924" height="924" fill="none" stroke="#b4552d" stroke-width="4" opacity="0.55" />
  <path d="M 120 948 L 120 156 L 230 78 L 782 78 L 892 156 L 892 948 Z" fill="url(#td-stone)" stroke="#5c2f1a" stroke-width="5" />
  <path d="M 164 948 L 164 166 L 848 166 L 848 948 Z" fill="#4e1e0f" />
  <polygon points="506,38 548,104 464,104" fill="#d4a64a" stroke="#5c2f1a" stroke-width="3" />
  <circle cx="506" cy="126" r="24" fill="#faf0de" stroke="#d4a64a" stroke-width="4" />
  <circle cx="506" cy="126" r="10" fill="#b4552d" />
  ${doorPanel(188)}
  ${doorPanel(540)}
  <rect x="496" y="166" width="20" height="754" fill="#2d1007" />
  <circle cx="478" cy="540" r="16" fill="#f3cf7a" stroke="#5c2f1a" stroke-width="3" />
  <circle cx="534" cy="540" r="16" fill="#f3cf7a" stroke="#5c2f1a" stroke-width="3" />
  <rect x="92" y="920" width="828" height="44" rx="4" fill="#b4552d" stroke="#d4a64a" stroke-width="3" />
</svg>`;
}

function buildSealedInGoldSvg() {
  const sealNotches = Array.from({ length: 24 }, (_, i) => {
    const a = i * 15;
    const r = i % 2 === 0 ? 156 : 144;
    const [x, y] = polar(506, 506, r, a);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="22" fill="#c79232" />`;
  }).join('\n');

  const filigree = Array.from({ length: 16 }, (_, i) => {
    const a = i * 22.5;
    return `<ellipse cx="506" cy="436" rx="11" ry="38" fill="none" stroke="#7a1f2b" stroke-width="2.2" opacity="0.55" transform="rotate(${a} 506 506)" />`;
  }).join('\n');

  const corners = [
    [92, 92],
    [920, 92],
    [92, 920],
    [920, 920],
  ]
    .map(
      ([cx, cy]) =>
        `<circle cx="${cx}" cy="${cy}" r="20" fill="none" stroke="#d4a64a" stroke-width="2.5" opacity="0.7" />
        <circle cx="${cx}" cy="${cy}" r="7" fill="#d4a64a" opacity="0.85" />`,
    )
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <radialGradient id="sg-bg" cx="50%" cy="48%" r="65%">
      <stop offset="0%" stop-color="#942636" />
      <stop offset="55%" stop-color="#7a1f2b" />
      <stop offset="100%" stop-color="#470f18" />
    </radialGradient>
    <radialGradient id="sg-gold" cx="38%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#fae1a1" />
      <stop offset="48%" stop-color="#d4a64a" />
      <stop offset="100%" stop-color="#8b5e18" />
    </radialGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#sg-bg)" />
  <rect x="46" y="46" width="920" height="920" fill="none" stroke="#d4a64a" stroke-width="3.5" opacity="0.8" />
  <rect x="64" y="64" width="884" height="884" fill="#f9e8e4" opacity="0.06" stroke="#f9e8e4" stroke-width="1.5" />
  <polygon points="64,64 948,64 506,496" fill="#5e1620" opacity="0.7" stroke="#d4a64a" stroke-width="2.5" />
  <polygon points="64,948 948,948 506,516" fill="#681924" opacity="0.55" stroke="#d4a64a" stroke-width="2" />
  <line x1="64" y1="64" x2="506" y2="506" stroke="#d4a64a" stroke-width="3" opacity="0.8" />
  <line x1="948" y1="64" x2="506" y2="506" stroke="#d4a64a" stroke-width="3" opacity="0.8" />
  <line x1="64" y1="948" x2="506" y2="506" stroke="#d4a64a" stroke-width="2" opacity="0.55" />
  <line x1="948" y1="948" x2="506" y2="506" stroke="#d4a64a" stroke-width="2" opacity="0.55" />
  ${corners}
  <circle cx="506" cy="516" r="184" fill="#2b070d" opacity="0.45" />
  ${sealNotches}
  <circle cx="506" cy="506" r="144" fill="url(#sg-gold)" stroke="#f9e8e4" stroke-width="3" />
  <circle cx="506" cy="506" r="118" fill="none" stroke="#6f460f" stroke-width="4" opacity="0.7" />
  <circle cx="506" cy="506" r="108" fill="none" stroke="#fae1a1" stroke-width="1.8" opacity="0.8" />
  ${filigree}
  <circle cx="506" cy="506" r="46" fill="#7a1f2b" stroke="#fae1a1" stroke-width="3" />
  <polygon points="506,472 517,495 542,499 524,516 528,540 506,528 484,540 488,516 470,499 495,495" fill="#f6d592" />
</svg>`;
}

function buildPeacockHall3dSvg() {
  const barbs = Array.from({ length: 36 }, (_, i) => {
    const a = i * 10;
    const [x1, y1] = polar(506, 506, 150, a);
    const [x2, y2] = polar(506, 506, 330, a);
    const color = i % 2 === 0 ? '#d4a64a' : '#4ab5a5';
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="3" opacity="0.72" />
    <circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="5" fill="#f3cf7a" opacity="0.85" />`;
  }).join('\n');

  const featherEyes = Array.from({ length: 8 }, (_, i) => {
    const a = i * 45;
    const [cx, cy] = polar(506, 506, 285, a);
    return `<g transform="translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${a + 90})">
      <ellipse cx="0" cy="0" rx="22" ry="34" fill="#14655a" stroke="#d4a64a" stroke-width="2.5" />
      <ellipse cx="0" cy="3" rx="13" ry="20" fill="#0e4f5c" />
      <circle cx="0" cy="5" r="7" fill="#f3cf7a" />
    </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="ph-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b3e49" />
      <stop offset="50%" stop-color="#0e4f5c" />
      <stop offset="100%" stop-color="#14655a" />
    </linearGradient>
    <radialGradient id="ph-core" cx="50%" cy="46%" r="48%">
      <stop offset="0%" stop-color="#40b5a4" />
      <stop offset="60%" stop-color="#14655a" />
      <stop offset="100%" stop-color="#09333c" />
    </radialGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#ph-bg)" />
  <polygon points="74,74 938,74 888,124 124,124" fill="#1c786c" opacity="0.55" />
  <polygon points="74,938 938,938 888,888 124,888" fill="#072830" opacity="0.7" />
  <polygon points="74,74 124,124 124,888 74,938" fill="#176a61" opacity="0.6" />
  <polygon points="938,74 888,124 888,888 938,938" fill="#082d36" opacity="0.65" />
  <rect x="124" y="124" width="764" height="764" rx="22" fill="url(#ph-core)" stroke="#d4a64a" stroke-width="4" />
  <rect x="148" y="148" width="716" height="716" rx="16" fill="none" stroke="#8ad4c7" stroke-width="1.5" opacity="0.55" />
  ${barbs}
  ${featherEyes}
  <ellipse cx="506" cy="506" rx="145" ry="184" fill="#d4a64a" opacity="0.92" />
  <ellipse cx="506" cy="512" rx="116" ry="150" fill="#188477" stroke="#f7e8c1" stroke-width="3" />
  <ellipse cx="506" cy="520" rx="80" ry="104" fill="#0e4f5c" stroke="#d4a64a" stroke-width="3" />
  <ellipse cx="506" cy="528" rx="44" ry="58" fill="#082c3a" />
  <circle cx="486" cy="506" r="14" fill="#8be0d2" opacity="0.85" />
</svg>`;
}

const specs = [
  { id: 'emerald-arch', build: buildEmeraldArchSvg },
  { id: 'temple-doors', build: buildTempleDoorsSvg },
  { id: 'sealed-in-gold', build: buildSealedInGoldSvg },
  { id: 'peacock-hall-3d', build: buildPeacockHall3dSvg },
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
