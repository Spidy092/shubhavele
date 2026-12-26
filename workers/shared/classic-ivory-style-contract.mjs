// Technical role-token contract for one local Classic Ivory sample.
// It is not an invitation schema/template/renderer pin, release, or capability.
export const CLASSIC_IVORY_STYLE_CONTRACT='classic-ivory-style-contract/v1';

const PALETTES=Object.freeze({
  // Exact existing workers/shared/invitation-themes.mjs Classic Ivory values.
  classic:Object.freeze({ground:'#f2ebdd',paper:'#faf6ee',ink:'#1c1714',trim:'#8b261d'}),
  // Coordinated existing src/styles/base.css ground/paper/ink/accent.
  // Not an approved Classic Ivory visual direction.
  'shubhavele-warm':Object.freeze({ground:'#f4e7d7',paper:'#fcf6ec',ink:'#4c1f2e',trim:'#9c542a'}),
});
const BODY_FONT='system-ui,"Noto Sans Kannada",sans-serif';
const HEADINGS=Object.freeze({
  // The existing guest renderer's exact heading and body stacks.
  'classic-serif':'Georgia,"Noto Sans Kannada","Times New Roman",serif',
  'existing-system-sans':BODY_FONT,
});

const keys=['contract','palette','heading'];
export const DEFAULT_CLASSIC_IVORY_STYLE=Object.freeze({
  contract:CLASSIC_IVORY_STYLE_CONTRACT,palette:'classic',heading:'classic-serif',
});

// Missing/unknown input is not an implicit reset. The caller must explicitly
// establish the exact scoped contract; no browser-supplied CSS or font URL.
export function normalizeClassicIvoryStyle(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||
     ![Object.prototype,null].includes(Object.getPrototypeOf(input))||
     Reflect.ownKeys(input).length!==keys.length||
     !keys.every(k=>Object.hasOwn(input,k)&&
       Object.hasOwn(Object.getOwnPropertyDescriptor(input,k),'value')))
    throw new TypeError('Invalid Classic Ivory style choice');
  const {contract,palette,heading}=input;
  if(contract!==CLASSIC_IVORY_STYLE_CONTRACT||
     typeof palette!=='string'||!Object.hasOwn(PALETTES,palette)||
     typeof heading!=='string'||!Object.hasOwn(HEADINGS,heading))
    throw new TypeError('Invalid Classic Ivory style choice');
  return Object.freeze({contract,palette,heading});
}

// Explicit reset; the caller's existing save/CAS and owner scope are separate.
export function resetClassicIvoryStyle(){
  return normalizeClassicIvoryStyle(DEFAULT_CLASSIC_IVORY_STYLE);
}

// Resolved constant semantic roles only. No HTML, CSS construction, media,
// font loading, database write, authority, or template version interpretation.
export function resolveClassicIvoryStyle(input){
  const {palette,heading}=normalizeClassicIvoryStyle(input);
  return Object.freeze({...PALETTES[palette],headingFont:HEADINGS[heading],bodyFont:BODY_FONT});
}
