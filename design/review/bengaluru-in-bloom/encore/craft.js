// Negative space between the uprights lets the light from the greenhouse through.
const range = (n, draw) => Array.from({length:n}, (_,i)=>draw(i)).join('');
const gate = (side) => {
  const id = 'leaf-' + side;
  return `<svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 510 330" preserveAspectRatio="none" fill="none" stroke-linecap="round">
  <defs>
    <linearGradient id="${id}-brass" x2="1" y2=".17">
      <stop stop-color="#764017"/><stop stop-color="#fddb9b" offset=".19"/><stop stop-color="#936224" offset=".42"/><stop stop-color="#ffd887" offset=".64"/><stop stop-color="#a16926" offset=".81"/><stop stop-color="#ffe9ab" offset=".97"/>
    </linearGradient>
    <linearGradient id="${id}-night" x2="0" y2="1">
      <stop stop-color="#021d1e" stop-opacity=".48"/><stop stop-color="#001c20" offset="1"/>
    </linearGradient>
    <g id="${id}-bud" fill="url(#${id}-brass)" stroke="#522608" stroke-width=".7">
      <path d="M0 0Q-19 -19 0 -43Q19 -19 0 0M0 0Q-16 1 -20 -23Q-7 -20 0 0M0 0Q16 1 20 -23Q7 -20 0 0"/>
      <path d="M0 -4V-31M-14 -16L-3 -4M14 -16L3 -4"/>
    </g>
    <g id="${id}-swirl" stroke="url(#${id}-brass)" stroke-width="3">
      <path d="M0 177V74Q0 40 23 37C64 33 59 95 28 83C11 76 23 52 34 65C39 70 30 76 29 69M0 142Q0 118 24 109Q44 99 50 72M0 112Q1 98 19 96"/>
      <path d="M9 120Q57 111 34 152C16 175 -3 139 22 138" stroke-width="2.5"/>
      <use href="#${id}-bud" transform="translate(0 56) scale(.75)"/>
    </g>
    <g id="${id}-bays">
      ${range(5,i=>`<g transform="translate(${i*100} ${[17,40,76,104,109][i]})">
        <path d="M0 42v320M50 63v320" stroke="#001514" stroke-width="12"/>
        <path d="M0 42v320M50 63v320" stroke="#574023" stroke-width="4"/>
        <path d="M1 42v320M51 63v320" stroke="#ecc37e" stroke-width="1.3"/>
        <use href="#${id}-swirl"/><use href="#${id}-swirl" transform="translate(100 0) scale(-1 1)"/>
        <path d="M50 145 Q-17 188 50 245 Q117 188 50 145ZM50 158 Q8 190 50 221 Q92 190 50 158Z" stroke="url(#${id}-brass)" stroke-width="2"/>
        <use href="#${id}-bud" transform="translate(50 208) scale(.68)"/>
      </g>`)}
    </g>
  </defs>
  <path d="M0 41C175 44 231 170 510 124V335H0Z" fill="url(#${id}-night)"/>
  <use href="#${id}-bays"/>
  <path d="M0 41C175 44 231 170 510 124M0 53C175 56 231 182 510 136M0 313H510" stroke="#061715" stroke-width="13"/>
  <path d="M0 41C175 44 231 170 510 124M0 53C175 56 231 182 510 136M0 313H510" stroke="url(#${id}-brass)" stroke-width="5"/>
  <path d="M0 39C175 42 231 168 510 122M0 311H510" stroke="#ffedbd" stroke-width="1.5"/>
  <g transform="translate(493 119)">
    <path d="M-11 0H11V220H-11Z" fill="#002426" stroke="url(#${id}-brass)" stroke-width="4"/>
    <path d="M0 0V210" stroke="#deb46d" stroke-width="2"/>
    <use href="#${id}-bud"/>
    <path d="M-14 1H14M-12 9H12" stroke="url(#${id}-brass)" stroke-width="6"/>
  </g></svg>`
}
const seal = (initials) => `<span class="medal"><svg aria-hidden="true" viewBox="-60 -60 120 120" fill="none" stroke="currentColor">
  ${range(24,i=>`<path transform="rotate(${i*15})" d="M0-41Q-14-50 0-58Q14-50 0-41" stroke-width="1.5"/>`)}
  <circle r="41"/><circle r="38" stroke-dasharray="1 3" stroke-width="2"/><circle r="34" stroke-width=".6"/></svg><span>${initials}</span></span>`
const sprig = `<svg aria-hidden="true" class="sprig" viewBox="-92 -22 184 42" fill="none" stroke="currentColor" stroke-width="1.2">${[-1,1].map(s=>`<g transform="scale(${s} 1)"><path d="M0 14Q31 14 47 -4T86 -11 M32 6Q43 2 52 4T73 -4M19 11Q17 1 32 -7"/>${[[22,2,4],[34,5,55],[47,-5,20],[56,4,99],[72,-9,66]].map(([x,y,a])=>`<path transform="translate(${x} ${y}) rotate(${a})" d="M0 0Q-7-4 0-13Q6-4 0 0" fill="currentColor"/>`).join('')}</g>`).join('')}<path d="M0 8Q-18-5 0-20Q18-5 0 8M0 8Q-13 8-16-8Q-5-6 0 8M0 8Q13 8 16-8Q5-6 0 8" stroke-width="1.6"/></svg>`;
