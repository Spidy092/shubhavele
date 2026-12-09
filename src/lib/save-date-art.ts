/* Original Shubhavele vector studies, created for this off-app approval comp. */
export const saveDateArt = (() => {
  'use strict';

  const repeat = (count: number, draw: (index: number) => string) => Array.from({ length: count }, (_, i) => draw(i)).join('');
  const n = (value: number) => Number(value.toFixed(2));
  const point = (x: number, y: number, radius: number, degrees: number) => {
    const angle = degrees * Math.PI / 180;
    return [n(x + radius * Math.cos(angle)), n(y + radius * Math.sin(angle))];
  };
  const dots = (count: number, color: string, dy = -25) => repeat(count, (i) => {
    const x = 20 + (i * 139 + 33) % 320;
    const y = 36 + (i * 79 + 17) % 342;
    return `<circle class="stda-rise" cx="${x}" cy="${y}" r="${1 + (i % 4) * .38}" fill="${color}" opacity="${.28 + .12 * (i % 5)}" style="--drift:${i % 2 ? -11 : 17}px;--dy:${dy - (i % 3) * 8}px;--i:${i % 9}"/>`;
  });
  const star = (x: number, y: number, radius: number, fill: string) =>
    `<path d="M${x} ${y-radius} Q${x+1} ${y-1} ${x+radius} ${y} Q${x+1} ${y+1} ${x} ${y+radius} Q${x-1} ${y+1} ${x-radius} ${y} Q${x-1} ${y-1} ${x} ${y-radius}Z" fill="${fill}"/>`;
  const bgFrame = (tone: string) =>
    `<rect x="13" y="13" width="334" height="404" rx="8" stroke="${tone}" stroke-opacity=".24" fill="none"/>
       <rect x="20" y="20" width="320" height="390" rx="5" stroke="${tone}" stroke-opacity=".14" fill="none"/>
       ${[[21,21,0],[339,21,90],[339,409,180],[21,409,270]].map(([x,y,a]) =>
         `<path d="M1 29V1H29M6 19V6h13M2 2l17 17" fill="none" stroke="${tone}" opacity=".58" transform="translate(${x} ${y}) rotate(${a})"/>`).join('')}`;
  const rings = (cx: number, cy: number, radii: number[], ink: string) => radii.map((r, i) =>
    `<circle cx="${cx}" cy="${cy}" r="${r}" stroke="${ink}" opacity="${i % 2 ? .11 : .2}" fill="none" ${i % 2 ? 'stroke-dasharray="1 5"' : ''}/>`).join('');
  const common = `
    .stda-art {display:block;height:auto;width:100%;overflow:hidden}
    .stda-art .stda-rise {animation:stda-rise 3.1s ease-in-out calc(var(--i) * -.29s) infinite alternate;animation-play-state:paused}
    .revealed .stda-art .stda-rise {animation-play-state:running}
    @keyframes stda-rise {to {transform:translate(var(--drift),var(--dy));opacity:.13}}
    @media (prefers-reduced-motion:reduce) {
      .stda-art *, .revealed .stda-art * {animation:none !important;transition:none !important}
    }
  `;
  const wrap = (id: string, background: string, ink: string, body: string, styles = '') => `
    <svg class="stda-art stda-${id}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 430" width="360" height="430" aria-hidden="true" focusable="false" style="background:${background};color:${ink}">
      <style>${common}${styles}</style>
      ${bgFrame(ink)}
      ${body}
    </svg>`.trim();

  const brass = '#f5ba78';
  const lamp = (x: number, y: number, size: number, delay: number) =>
    `<g transform="translate(${x} ${y}) scale(${size})" style="--i:${delay}">
      <path d="M-16 0Q0 11 16 0H-16Z" fill="#a26a51"/>
      <path d="M-18-2h36M-8 7H8" stroke="#e6aa73" stroke-width="1.2" stroke-linecap="round"/>
      <g class="light-arch-flame" style="transform-origin:0 0">
        <path d="M0 0C-9-3-3-14 0-21 2-14 10-4 0 0Z" fill="#f18760"/>
        <path d="M0 0C-3-2-2-8 0-12 2-8 4-2 0 0Z" fill="#ffedb7"/>
      </g>
    </g>`;
  const diya = wrap('diya', 'radial-gradient(ellipse at 50% 54%,#61313b 0%,#2d1826 43%,#140e17 100%)', brass, `
    ${rings(180,216,[81,97,112,130],brass)}
    <g fill="none" stroke="#d19975">
      <path d="M51 321V216C51 140 105 82 180 60c75 22 129 80 129 156v105" opacity=".35"/>
      <path d="M58 319V217c0-71 50-126 122-147 72 21 122 76 122 147v102" opacity=".17"/>
      <path d="M40 332h280m-250 9h220m-169 8h118" opacity=".27"/>
    </g>
    ${repeat(11,i=>{const [x,y]=point(180,230,126,180+18*i);return lamp(x,y+18,.53+i%2*.1,Math.abs(5-i));})}
    ${dots(24,'#ffcb91')}
    <circle cx="180" cy="201" r="56" fill="#ffbf77" opacity=".12" class="light-aura"/>
    <g class="light-flame">
      <path d="M180 249c-31-12-35-37-16-60 10-13 15-30 18-44 3 21 13 34 25 46 17 20 10 47-27 58Z" fill="#f79261"/>
      <path d="M179 247c-18-12-20-28-9-44 4-6 9-17 12-28 3 14 9 21 15 31 10 17 4 34-18 41Z" fill="#ffc979"/>
      <path d="M180 245c-10-8-11-19 2-37 14 17 14 31-2 37Z" fill="#fff0c2"/>
    </g>
    <path d="M105 251q75-26 150 0l-11 15q-25 38-64 40-38-2-63-40Z" fill="#9e6652" stroke="#f5ba78" stroke-width="1.5"/>
    <path d="M106 252q74 21 148 0M118 268q61 21 124 0M143 306h74l-8 8h-58Z" fill="#4a2531" stroke="#e6a774" stroke-width="1.5"/>
    <path d="M131 281q17 13 34 7 15 15 30 0 17 6 34-7" fill="none" stroke="#ebb582" opacity=".72"/>
    ${star(180,365,7,'#f5bd88')}`,
    `.stda-diya .light-flame{opacity:.2;transform:scale(.48);transform-origin:180px 248px;transition:transform .85s cubic-bezier(.2,.73,.24,1.15),opacity .7s}
    .stda-diya .light-arch-flame{opacity:.19;transform:scale(.44);transition:opacity .5s,transform .6s;transition-delay:calc(var(--i)*.105s)}
    .stda-diya .light-aura{transform-origin:180px 201px;transform:scale(.45);opacity:0;transition:all 1.2s ease}
    .revealed .stda-diya :is(.light-flame,.light-arch-flame){opacity:1;transform:scale(1)}
    .revealed .stda-diya .light-aura{opacity:.24;transform:scale(1.46)}`);

  const jade = '#89bba3';
  const peacock = wrap('peacock', 'radial-gradient(ellipse at 50% 49%,#204f50 0%,#132d35 53%,#0c171e 100%)', jade, `
    ${rings(180,218,[77,103,122,141],jade)}
    <path d="M65 297V227c0-66 47-121 115-146 67 25 115 80 115 146v70M52 305H308m-211 14h166" fill="none" stroke="#c2a873" opacity=".52"/>
    ${repeat(11,i=>{
      const rotate = (i-5)*15;
      return `<g transform="translate(180 266)" style="--turn:${rotate}deg;--rest:${(i-5)*4.1}deg;--i:${Math.abs(i-5)}">
        <g class="fan-feather">
          <path d="M0 16C-11-2-15-58-18-89c-5-28 3-47 18-57 15 10 23 29 18 57C15-58 11-2 0 16Z" fill="${i%2 ? '#406f67' : '#548673'}" stroke="#a9a779" stroke-width="1"/>
          <path d="M0 14v-105m0 26-11-20m11 33 12-23m-12 32-10-17m10-10 10-20" fill="none" stroke="#b5ad78" opacity=".74"/>
          <ellipse cy="-110" rx="13" ry="20" fill="#ba9d68"/><ellipse cy="-110" rx="10" ry="15" fill="#33736d"/>
          <ellipse cy="-110" rx="7" ry="11" fill="#161e33"/><ellipse cy="-115" rx="3" ry="5" fill="#cfbcb6"/>
        </g></g>`;})}
    <path d="M198 280c-13 12-21 17-39 12-16-5-20-24-7-36 11-10 30-8 39-18 9-10 6-29 10-39 4-12 15-20 25-16 9 3 12 13 8 21-5 8-15 6-16 21-1 21-5 42-20 55Z" fill="#173b4d" stroke="#c6ad7c" stroke-width="1.5"/>
    <path d="M151 274c22-4 31-13 40-24m26-55 12-3m4 9 14 3-13 5m-16-26-3-14m9 15 4-14m1 15 10-9m-75 115-4 14m20-13 4 13m-29 0h11m13 0h11" fill="none" stroke="#d9b883" stroke-width="2" stroke-linecap="round"/>
    <circle cx="228" cy="197" r="2" fill="#fff2b7"/>
    ${[[-1,1],[1,1]].map(([s])=>star(180+s*70,346,5,'#d9b883')).join('')}
    ${star(180,346,7,'#d9b883')}`,
    `.stda-peacock .fan-feather {transform:rotate(var(--rest)) scale(.84,.76);transform-origin:0 0;transition:transform 1.12s cubic-bezier(.16,.76,.23,1.12);transition-delay:calc(var(--i)*.04s)}
    .revealed .stda-peacock .fan-feather{transform:rotate(var(--turn)) scale(1)}`);

  const petal = (a: number, outer: string, inner: string, i: number) =>
    `<g transform="translate(180 193) rotate(${a})" style="--i:${i}">
      <path class="rose-petal" d="M0 3c-21-13-34-38-27-55 6-17 20-16 27-7 7-9 21-10 27 7C34-35 21-10 0 3Z" stroke="${inner}" fill="${outer}" stroke-width=".9"/>
      </g>`;
  const bloom = wrap('bloom', 'radial-gradient(ellipse at 50% 47%,#603441 0%,#3a2333 47%,#211925 100%)', '#f0bfad', `
    ${rings(180,213,[71,101,124],'#eab9a6')}
    ${dots(18,'#ffd3ce',12)}
    <g fill="none" stroke="#d7ac98" opacity=".61">
      <path d="M56 344q21-92 68-155M304 344q-21-92-68-155M61 341q7-59 42-98m196 98q-7-59-42-98"/>
      ${repeat(6,i=>`<path d="M${67+9*i} ${302-20*i}q-17-12-15-22 13 6 17 14m${6+3*i} -5q1-18 16-24-1 12-12 23" />`)}
      ${repeat(6,i=>`<path d="M${67+9*i} ${302-20*i}q-17-12-15-22 13 6 17 14m${6+3*i} -5q1-18 16-24-1 12-12 23" transform="translate(360 0) scale(-1 1)"/>`)}
    </g>
    <path d="M180 193v81m0-28q-34-3-44-31 33 2 44 27m0 13q31-4 44-28-33 2-44 24" fill="none" stroke="#bdaf8b" stroke-width="2.2"/>
    ${repeat(8,i=>petal(i*45, i%2?'#ae6578':'#9c5068','#e2a0aa',i))}
    ${repeat(5,i=>petal(i*72+20,'#c97d8e','#efbac1',i+1).replace('-27-55','-27-35').replace('-16 20','-11 20'))}
    <circle cx="180" cy="193" r="10" fill="#d6a08d"/><circle cx="180" cy="193" r="4" fill="#f2c6a3"/>
    <g class="rose-envelope">
      <path d="M110 267l70-55 70 55v67H110Z" fill="#a67676" stroke="#f3ccaa"/>
      <rect class="rose-paper" x="128" y="236" rx="4" width="104" height="67" fill="#f1d1b5" stroke="#633d4e"/>
      <path d="M110 267l70 43 70-43v67H110Z" fill="#d9a495" stroke="#f0c4a3"/>
      <path d="M110 334l70-42 70 42m-140-67 54 33m86-33-54 33" fill="none" stroke="#8d5b69"/>
      <circle cx="180" cy="306" r="11" fill="#894c60" stroke="#f1c4a5"/>
      <path d="M176 306q4-12 8 0-4 7-8 0Z" fill="none" stroke="#f2c7a7"/>
    </g>`,
    `.stda-bloom .rose-petal{transform:scale(.39,.63);transform-origin:0 0;transition:transform .85s cubic-bezier(.19,.75,.26,1.17);transition-delay:calc(var(--i)*.035s)}
    .revealed .stda-bloom .rose-petal{transform:scale(1)}
    .stda-bloom .rose-envelope{transform:translateY(12px) scale(.78);transform-origin:180px 310px;transition:transform .8s .35s cubic-bezier(.22,.62,.2,1)}
    .stda-bloom .rose-paper{transform:translateY(28px);transition:transform .78s .62s cubic-bezier(.23,.7,.26,1)}
    .revealed .stda-bloom .rose-envelope,.revealed .stda-bloom .rose-paper{transform:none}`);

  const sakura = wrap('sakura', 'linear-gradient(#211d34 10%,#694256 52%,#241f37 86%)', '#f4bead', `
    <circle cx="181" cy="112" r="64" fill="#df977e" opacity=".49"/>
    <circle cx="181" cy="112" r="73" fill="none" stroke="#ffc3a6" opacity=".32"/>
    <path d="M20 255 84 195l34 30 52-47 41 34 23-18 49 31 57-54v161H20Z" fill="#3f3048"/>
    <path d="M20 287l70-41 41 20 53-61 31 30 36 27 42-19 47 33v61H20Z" fill="#342941"/>
    <path d="M20 323q78-47 157-35 84-16 163 32v88H20Z" fill="#29233a"/>
    <path d="M139 399q-11-31 30-66l11-23 7 23q39 32 49 66Z" fill="#ad6b6b" opacity=".35"/>
    <g class="sakura-gate" fill="#6e4148" stroke="#e6b1a0">
      <path d="M111 310h17l-3-124h-11Zm121 0h17l-3-124h-11Z" stroke-width="1.3"/>
      <path d="M95 209h171v10H95Z" stroke-width="1.2"/>
      <path d="M84 173q96 13 192 0l-3 12q-93 12-185 0Z" fill="#98595e" stroke-width="1.4"/>
      <path d="M78 163q103 14 204 0l-4 9q-99 16-196 0Z" fill="#b07170" stroke-width="1.4"/>
      <path d="M171 187h18v22h-18Z" fill="#d5a091"/>
    </g>
    <g fill="none" stroke="#321e31" stroke-linecap="round">
      <path d="M20 149c34-20 67-55 112-64 19-5 48-4 59-14M65 115l7-37m30 15 28-40m-10 37 32 5m188 52c-41-17-52-37-95-52-18-6-30-7-55-5m88 22 19-34m-44 23-15-36" stroke-width="5"/>
      <path d="m20 157 60-22m260 21-59-20" stroke-width="2"/>
    </g>
    ${repeat(21,i=>{
      const x=i<11?26+i*13:334-(i-11)*12, y=55+(i*23)%80;
      return `<g transform="translate(${x} ${y}) rotate(${i*18})" fill="${['#e7a0a5','#b3758f','#f0bcb5'][i%3]}" opacity=".83">
        ${repeat(5,j=>`<ellipse cx="0" cy="-5" rx="4.4" ry="6" transform="rotate(${j*72})"/>`)}<circle r="2" fill="#772e54"/>
      </g>`;})}
    ${dots(27,'#f4b8bc',63)}`,
    `.stda-sakura .sakura-gate{transform-origin:180px 218px;transition:transform 1.6s cubic-bezier(.15,.58,.3,1),opacity 1.6s}
    .revealed .stda-sakura .sakura-gate{transform:scale(1.34);opacity:.58}`);

  const drawButterfly = (x: number,y: number,rotate: number,scale: number,idx: number,main='#9cc4bd',dark='#5d8892') =>
    `<g transform="translate(${x} ${y}) rotate(${rotate}) scale(${scale})" style="--i:${idx}">
     <g class="butter-fly">
      <path class="butter-wing left" d="M0 4C-18-14-29-17-37-13-42-7-37 4-21 10-29 13-29 23-24 28c8 8 19-7 24-19Z" fill="${main}" stroke="#d1d4ae" stroke-width=".8"/>
      <path class="butter-wing right" d="M0 4C18-14 29-17 37-13 42-7 37 4 21 10 29 13 29 23 24 28 16 36 5 21 0 9Z" fill="${main}" stroke="#d1d4ae" stroke-width=".8"/>
      <path d="M-1 4c-12-8-24-12-33-14m33 17c-9 4-18 11-22 18M1 4c12-8 24-12 33-14M1 7c9 4 18 11 22 18" fill="none" stroke="${dark}" opacity=".8"/>
      <path d="M0 2v15m0-15-4-9m4 9 4-9" stroke="#f0dc9b" stroke-width="1.7" stroke-linecap="round"/>
     </g></g>`;
  const butterfly = wrap('butterfly', 'radial-gradient(ellipse at 50% 48%,#3c4d57,#252b42 53%,#161929 95%)', '#bdc5a2', `
    ${rings(180,229,[65,91,119,140],'#bac8aa')}
    ${dots(23,'#d5d5af')}
    <g stroke="#9fac9d" fill="none" opacity=".68">
      <path d="M27 355c62-21 80-31 136-23m170 23c-62-21-80-31-136-23M63 371c44-11 66-10 104-7m130 7c-44-11-66-10-104-7"/>
      <path d="M28 126q40-34 70-30 45 4 78 56m-66-46q-14-38-44-47 17 31 44 47Zm18 14q29-27 57-15-22 21-57 15Z" fill="#465c61"/>
      <path d="M180 148v44" stroke-width="1.5"/>
    </g>
    <g class="butter-pod" stroke="#bec3a0" stroke-width="1.4">
      <path class="butter-hull a" d="M180 182c-41 17-53 48-38 84 8 21 23 30 38 36l4-23-5-19 4-17-5-24 6-20Z" fill="#607a72"/>
      <path class="butter-hull b" d="M180 182c41 14 55 47 40 82-8 21-23 31-40 38l4-23-5-19 4-17-5-24 6-20Z" fill="#799389"/>
    </g>
    ${drawButterfly(180,195,0,1.15,0,'#d9bd9d','#7c5d76')}
    ${drawButterfly(105,249,-24,.68,1,'#98bac3','#466476')}
    ${drawButterfly(248,245,25,.82,2,'#c4caa3','#597d85')}
    ${drawButterfly(91,292,-39,.49,3,'#e4ae9b','#784d69')}
    ${drawButterfly(272,307,42,.48,4,'#adc2b5','#547383')}`,
    `.stda-butterfly .butter-fly{opacity:.05;transform:translateY(56px) scale(.2);transition:transform 1.12s,opacity .8s;transition-delay:calc(var(--i)*.1s)}
    .stda-butterfly .butter-hull{transition:transform .85s,opacity .85s;transform-origin:180px 238px}
    .revealed .stda-butterfly .butter-hull.a{transform:translate(-20px,17px) rotate(-14deg);opacity:.32}
    .revealed .stda-butterfly .butter-hull.b{transform:translate(20px,17px) rotate(14deg);opacity:.32}
    .revealed .stda-butterfly .butter-fly{opacity:1;transform:none}
    .revealed .stda-butterfly .butter-wing{animation:stda-wing 1.5s calc(var(--i)*-.24s) ease-in-out infinite alternate;transform-origin:0 7px}
    @keyframes stda-wing{to{transform:scaleX(.62) rotate(-5deg)}}`);

  const moon = wrap('moon', 'linear-gradient(#162037,#26354d 40%,#465669 70%,#25354b)', '#c4c3ba', `
    ${repeat(26,i=>star(29+(i*131)%298,40+(i*43)%166, i%5===0?4.8:2.05,'#efddbf'))}
    ${rings(180,166,[66,85,110],'#e0d7c1')}
    <g class="moon-orb">
      <circle cx="180" cy="166" r="54" fill="#bbc4d0" opacity=".28"/>
      <circle cx="180" cy="166" r="46" fill="#e7d8bc"/>
      <circle cx="166" cy="159" r="10" fill="#b5aeb0" opacity=".23"/>
      <circle cx="196" cy="183" r="15" fill="#a9a7a9" opacity=".19"/>
      <circle cx="169" cy="185" r="5" fill="#a9a7a9" opacity=".18"/>
      <path d="M155 137q27-20 53 5m7 31q-7 28-35 33" fill="none" stroke="#ffe8c2" opacity=".65"/>
    </g>
    <path d="M21 253 63 204l47 33 31-9 41 25 40-18 24 5 49-42 44 43v56H21Z" fill="#28374c"/>
    <path d="M21 284v-27q34 14 58 7 49-15 88 0 49 14 91-1 30-9 81 1v144H21Z" fill="#25374e"/>
    <g class="moon-shine" stroke="#d4c5ac" stroke-linecap="round">
      ${repeat(11,i=>`<path d="M${165-i*4.2} ${275+i*8}h${30+i*8.4}" opacity="${n(.7-i*.05)}" stroke-width="${i%3===0?1.9:1}"/>`)}
    </g>
    <g fill="#c1c1bb" stroke="#dcd3bc" stroke-width=".7">
      <path d="M87 305c8 5 33-3 43-1 18 3 24 10 14 16-11 8-37 1-45-3l-19-1 11-4c-10-10-9-18-2-24 3-3 10-3 12 1 3 7-7 7-9 6-3 1-2 5 1 9Z"/>
      <path d="M273 318c-8 5-33-3-43-1-18 3-24 10-14 16 11 8 37 1 45-3l19-1-11-4c10-10 9-18 2-24-3-3-10-3-12 1-3 7 7 7 9 6 3 1 2 5-1 9Z"/>
    </g>`,
    `.stda-moon .moon-orb{transform:translateY(90px) scale(.67);transform-origin:180px 166px;opacity:.72;transition:transform 1.4s cubic-bezier(.17,.64,.28,1),opacity 1s}
    .stda-moon .moon-shine{opacity:.24;transition:opacity .85s .5s}
    .revealed .stda-moon .moon-orb{transform:none;opacity:1}
    .revealed .stda-moon .moon-shine{opacity:.82}`);

  const treasure = wrap('treasure', 'radial-gradient(ellipse at 50% 46%,#4f4543,#312f36 67%,#23242d)', '#deba7c', `
    <path d="M47 97 90 81l93 10 73-12 56 14-8 207-44 14-67-9-72 12-74-16Z" fill="#bc9868" stroke="#ddb67e" stroke-width="1.5"/>
    <path d="m51 98 69 10 62-14 76 8 50-8m-186 16-1 207m65-223 6 211m67-202 1 211" fill="none" stroke="#8e7154" opacity=".6"/>
    <path d="M71 147q23-5 37 9l19 32-39 13-19-20Zm120-29 46 7 28 27 24 15-24 19-18-7-27 14-23-17-31-4-7-28Zm10 108 29-20 31-7 22 20-23 26-34-3-17 9Z" fill="#777462" opacity=".82" stroke="#695741"/>
    <path d="M78 250c14-16 39-18 54-16 22 3 37-6 38-22 3-25-35-27-31-53 3-16 27-24 42-21 14 3 17 20 16 41 0 28 17 37 40 30 9-3 14-9 22-15" fill="none" stroke="#8a4d43" stroke-width="2" stroke-dasharray="3 5"/>
    <path class="voyage-route" d="M78 250c14-16 39-18 54-16 22 3 37-6 38-22 3-25-35-27-31-53 3-16 27-24 42-21 14 3 17 20 16 41 0 28 17 37 40 30 9-3 14-9 22-15" pathLength="1" fill="none" stroke="#72504a" stroke-width="3"/>
    <circle cx="81" cy="246" r="17" fill="none" stroke="#765346"/>
    <path d="M81 228v36m-18-18h36m-18-14-5 14 5 14 5-14Z" fill="#9d644a" stroke="#765346"/>
    <path d="m247 184 18 18m-18 0 18-18" stroke="#8b443f" stroke-width="3.4" stroke-linecap="round"/>
    <g class="voyage-chest">
      <ellipse cx="180" cy="340" rx="93" ry="14" fill="#241e29" opacity=".56"/>
      <path d="M115 292h130v46H115Z" fill="#875945" stroke="#e1b780" stroke-width="2"/>
      <path d="M119 305h122m-120 13h118m-103-24v44m87-44v44" fill="none" stroke="#ddaa70" opacity=".71"/>
      <g class="voyage-gold">
        <ellipse cx="180" cy="291" rx="50" ry="11" fill="#f1c87c" opacity=".45"/>
        ${repeat(9,i=>star(126+(i*51)%105,249+(i*13)%33,i%3 ? 4.3 : 7,'#ffdfa0'))}
      </g>
      <g class="voyage-lid"><path d="M115 292q0-33 22-36h86q22 3 22 36Z" fill="#ac7457" stroke="#e2b982" stroke-width="2"/>
      <path d="M137 257q-9 16-11 35m96-35q9 16 11 35m-112-12h118" fill="none" stroke="#e6b982" opacity=".74"/></g>
      <path d="M170 285h20v20h-20Z" fill="#d1a566" stroke="#f3ce8c"/>
      <circle cx="180" cy="295" r="2.4" fill="#644b43"/>
    </g>`,
    `.stda-treasure .voyage-route{stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset .86s}
    .stda-treasure .voyage-gold{opacity:0;transform:translateY(17px);transition:opacity .58s .8s,transform .75s .8s}
    .stda-treasure .voyage-lid{transform-origin:117px 291px;transition:transform .76s .48s cubic-bezier(.13,.66,.24,1)}
    .revealed .stda-treasure .voyage-route{stroke-dashoffset:0}
    .revealed .stda-treasure .voyage-lid{transform:translateY(-6px) rotate(-12deg)}
    .revealed .stda-treasure .voyage-gold{opacity:1;transform:none}`);

  return { diya, peacock, bloom, sakura, butterfly, moon, treasure } as const;
})();
