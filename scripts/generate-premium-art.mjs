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

function buildEmeraldDetailsSvg() {
  const bangles = [0, 1, 2].map((i) => {
    const cx = 330 + i * 170;
    return `<circle cx="${cx}" cy="560" r="118" fill="none" stroke="url(#ed-gold)" stroke-width="26" />
    <circle cx="${cx}" cy="560" r="118" fill="none" stroke="#7a5a12" stroke-width="2" opacity="0.5" />
    <circle cx="${cx}" cy="560" r="92" fill="none" stroke="#f6d592" stroke-width="3" opacity="0.7" />`;
  }).join('\n');
  const marigolds = Array.from({ length: 9 }, (_, i) => {
    const x = 120 + i * 94;
    const y = 170 + Math.sin(i * 0.9) * 22;
    return `<circle cx="${x}" cy="${y}" r="30" fill="${i % 2 ? '#f4b53f' : '#e88b23'}" stroke="#7a3e08" stroke-width="2" />
    <circle cx="${x}" cy="${y}" r="13" fill="#ffd87a" />
    <circle cx="${x}" cy="${y}" r="5" fill="#b4552d" />`;
  }).join('\n');
  const jasmine = Array.from({ length: 14 }, (_, i) => {
    const x = 90 + ((i * 67) % 830);
    const y = 800 + ((i * 53) % 130);
    return `<circle cx="${x}" cy="${y}" r="9" fill="#fdf8ec" stroke="#cbb98a" stroke-width="1.5" />
    <circle cx="${x}" cy="${y}" r="3" fill="#e8c85a" />`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="ed-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f4a3a" />
      <stop offset="55%" stop-color="#0a352b" />
      <stop offset="100%" stop-color="#07241d" />
    </linearGradient>
    <linearGradient id="ed-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f0cb78" />
      <stop offset="50%" stop-color="#d4a64a" />
      <stop offset="100%" stop-color="#9e7424" />
    </linearGradient>
    <radialGradient id="ed-silk" cx="50%" cy="55%" r="60%">
      <stop offset="0%" stop-color="#17614c" />
      <stop offset="100%" stop-color="#0a352b" />
    </radialGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#ed-bg)" />
  <rect x="40" y="40" width="932" height="932" fill="none" stroke="#d4a64a" stroke-width="3" opacity="0.6" />
  <rect x="70" y="300" width="872" height="560" rx="10" fill="url(#ed-silk)" stroke="#d4a64a" stroke-width="2" opacity="0.85" />
  <path d="M 70 300 Q 506 260 942 300" fill="none" stroke="#d4a64a" stroke-width="3" opacity="0.7" />
  ${marigolds}
  ${bangles}
  <g transform="translate(800, 620) rotate(24)">
    <path d="M 0 130 C -52 60 -46 -30 0 -118 C 46 -30 52 60 0 130 Z" fill="#14655a" stroke="#d4a64a" stroke-width="3" />
    <ellipse cx="0" cy="-34" rx="26" ry="40" fill="#1d7a8c" stroke="#d4a64a" stroke-width="2.5" />
    <ellipse cx="0" cy="-30" rx="13" ry="22" fill="#123a6e" />
    <circle cx="0" cy="-26" r="6" fill="#f3cf7a" />
    <path d="M 0 130 L 0 -110" stroke="#e3c878" stroke-width="2.5" />
  </g>
  ${jasmine}
  <rect x="70" y="880" width="872" height="4" fill="#d4a64a" opacity="0.5" />
</svg>`;
}

function buildEmeraldPavilionSvg() {
  const arches = [0, 1, 2].map((i) => {
    const cx = 253 + i * 253;
    return `<path d="M ${cx - 108} 880 L ${cx - 108} 560 C ${cx - 108} 420 ${cx - 60} 360 ${cx} 350 C ${cx + 60} 360 ${cx + 108} 420 ${cx + 108} 560 L ${cx + 108} 880 Z" fill="#0f4a3a" stroke="url(#ep-gold)" stroke-width="6" />
    <path d="M ${cx - 84} 880 L ${cx - 84} 566 C ${cx - 84} 448 ${cx - 46} 396 ${cx} 388 C ${cx + 46} 396 ${cx + 84} 448 ${cx + 84} 566 L ${cx + 84} 880 Z" fill="none" stroke="#e3c878" stroke-width="2.5" stroke-dasharray="8 7" opacity="0.8" />`;
  }).join('\n');
  const lanterns = [0, 1, 2, 3, 4].map((i) => {
    const x = 150 + i * 178;
    const y = 250 + (i % 2) * 46;
    return `<line x1="${x}" y1="180" x2="${x}" y2="${y}" stroke="#e3c878" stroke-width="2" />
    <rect x="${x - 20}" y="${y}" width="40" height="58" rx="16" fill="none" stroke="#e3c878" stroke-width="3" />
    <ellipse cx="${x}" cy="${y + 30}" rx="9" ry="15" fill="#f5b921" />
    <line x1="${x - 24}" y1="${y + 62}" x2="${x + 24}" y2="${y + 62}" stroke="#e3c878" stroke-width="2.5" />`;
  }).join('\n');
  const garland = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    const x = 130 + t * 752;
    const y = 640 + Math.sin(t * Math.PI) * 60;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14" fill="${i % 2 ? '#f4b53f' : '#e88b23'}" stroke="#7a3e08" stroke-width="1.5" />
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#ffd87a" />`;
  }).join('\n');
  const lamps = Array.from({ length: 7 }, (_, i) => {
    const x = 130 + i * 125;
    return `<ellipse cx="${x}" cy="928" rx="26" ry="10" fill="#d4a64a" />
    <path d="M ${x - 8} 922 Q ${x} 892 ${x + 8} 922 Z" fill="#f5b921" />
    <circle cx="${x}" cy="912" r="5" fill="#fff3c4" />`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="ep-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1d3a4d" />
      <stop offset="55%" stop-color="#7a4a3a" />
      <stop offset="100%" stop-color="#e88b23" />
    </linearGradient>
    <linearGradient id="ep-gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f0cb78" />
      <stop offset="100%" stop-color="#9e7424" />
    </linearGradient>
    <radialGradient id="ep-moon" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fdf6dd" />
      <stop offset="100%" stop-color="#e8cf8d" />
    </radialGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#ep-sky)" />
  <circle cx="506" cy="180" r="52" fill="url(#ep-moon)" opacity="0.95" />
  <circle cx="490" cy="168" r="10" fill="#d9c48a" opacity="0.6" />
  <circle cx="520" cy="192" r="7" fill="#d9c48a" opacity="0.5" />
  <rect x="60" y="880" width="892" height="92" fill="#07241d" />
  <rect x="60" y="872" width="892" height="10" fill="#0f4a3a" />
  ${arches}
  <rect x="90" y="640" width="832" height="14" fill="#0a352b" />
  ${garland}
  ${lanterns}
  ${lamps}
  <rect x="40" y="40" width="932" height="932" fill="none" stroke="#e3c878" stroke-width="3" opacity="0.55" />
</svg>`;
}

function buildEmeraldStorySvg() {
  const rain = Array.from({ length: 26 }, (_, i) => {
    const x = 150 + ((i * 83) % 700);
    const y = 180 + ((i * 47) % 300);
    return `<line x1="${x}" y1="${y}" x2="${x - 8}" y2="${y + 26}" stroke="#bcd8cc" stroke-width="3" stroke-linecap="round" opacity="0.75" />`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="es-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f6ead2" />
      <stop offset="100%" stop-color="#e9d6b4" />
    </linearGradient>
    <linearGradient id="es-steel" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#cfd6da" />
      <stop offset="50%" stop-color="#f2f5f6" />
      <stop offset="100%" stop-color="#9aa6ac" />
    </linearGradient>
    <linearGradient id="es-coffee" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8a5a2b" />
      <stop offset="100%" stop-color="#5a3413" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#es-bg)" />
  <rect x="40" y="40" width="932" height="932" fill="none" stroke="#17614c" stroke-width="3" opacity="0.6" />
  <path d="M 206 880 L 206 380 C 206 200 340 120 506 100 C 672 120 806 200 806 380 L 806 880 Z" fill="#123a4a" stroke="url(#es-gold2)" stroke-width="8" />
  <path d="M 236 880 L 236 392 C 236 228 356 152 506 134 C 656 152 776 228 776 392 L 776 880 Z" fill="#7fa8b8" opacity="0.55" />
  ${rain}
  <path d="M 236 520 Q 506 470 776 520 L 776 880 L 236 880 Z" fill="#0f4a3a" opacity="0.9" />
  <rect x="236" y="880" width="540" height="14" fill="#d4a64a" />
  <g>
    <path d="M 330 640 L 430 640 L 420 800 L 340 800 Z" fill="url(#es-steel)" stroke="#5a6a70" stroke-width="2.5" />
    <ellipse cx="380" cy="640" rx="50" ry="10" fill="#f2f5f6" stroke="#5a6a70" stroke-width="2" />
    <ellipse cx="380" cy="640" rx="38" ry="6" fill="url(#es-coffee)" />
    <path d="M 430 680 Q 470 700 430 730" fill="none" stroke="#5a6a70" stroke-width="4" />
    <path d="M 360 600 Q 372 580 360 562 M 392 600 Q 404 578 392 558" fill="none" stroke="#fff" stroke-width="3" opacity="0.7" stroke-linecap="round" />
  </g>
  <g>
    <path d="M 580 640 L 680 640 L 670 800 L 590 800 Z" fill="url(#es-steel)" stroke="#5a6a70" stroke-width="2.5" />
    <ellipse cx="630" cy="640" rx="50" ry="10" fill="#f2f5f6" stroke="#5a6a70" stroke-width="2" />
    <ellipse cx="630" cy="640" rx="38" ry="6" fill="url(#es-coffee)" />
    <path d="M 580 680 Q 540 700 580 730" fill="none" stroke="#5a6a70" stroke-width="4" />
    <path d="M 610 600 Q 622 580 610 562 M 642 600 Q 654 578 642 558" fill="none" stroke="#fff" stroke-width="3" opacity="0.7" stroke-linecap="round" />
  </g>
  <g transform="translate(506, 906)">
    <path d="M -120 0 Q -60 -26 0 0 Q 60 -26 120 0 L 120 34 L -120 34 Z" fill="#faf5e9" stroke="#17614c" stroke-width="3" />
    <line x1="0" y1="0" x2="0" y2="34" stroke="#17614c" stroke-width="2.5" />
    <line x1="-78" y1="8" x2="-30" y2="8" stroke="#c19a3f" stroke-width="2" />
    <line x1="-78" y1="18" x2="-44" y2="18" stroke="#c19a3f" stroke-width="2" />
    <line x1="30" y1="8" x2="78" y2="8" stroke="#c19a3f" stroke-width="2" />
    <line x1="44" y1="18" x2="78" y2="18" stroke="#c19a3f" stroke-width="2" />
    <circle cx="0" cy="-12" r="12" fill="none" stroke="#d4a64a" stroke-width="4" />
    <circle cx="0" cy="-12" r="4" fill="#e88b23" />
  </g>
  <defs><linearGradient id="es-gold2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f0cb78" /><stop offset="100%" stop-color="#9e7424" /></linearGradient></defs>
</svg>`;
}

function buildTempleDetailsSvg() {
  const lotus = Array.from({ length: 12 }, (_, i) => {
    const a = i * 30;
    return `<ellipse cx="506" cy="470" rx="20" ry="86" fill="#e8c85a" opacity="0.9" stroke="#8a5a12" stroke-width="2" transform="rotate(${a} 506 560)" />`;
  }).join('\n');
  const lotusInner = Array.from({ length: 8 }, (_, i) => {
    const a = i * 45 + 22;
    return `<ellipse cx="506" cy="500" rx="14" ry="52" fill="#b4552d" opacity="0.85" transform="rotate(${a} 506 560)" />`;
  }).join('\n');
  const jasmineStrings = [0, 1, 2].map((i) => {
    const y0 = 190 + i * 26;
    const dots = Array.from({ length: 11 }, (_, j) => {
      const x = 120 + j * 76;
      const y = y0 + Math.sin(j * 0.8) * 10;
      return `<circle cx="${x}" cy="${y}" r="11" fill="#fdf8ec" stroke="#cbb98a" stroke-width="1.5" /><circle cx="${x}" cy="${y}" r="4" fill="#e8c85a" />`;
    }).join('\n');
    return `<path d="M 100 ${y0} Q 506 ${y0 + 34} 912 ${y0}" fill="none" stroke="#8a6a3a" stroke-width="2.5" />${dots}`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="td2-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f3e2c6" />
      <stop offset="100%" stop-color="#e0c49a" />
    </linearGradient>
    <radialGradient id="td2-stone" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stop-color="#e8d9b8" />
      <stop offset="100%" stop-color="#c9a06a" />
    </radialGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#td2-bg)" />
  <rect x="44" y="44" width="924" height="924" fill="none" stroke="#b4552d" stroke-width="4" opacity="0.55" />
  <rect x="76" y="330" width="860" height="560" rx="8" fill="#e8d9b8" stroke="#b4552d" stroke-width="3" />
  <rect x="100" y="354" width="812" height="512" rx="4" fill="none" stroke="#b4552d" stroke-width="1.5" opacity="0.6" />
  ${jasmineStrings}
  ${lotus}
  ${lotusInner}
  <circle cx="506" cy="560" r="52" fill="#faf0de" stroke="#8a5a12" stroke-width="3" />
  <circle cx="506" cy="560" r="22" fill="#b4552d" />
  <circle cx="506" cy="560" r="8" fill="#e8c85a" />
  <g transform="translate(506, 800)">
    <ellipse cx="0" cy="26" rx="72" ry="16" fill="#c79232" stroke="#5c2f1a" stroke-width="3" />
    <path d="M -40 22 Q -52 -6 -30 4 Q -14 -14 0 -18 Q 14 -14 30 4 Q 52 -6 40 22 Z" fill="#d4a64a" stroke="#5c2f1a" stroke-width="2.5" />
    <path d="M -8 -14 Q 0 -52 8 -14 Q 0 -24 -8 -14 Z" fill="#f5b921" />
    <ellipse cx="0" cy="-34" rx="7" ry="14" fill="#fff3c4" />
  </g>
</svg>`;
}

function buildTemplePavilionSvg() {
  const tiers = [0, 1, 2, 3].map((i) => {
    const w = 420 - i * 78;
    const y = 300 - i * 78;
    return `<rect x="${506 - w / 2}" y="${y}" width="${w}" height="66" rx="6" fill="${i % 2 ? '#c9683b' : '#b4552d'}" stroke="#f6dfb8" stroke-width="2.5" />
    ${Array.from({ length: Math.max(3, 7 - i * 1) }, (_, j) => {
      const n = Math.max(3, 7 - i);
      const x = 506 - w / 2 + 30 + (j * (w - 60)) / (n - 1);
      return `<rect x="${x - 12}" y="${y + 16}" width="24" height="34" rx="10" fill="#f6dfb8" opacity="0.85" />`;
    }).join('')}`;
  }).join('\n');
  const pillars = [0, 1, 2, 3].map((i) => {
    const x = 200 + i * 204;
    return `<rect x="${x}" y="560" width="46" height="300" fill="#c9683b" stroke="#5c2f1a" stroke-width="3" />
    <rect x="${x - 10}" y="540" width="66" height="24" rx="4" fill="#d4a64a" stroke="#5c2f1a" stroke-width="2" />
    <rect x="${x - 10}" y="856" width="66" height="24" rx="4" fill="#d4a64a" stroke="#5c2f1a" stroke-width="2" />`;
  }).join('\n');
  const flowerStrings = [0, 1, 2].map((i) => {
    const y0 = 600 + i * 44;
    return `<path d="M 180 ${y0} Q 506 ${y0 + 46} 832 ${y0}" fill="none" stroke="#8a6a3a" stroke-width="2" />
    ${Array.from({ length: 12 }, (_, j) => {
      const x = 200 + j * 56;
      const y = y0 + Math.sin((j / 11) * Math.PI) * 34;
      return `<circle cx="${x}" cy="${y}" r="10" fill="${j % 2 ? '#f4b53f' : '#e88b23'}" stroke="#7a3e08" stroke-width="1.5" />`;
    }).join('')}`;
  }).join('\n');
  const lamps = Array.from({ length: 6 }, (_, i) => {
    const x = 170 + i * 135;
    return `<ellipse cx="${x}" cy="928" rx="24" ry="9" fill="#c79232" />
    <path d="M ${x - 7} 922 Q ${x} 896 ${x + 7} 922 Z" fill="#f5b921" />`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="tp-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f6c98a" />
      <stop offset="55%" stop-color="#f0a868" />
      <stop offset="100%" stop-color="#e07840" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#tp-sky)" />
  <circle cx="506" cy="240" r="72" fill="#fdf3d3" opacity="0.95" />
  <circle cx="506" cy="240" r="96" fill="none" stroke="#fdf3d3" stroke-width="2" opacity="0.5" stroke-dasharray="4 10" />
  ${tiers}
  <polygon points="506,60 540,116 472,116" fill="#d4a64a" stroke="#5c2f1a" stroke-width="3" />
  <circle cx="506" cy="132" r="14" fill="#faf0de" stroke="#5c2f1a" stroke-width="3" />
  <rect x="120" y="520" width="772" height="40" rx="6" fill="#87381a" stroke="#d4a64a" stroke-width="3" />
  ${pillars}
  ${flowerStrings}
  <rect x="120" y="880" width="772" height="80" fill="#7c3318" />
  <rect x="120" y="872" width="772" height="10" fill="#d4a64a" />
  ${lamps}
  <rect x="44" y="44" width="924" height="924" fill="none" stroke="#f6dfb8" stroke-width="3" opacity="0.7" />
</svg>`;
}

function buildTempleStorySvg() {
  const baskets = [0, 1].map((i) => {
    const x = 250 + i * 512;
    const colors = i === 0 ? ['#fdf8ec', '#e8c85a'] : ['#e88b23', '#f4b53f'];
    const flowers = Array.from({ length: 7 }, (_, j) => {
      const fx = x - 54 + j * 18;
      const fy = 700 - Math.abs(j - 3) * 12;
      return `<circle cx="${fx}" cy="${fy}" r="13" fill="${colors[j % 2]}" stroke="#7a3e08" stroke-width="1.5" />`;
    }).join('\n');
    return `<path d="M ${x - 70} 706 L ${x + 70} 706 L ${x + 52} 800 L ${x - 52} 800 Z" fill="#8a5a2b" stroke="#5c2f1a" stroke-width="3" />
    <rect x="${x - 78}" y="700" width="156" height="12" rx="4" fill="#a06a35" stroke="#5c2f1a" stroke-width="2" />
    ${flowers}`;
  }).join('\n');
  const birds = [[300, 210], [360, 180], [660, 200], [720, 168]].map(([x, y]) =>
    `<path d="M ${x} ${y} Q ${x + 12} ${y - 10} ${x + 24} ${y} Q ${x + 36} ${y - 10} ${x + 48} ${y}" fill="none" stroke="#5c2f1a" stroke-width="3" stroke-linecap="round" />`,
  ).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="ts-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fbeecb" />
      <stop offset="60%" stop-color="#f3d9a8" />
      <stop offset="100%" stop-color="#e8c48d" />
    </linearGradient>
    <linearGradient id="ts-stone" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#c9683b" />
      <stop offset="100%" stop-color="#87381a" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#ts-sky)" />
  <circle cx="506" cy="200" r="58" fill="#fdf3d3" opacity="0.9" />
  ${birds}
  <rect x="44" y="44" width="924" height="924" fill="none" stroke="#b4552d" stroke-width="4" opacity="0.55" />
  <path d="M 150 920 L 150 300 C 150 160 300 90 506 80 C 712 90 862 160 862 300 L 862 920 Z" fill="url(#ts-stone)" stroke="#5c2f1a" stroke-width="5" />
  <path d="M 190 920 L 190 320 C 190 196 322 130 506 120 C 690 130 822 196 822 320 L 822 920 Z" fill="#f9ecdc" stroke="#d4a64a" stroke-width="4" />
  <path d="M 240 920 L 240 360 C 240 250 350 180 506 172 C 662 180 772 250 772 360 L 772 920 Z" fill="#4e1e0f" />
  <circle cx="506" cy="180" r="30" fill="#faf0de" stroke="#d4a64a" stroke-width="4" />
  <circle cx="506" cy="180" r="12" fill="#b4552d" />
  <path d="M 506 210 L 506 260" stroke="#d4a64a" stroke-width="4" />
  <path d="M 240 560 Q 506 500 772 560" fill="none" stroke="#d4a64a" stroke-width="3" stroke-dasharray="10 8" opacity="0.8" />
  <g>
    <path d="M 420 620 L 420 920 M 592 620 L 592 920" stroke="#d4a64a" stroke-width="3" opacity="0.6" />
    <ellipse cx="506" cy="640" rx="60" ry="90" fill="none" stroke="#d4a64a" stroke-width="3" />
    <ellipse cx="506" cy="640" rx="34" ry="56" fill="#f6dfb8" opacity="0.9" />
  </g>
  ${baskets}
  <rect x="120" y="900" width="772" height="40" rx="4" fill="#b4552d" stroke="#d4a64a" stroke-width="3" />
</svg>`;
}

/* ---------- Naadu (Kerala village journey) helpers ---------- */
// Flat storybook shapes shared by the naadu art set: blue train, coconut
// palms, paddy fields, villagers, egrets and the white cow with her calf.
// Art direction: hand-drawn storybook Kerala — pale sky blue, leaf/paddy
// greens, warm orange road and marigold, red bus; soft flat vector shapes,
// no outlines heavier than a pencil line, joyful and calm.

function naPalm(x, y, s, lean = 0) {
  // Crown at the trunk top; fronds fan out from it and droop.
  const tx = x - 6 * s;
  const ty = y - 210 * s;
  const fronds = [-150, -105, -60, -15, 30, 75, 120].map((a) => {
    const rad = (a * Math.PI) / 180;
    const ex = tx + Math.sin(rad) * 150 * s;
    const ey = ty - Math.cos(rad) * 110 * s + 42 * s;
    const cx = tx + Math.sin(rad) * 72 * s;
    const cy = ty - Math.cos(rad) * 84 * s;
    return `<path d="M ${tx} ${ty} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="#2f6b3a" stroke-width="${11 * s}" stroke-linecap="round" />`;
  }).join('\n');
  return `<g transform="rotate(${lean} ${x} ${y})">
    <path d="M ${x} ${y} Q ${x + 14 * s} ${y - 120 * s} ${tx} ${ty}" fill="none" stroke="#7a4a22" stroke-width="${16 * s}" stroke-linecap="round" />
    ${fronds}
    <circle cx="${tx - 14 * s}" cy="${ty + 12 * s}" r="${13 * s}" fill="#6b4423" />
    <circle cx="${tx + 14 * s}" cy="${ty + 16 * s}" r="${11 * s}" fill="#6b4423" />
  </g>`;
}

function naTrain(x, y, w, h) {
  // Side view: blue locomotive + two coaches, cream windows, dark wheels.
  const carW = w / 3;
  const cars = [0, 1, 2].map((i) => {
    const cx = x + i * carW;
    const windows = [0, 1, 2].map((j) => {
      const wx = cx + 18 + j * ((carW - 36) / 3);
      return `<rect x="${wx.toFixed(1)}" y="${(y + h * 0.22).toFixed(1)}" width="${((carW - 36) / 3 - 10).toFixed(1)}" height="${(h * 0.34).toFixed(1)}" rx="6" fill="#fdf3d3" stroke="#1d4e89" stroke-width="2" />`;
    }).join('\n');
    return `<rect x="${cx + 3}" y="${y}" width="${carW - 6}" height="${h}" rx="10" fill="${i === 0 ? '#2b6cb0' : '#3b82c4'}" stroke="#1d4e89" stroke-width="3" />
    ${windows}
    <rect x="${cx + 3}" y="${(y + h * 0.68).toFixed(1)}" width="${carW - 6}" height="${(h * 0.14).toFixed(1)}" fill="#f4b53f" />`;
  }).join('\n');
  const wheels = [0, 1, 2, 3, 4, 5].map((i) => {
    const wx = x + 30 + i * ((w - 60) / 5);
    return `<circle cx="${wx.toFixed(1)}" cy="${y + h + 12}" r="13" fill="#1f2937" /><circle cx="${wx.toFixed(1)}" cy="${y + h + 12}" r="5" fill="#9ca3af" />`;
  }).join('\n');
  return `<g>
    <rect x="${x - 14}" y="${y - 34}" width="16" height="40" rx="4" fill="#1d4e89" />
    <circle cx="${x - 6}" cy="${y - 40}" r="12" fill="#fdf3d3" opacity="0.85" />
    <circle cx="${x - 6}" cy="${y - 58}" r="9" fill="#fdf3d3" opacity="0.55" />
    ${cars}
    <rect x="${x}" y="${y + h + 24}" width="${w}" height="6" fill="#5b4636" />
    ${wheels}
  </g>`;
}

function naPerson(x, y, s, shirt, skin = '#b07a4f') {
  return `<g>
    <circle cx="${x}" cy="${y - 62 * s}" r="${13 * s}" fill="${skin}" />
    <path d="M ${x - 13 * s} ${y - 74 * s} Q ${x} ${y - 86 * s} ${x + 13 * s} ${y - 74 * s} Q ${x} ${y - 66 * s} ${x - 13 * s} ${y - 74 * s}" fill="#2f2a26" />
    <path d="M ${x - 16 * s} ${y - 48 * s} L ${x + 16 * s} ${y - 48 * s} L ${x + 12 * s} ${y + 6 * s} L ${x - 12 * s} ${y + 6 * s} Z" fill="${shirt}" />
    <rect x="${x - 12 * s}" y="${y + 6 * s}" width="${24 * s}" height="${34 * s}" fill="#f7f3e8" stroke="#d8cdb4" stroke-width="1.5" />
    <path d="M ${x - 8 * s} ${y + 40 * s} L ${x - 8 * s} ${y + 62 * s} M ${x + 8 * s} ${y + 40 * s} L ${x + 8 * s} ${y + 62 * s}" stroke="${skin}" stroke-width="${7 * s}" stroke-linecap="round" />
  </g>`;
}

function naBird(x, y, s = 1, color = '#3a4a3f') {
  return `<path d="M ${x} ${y} Q ${x + 12 * s} ${y - 10 * s} ${x + 24 * s} ${y} Q ${x + 36 * s} ${y - 10 * s} ${x + 48 * s} ${y}" fill="none" stroke="${color}" stroke-width="${3 * s}" stroke-linecap="round" />`;
}

function naEgret(x, y, s = 1) {
  return `<g stroke="#f7f7f2" stroke-width="${4 * s}" stroke-linecap="round" fill="none">
    <path d="M ${x} ${y} Q ${x + 6 * s} ${y - 18 * s} ${x + 2 * s} ${y - 30 * s}" />
    <path d="M ${x + 2 * s} ${y - 30 * s} L ${x + 16 * s} ${y - 34 * s}" />
    <path d="M ${x} ${y} L ${x - 4 * s} ${y + 22 * s} M ${x} ${y} L ${x + 6 * s} ${y + 22 * s}" />
    <ellipse cx="${x - 2 * s}" cy="${y + 2 * s}" rx="${12 * s}" ry="${7 * s}" fill="#f7f7f2" stroke="none" />
  </g>`;
}

function naCow(x, y, s = 1) {
  return `<g>
    <ellipse cx="${x}" cy="${y}" rx="${64 * s}" ry="${34 * s}" fill="#fdfdf8" stroke="#d8d2c0" stroke-width="2" />
    <circle cx="${x + 62 * s}" cy="${y - 22 * s}" r="${20 * s}" fill="#fdfdf8" stroke="#d8d2c0" stroke-width="2" />
    <path d="M ${x + 52 * s} ${y - 38 * s} L ${x + 46 * s} ${y - 50 * s} M ${x + 70 * s} ${y - 40 * s} L ${x + 76 * s} ${y - 50 * s}" stroke="#d8c2a0" stroke-width="${4 * s}" stroke-linecap="round" />
    <circle cx="${x + 68 * s}" cy="${y - 24 * s}" r="2.5" fill="#2f2a26" />
    <ellipse cx="${x + 82 * s}" cy="${y - 14 * s}" rx="${7 * s}" ry="${5 * s}" fill="#e8b48a" />
    <path d="M ${x - 58 * s} ${y - 6 * s} Q ${x - 78 * s} ${y - 26 * s} ${x - 66 * s} ${y - 40 * s}" fill="none" stroke="#fdfdf8" stroke-width="${8 * s}" stroke-linecap="round" />
    <path d="M ${x - 40 * s} ${y + 28 * s} L ${x - 40 * s} ${y + 52 * s} M ${x - 8 * s} ${y + 30 * s} L ${x - 8 * s} ${y + 52 * s} M ${x + 28 * s} ${y + 30 * s} L ${x + 28 * s} ${y + 52 * s} M ${x + 52 * s} ${y + 26 * s} L ${x + 52 * s} ${y + 52 * s}" stroke="#e8e2d2" stroke-width="${8 * s}" stroke-linecap="round" />
    <path d="M ${x - 20 * s} ${y - 28 * s} Q ${x} ${y - 36 * s} ${x + 22 * s} ${y - 26 * s}" fill="none" stroke="#e8b48a" stroke-width="${5 * s}" opacity="0.7" />
  </g>`;
}

function naPetals(seed, count, w = 1012, h = 1012) {
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  return Array.from({ length: count }, () => {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = 4 + rnd() * 7;
    const c = ['#f08c1e', '#f5b921', '#e8a33d', '#7fb069'][Math.floor(rnd() * 4)];
    const rot = rnd() * 180;
    return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${r.toFixed(1)}" ry="${(r * 0.55).toFixed(1)}" fill="${c}" opacity="0.85" transform="rotate(${rot.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" />`;
  }).join('\n');
}

function buildNaaduSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="na-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#bfe0ee" />
      <stop offset="55%" stop-color="#dceef5" />
      <stop offset="100%" stop-color="#f2f7e8" />
    </linearGradient>
    <linearGradient id="na-paddy" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#8fbf6f" />
      <stop offset="100%" stop-color="#5d8f4e" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#na-sky)" />
  <circle cx="830" cy="150" r="62" fill="#fbe9a8" opacity="0.95" />
  <ellipse cx="220" cy="130" rx="90" ry="26" fill="#ffffff" opacity="0.85" />
  <ellipse cx="560" cy="90" rx="70" ry="20" fill="#ffffff" opacity="0.7" />
  ${naBird(300, 210)}${naBird(380, 180, 0.8)}${naBird(700, 230, 1.1)}
  <path d="M 0 420 Q 260 330 506 380 Q 760 430 1012 350 L 1012 1012 L 0 1012 Z" fill="#7fae7a" />
  <path d="M 0 520 Q 300 440 560 500 Q 820 556 1012 490 L 1012 1012 L 0 1012 Z" fill="url(#na-paddy)" />
  <path d="M 0 700 Q 506 640 1012 700 L 1012 1012 L 0 1012 Z" fill="#6aa84f" />
  <g stroke="#4e7a3e" stroke-width="3" opacity="0.5">
    <path d="M 60 560 L 200 760 M 300 540 L 380 770 M 560 560 L 600 780 M 800 540 L 860 760" />
  </g>
  <rect x="0" y="640" width="1012" height="26" fill="#8a6a45" />
  <rect x="0" y="666" width="1012" height="10" fill="#5b4636" />
  ${naTrain(90, 560, 832, 78)}
  <path d="M 0 830 Q 506 780 1012 830 L 1012 1012 L 0 1012 Z" fill="#e88b23" />
  <path d="M 0 900 Q 506 860 1012 900" fill="none" stroke="#fdf3d3" stroke-width="6" stroke-dasharray="26 22" />
  ${naPalm(110, 830, 1.05, -6)}
  ${naPalm(930, 850, 0.95, 5)}
  ${naCow(700, 940, 0.9)}
  ${naCow(830, 962, 0.55)}
  ${naPerson(300, 780, 1, '#e2574c')}
  ${naPerson(360, 786, 0.95, '#2b6cb0')}
  ${naEgret(180, 720, 1.1)}${naEgret(230, 740, 0.9)}${naEgret(620, 730, 1)}
  ${naPetals(7, 26)}
</svg>`;
}

function buildNaaduStreetSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="ns-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#bfe0ee" />
      <stop offset="100%" stop-color="#eef7e8" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#ns-sky)" />
  <ellipse cx="200" cy="120" rx="86" ry="24" fill="#ffffff" opacity="0.85" />
  ${naBird(520, 150)}${naBird(600, 120, 0.8)}${naBird(760, 170, 1.1)}
  <path d="M 0 470 Q 300 400 560 450 Q 820 500 1012 430 L 1012 1012 L 0 1012 Z" fill="#7fae7a" />
  <path d="M 0 620 Q 506 560 1012 620 L 1012 1012 L 0 1012 Z" fill="#6aa84f" />
  <path d="M 0 1012 L 0 780 Q 300 700 506 760 Q 760 830 1012 740 L 1012 1012 Z" fill="#e88b23" />
  <path d="M 0 830 Q 300 760 506 820 Q 760 890 1012 800" fill="none" stroke="#fdf3d3" stroke-width="6" stroke-dasharray="26 22" />
  <g>
    <rect x="90" y="520" width="240" height="190" fill="#f7f0dc" stroke="#b08d57" stroke-width="3" />
    <path d="M 60 530 L 210 420 L 360 530 Z" fill="#b4552d" stroke="#7a3418" stroke-width="3" />
    <g stroke="#7a3418" stroke-width="2" opacity="0.6">
      <path d="M 110 505 L 140 470 M 160 492 L 185 452 M 220 480 L 240 448 M 280 492 L 300 458 M 320 505 L 340 478" />
    </g>
    <rect x="185" y="600" width="70" height="110" rx="6" fill="#7a4a22" />
    <rect x="120" y="560" width="46" height="46" fill="#bfe0ee" stroke="#7a4a22" stroke-width="3" />
    <rect x="274" y="560" width="46" height="46" fill="#bfe0ee" stroke="#7a4a22" stroke-width="3" />
    <rect x="130" y="470" width="160" height="34" rx="6" fill="#ffe9a8" stroke="#b08d57" stroke-width="3" />
    <circle cx="210" cy="487" r="9" fill="#e2574c" />
  </g>
  <g>
    <rect x="560" y="560" width="260" height="150" fill="#fdf3d3" stroke="#b08d57" stroke-width="3" />
    <path d="M 540 560 L 840 560 L 820 500 L 560 500 Z" fill="#f08c1e" />
    <path d="M 560 500 L 840 500 L 840 530 L 560 530 Z" fill="#fdf3d3" />
    <rect x="600" y="620" width="180" height="90" fill="#c98d4b" stroke="#7a4a22" stroke-width="3" />
    <rect x="640" y="600" width="26" height="22" rx="4" fill="#b4552d" />
    <rect x="700" y="600" width="26" height="22" rx="4" fill="#b4552d" />
    <rect x="620" y="470" width="140" height="30" rx="6" fill="#123a2a" />
    <circle cx="690" cy="485" r="8" fill="#f5b921" />
  </g>
  ${naPalm(880, 760, 1.1, 4)}
  ${naPerson(430, 700, 1, '#f4f1e6')}
  <g transform="translate(430 700)">
    <rect x="-34" y="-30" width="16" height="26" rx="4" fill="#b9c4cc" stroke="#5b6b76" stroke-width="2" />
    <rect x="18" y="-30" width="16" height="26" rx="4" fill="#b9c4cc" stroke="#5b6b76" stroke-width="2" />
  </g>
  <g>
    <circle cx="180" cy="830" r="26" fill="none" stroke="#2f2a26" stroke-width="6" />
    <circle cx="330" cy="830" r="26" fill="none" stroke="#2f2a26" stroke-width="6" />
    <path d="M 180 830 L 250 760 L 330 830 M 250 760 L 250 700 M 250 700 L 300 700" fill="none" stroke="#2f2a26" stroke-width="6" stroke-linecap="round" />
    <path d="M 250 700 L 236 690 M 250 700 L 264 690" stroke="#2f2a26" stroke-width="5" stroke-linecap="round" />
  </g>
  ${naPerson(255, 700, 0.9, '#2b6cb0')}
  <g>
    <circle cx="620" cy="880" r="24" fill="none" stroke="#1f2937" stroke-width="7" />
    <circle cx="770" cy="880" r="24" fill="none" stroke="#1f2937" stroke-width="7" />
    <path d="M 620 880 L 700 830 L 770 880 M 700 830 L 690 790 L 740 790" fill="none" stroke="#b3261e" stroke-width="7" stroke-linecap="round" />
    <circle cx="690" cy="782" r="10" fill="#f5b921" />
  </g>
  ${naPerson(700, 800, 0.9, '#e8b48a')}
  ${naPetals(21, 18)}
</svg>`;
}

function buildNaaduBusSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="nb-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#bfe0ee" />
      <stop offset="60%" stop-color="#e8f3e0" />
      <stop offset="100%" stop-color="#f7e9c8" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#nb-sky)" />
  <circle cx="820" cy="140" r="56" fill="#fbe9a8" opacity="0.95" />
  ${naBird(240, 160)}${naBird(320, 130, 0.8)}${naBird(560, 180, 1.1)}
  <path d="M 0 560 Q 300 480 560 530 Q 820 580 1012 500 L 1012 1012 L 0 1012 Z" fill="#7fae7a" />
  <path d="M 0 700 Q 506 640 1012 700 L 1012 1012 L 0 1012 Z" fill="#6aa84f" />
  ${naPalm(120, 700, 1.0, -5)}
  ${naPalm(920, 720, 1.05, 5)}
  <g>
    <rect x="120" y="330" width="772" height="330" rx="34" fill="#c0392b" stroke="#7a1f16" stroke-width="5" />
    <rect x="120" y="560" width="772" height="46" fill="#f5b921" />
    <rect x="150" y="380" width="712" height="110" rx="14" fill="#bfe0ee" stroke="#7a1f16" stroke-width="4" />
    <g stroke="#7a1f16" stroke-width="4">
      <path d="M 300 380 L 300 490 M 450 380 L 450 490 M 600 380 L 600 490 M 740 380 L 740 490" />
    </g>
    <rect x="330" y="300" width="352" height="52" rx="10" fill="#fdf3d3" stroke="#7a1f16" stroke-width="4" />
    <circle cx="360" cy="326" r="12" fill="#f5b921" />
    <circle cx="652" cy="326" r="12" fill="#f5b921" />
    <text x="506" y="326" text-anchor="middle" dominant-baseline="central" font-family="Georgia, serif" font-size="30" font-weight="700" fill="#7a1f16">23 JAN 2027</text>
    <circle cx="210" cy="580" r="22" fill="#fdf3d3" stroke="#7a1f16" stroke-width="4" />
    <circle cx="802" cy="580" r="22" fill="#fdf3d3" stroke="#7a1f16" stroke-width="4" />
    <circle cx="210" cy="580" r="9" fill="#f5b921" />
    <circle cx="802" cy="580" r="9" fill="#f5b921" />
    <circle cx="270" cy="700" r="52" fill="#1f2937" />
    <circle cx="270" cy="700" r="22" fill="#9ca3af" />
    <circle cx="742" cy="700" r="52" fill="#1f2937" />
    <circle cx="742" cy="700" r="22" fill="#9ca3af" />
  </g>
  <path d="M 0 760 Q 506 720 1012 760 L 1012 1012 L 0 1012 Z" fill="#e88b23" />
  <path d="M 0 850 Q 506 820 1012 850" fill="none" stroke="#fdf3d3" stroke-width="6" stroke-dasharray="26 22" />
  ${naPerson(90, 700, 0.9, '#2b6cb0')}
  ${naPerson(930, 700, 0.9, '#e2574c')}
  ${naPetals(33, 16)}
</svg>`;
}

function buildNaaduPhoto1Svg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="np1-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f7e3b8" />
      <stop offset="100%" stop-color="#f2c98f" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#np1-sky)" />
  <circle cx="760" cy="170" r="58" fill="#fdf3d3" opacity="0.9" />
  ${naBird(240, 150)}${naBird(320, 120, 0.8)}
  <path d="M 0 560 Q 506 480 1012 560 L 1012 1012 L 0 1012 Z" fill="#8fbf6f" />
  <g>
    <rect x="180" y="420" width="652" height="330" fill="#f7f0dc" stroke="#b08d57" stroke-width="4" />
    <path d="M 150 430 L 506 300 L 862 430 Z" fill="#b4552d" stroke="#7a3418" stroke-width="4" />
    <rect x="150" y="430" width="712" height="26" fill="#f08c1e" />
    <rect x="240" y="520" width="90" height="90" fill="#bfe0ee" stroke="#7a4a22" stroke-width="3" />
    <rect x="682" y="520" width="90" height="90" fill="#bfe0ee" stroke="#7a4a22" stroke-width="3" />
    <rect x="300" y="640" width="412" height="110" fill="#c98d4b" stroke="#7a4a22" stroke-width="4" />
    <rect x="330" y="600" width="30" height="42" rx="6" fill="#b4552d" />
    <rect x="380" y="606" width="30" height="36" rx="6" fill="#b4552d" />
    <rect x="600" y="600" width="30" height="42" rx="6" fill="#b4552d" />
    <rect x="650" y="606" width="30" height="36" rx="6" fill="#b4552d" />
  </g>
  ${naPerson(400, 640, 1.25, '#2b6cb0')}
  ${naPerson(612, 640, 1.25, '#e2574c')}
  <g>
    <path d="M 506 560 L 506 600" stroke="#7a4a22" stroke-width="4" />
    <ellipse cx="506" cy="630" rx="16" ry="24" fill="#f5b921" stroke="#c98d1e" stroke-width="3" />
  </g>
  ${naPetals(45, 14)}
</svg>`;
}

function buildNaaduPhoto2Svg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="np2-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#bfe0ee" />
      <stop offset="100%" stop-color="#eef7e8" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#np2-sky)" />
  <ellipse cx="220" cy="120" rx="86" ry="24" fill="#ffffff" opacity="0.85" />
  ${naBird(600, 150)}${naBird(680, 120, 0.8)}
  <path d="M 0 520 Q 506 440 1012 520 L 1012 1012 L 0 1012 Z" fill="#8fbf6f" />
  <g>
    <rect x="90" y="380" width="380" height="150" rx="24" fill="#c0392b" stroke="#7a1f16" stroke-width="4" />
    <rect x="110" y="410" width="340" height="60" rx="10" fill="#bfe0ee" stroke="#7a1f16" stroke-width="3" />
    <rect x="90" y="500" width="380" height="30" fill="#f5b921" />
    <circle cx="170" cy="560" r="34" fill="#1f2937" />
    <circle cx="390" cy="560" r="34" fill="#1f2937" />
  </g>
  <g>
    <rect x="560" y="420" width="330" height="330" fill="#f7f0dc" stroke="#b08d57" stroke-width="4" />
    <path d="M 540 430 L 725 340 L 910 430 Z" fill="#b4552d" stroke="#7a3418" stroke-width="4" />
    <rect x="600" y="560" width="250" height="24" rx="6" fill="#c98d4b" />
    <rect x="620" y="584" width="16" height="166" fill="#7a4a22" />
    <rect x="814" y="584" width="16" height="166" fill="#7a4a22" />
  </g>
  ${naPerson(640, 580, 1.15, '#e2574c')}
  ${naPerson(800, 580, 1.15, '#2b6cb0')}
  <g>
    <rect x="300" y="640" width="180" height="16" rx="6" fill="#fdf3d3" stroke="#b08d57" stroke-width="3" />
    <path d="M 320 656 L 320 760 M 460 656 L 460 760" stroke="#7a4a22" stroke-width="6" />
  </g>
  ${naEgret(220, 700, 1.1)}${naEgret(280, 720, 0.9)}
  ${naPetals(57, 14)}
</svg>`;
}

function buildNaaduPhoto3Svg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="np3-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#bfe0ee" />
      <stop offset="55%" stop-color="#dceef5" />
      <stop offset="100%" stop-color="#f2f7e8" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#np3-sky)" />
  <circle cx="830" cy="150" r="56" fill="#fbe9a8" opacity="0.95" />
  ${naBird(280, 160)}${naBird(360, 130, 0.8)}${naBird(620, 190, 1.1)}
  <path d="M 0 430 Q 300 350 560 400 Q 820 450 1012 380 L 1012 1012 L 0 1012 Z" fill="#7fae7a" />
  <path d="M 0 560 Q 506 480 1012 560 L 1012 1012 L 0 1012 Z" fill="#5d8f4e" />
  <path d="M 430 560 L 580 560 L 640 1012 L 370 1012 Z" fill="#c98d4b" stroke="#a06a35" stroke-width="3" />
  <g stroke="#4e7a3e" stroke-width="3" opacity="0.5">
    <path d="M 80 620 L 160 900 M 220 600 L 260 920 M 760 600 L 800 920 M 880 620 L 920 900" />
  </g>
  ${naTrain(60, 470, 560, 52)}
  ${naPerson(470, 700, 1.2, '#2b6cb0')}
  ${naPerson(560, 706, 1.15, '#e2574c')}
  ${naEgret(180, 760, 1.1)}${naEgret(240, 790, 0.9)}${naEgret(780, 770, 1)}
  ${naCow(820, 900, 0.7)}
  ${naPetals(69, 18)}
</svg>`;
}

function buildNaaduChaiSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="nc-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#cfe9f2" />
      <stop offset="60%" stop-color="#eef7e8" />
      <stop offset="100%" stop-color="#f7e9c8" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#nc-sky)" />
  <circle cx="180" cy="140" r="54" fill="#fbe9a8" opacity="0.95" />
  ${naBird(520, 150)}${naBird(600, 120, 0.8)}
  <path d="M 0 440 Q 300 370 560 420 Q 820 470 1012 400 L 1012 1012 L 0 1012 Z" fill="#7fae7a" />
  <path d="M 0 560 Q 506 500 1012 560 L 1012 1012 L 0 1012 Z" fill="#6aa84f" />
  ${naTrain(120, 480, 772, 66)}
  ${naPerson(180, 540, 0.9, '#e2574c')}
  ${naPerson(240, 546, 0.85, '#2b6cb0')}
  ${naPalm(880, 620, 1.0, 5)}
  <g>
    <rect x="120" y="640" width="772" height="40" rx="8" fill="#8a5a2b" stroke="#5c2f1a" stroke-width="3" />
    <rect x="160" y="680" width="30" height="180" fill="#6b4423" />
    <rect x="822" y="680" width="30" height="180" fill="#6b4423" />
    <g stroke="#5c2f1a" stroke-width="3" opacity="0.5">
      <path d="M 300 640 L 300 680 M 506 640 L 506 680 M 700 640 L 700 680" />
    </g>
  </g>
  <g>
    <path d="M 430 640 L 580 640 L 566 780 L 444 780 Z" fill="#fdf3d3" stroke="#b08d57" stroke-width="4" />
    <path d="M 438 668 L 572 668 L 564 760 L 446 760 Z" fill="#d98a2b" />
    <path d="M 438 668 L 572 668 L 570 700 L 440 700 Z" fill="#f4b53f" />
    <path d="M 580 680 Q 620 690 600 716" fill="none" stroke="#b08d57" stroke-width="5" />
    <path d="M 470 620 Q 460 580 474 548 M 506 620 Q 516 576 502 542 M 540 620 Q 530 584 544 552" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" opacity="0.8" />
  </g>
  <g>
    <ellipse cx="700" cy="620" rx="90" ry="26" fill="#7fb069" />
    <path d="M 640 620 Q 660 560 700 540 Q 740 560 760 620 Q 730 600 700 600 Q 670 600 640 620Z" fill="#f5c542" stroke="#c98d1e" stroke-width="3" />
    <path d="M 680 610 Q 700 560 720 610 M 660 612 Q 680 566 700 612" fill="none" stroke="#c98d1e" stroke-width="3" />
  </g>
  ${naEgret(340, 600, 1)}${naEgret(660, 600, 0.9)}
  ${naPetals(81, 16)}
</svg>`;
}

function buildNaaduSunsetSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1012 1012" width="1012" height="1012">
  <defs>
    <linearGradient id="nsun-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f2a0a0" />
      <stop offset="45%" stop-color="#f7b98a" />
      <stop offset="75%" stop-color="#f7d9b0" />
      <stop offset="100%" stop-color="#fbe9c8" />
    </linearGradient>
  </defs>
  <rect width="1012" height="1012" fill="url(#nsun-sky)" />
  <circle cx="506" cy="560" r="120" fill="#fbe9a8" opacity="0.95" />
  <circle cx="506" cy="560" r="170" fill="#fbe9a8" opacity="0.3" />
  ${naBird(260, 220, 1.1, '#5b3a3a')}${naBird(360, 180, 0.9, '#5b3a3a')}${naBird(680, 240, 1.2, '#5b3a3a')}${naBird(760, 190, 0.9, '#5b3a3a')}
  <path d="M 0 620 Q 300 560 560 600 Q 820 640 1012 580 L 1012 1012 L 0 1012 Z" fill="#5d8f4e" />
  <path d="M 0 720 Q 506 660 1012 720 L 1012 1012 L 0 1012 Z" fill="#4e7a3e" />
  <rect x="0" y="640" width="1012" height="22" fill="#3a3a2e" />
  ${naTrain(90, 570, 832, 72)}
  <g fill="#1f2a1e">
    <path d="M 120 1012 L 120 760 Q 108 640 96 600 Q 140 660 150 760 L 150 1012 Z" />
    <path d="M 150 760 Q 60 700 20 640 Q 90 690 140 720 Q 120 660 130 600 Q 160 680 160 740 Q 200 660 260 620 Q 210 700 180 760 Z" />
    <path d="M 880 1012 L 880 780 Q 868 670 856 630 Q 900 690 910 780 L 910 1012 Z" />
    <path d="M 910 780 Q 820 720 780 660 Q 850 710 900 740 Q 880 680 890 620 Q 920 700 920 760 Q 960 680 1012 650 L 1012 700 Q 960 740 940 780 Z" />
  </g>
  ${naCow(620, 900, 0.8)}
  ${naPetals(93, 14)}
</svg>`;
}

const specs = [
  { id: 'emerald-arch', build: buildEmeraldArchSvg },
  { id: 'temple-doors', build: buildTempleDoorsSvg },
  { id: 'sealed-in-gold', build: buildSealedInGoldSvg },
  { id: 'peacock-hall-3d', build: buildPeacockHall3dSvg },
  { id: 'emerald-details', build: buildEmeraldDetailsSvg },
  { id: 'emerald-pavilion', build: buildEmeraldPavilionSvg },
  { id: 'emerald-story', build: buildEmeraldStorySvg },
  { id: 'temple-details', build: buildTempleDetailsSvg },
  { id: 'temple-pavilion', build: buildTemplePavilionSvg },
  { id: 'temple-story', build: buildTempleStorySvg },
  { id: 'naadu', build: buildNaaduSvg },
  { id: 'naadu-street', build: buildNaaduStreetSvg },
  { id: 'naadu-bus', build: buildNaaduBusSvg },
  { id: 'naadu-photo-1', build: buildNaaduPhoto1Svg },
  { id: 'naadu-photo-2', build: buildNaaduPhoto2Svg },
  { id: 'naadu-photo-3', build: buildNaaduPhoto3Svg },
  { id: 'naadu-chai', build: buildNaaduChaiSvg },
  { id: 'naadu-sunset', build: buildNaaduSunsetSvg },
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
