import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLASSIC_IVORY_STYLE_CONTRACT,DEFAULT_CLASSIC_IVORY_STYLE,
  normalizeClassicIvoryStyle,resetClassicIvoryStyle,resolveClassicIvoryStyle,
} from '../workers/shared/classic-ivory-style-contract.mjs';

// sRGB relative luminance and contrast ratio, WCAG 2.2.
function luminance(hex){
  assert.match(hex,/^#[0-9a-f]{6}$/);
  const c=[1,3,5].map(i=>Number.parseInt(hex.slice(i,i+2),16)/255)
    .map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];
}
function contrast(a,b){
  const x=luminance(a),y=luminance(b);
  return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
}
const defaults={contract:'classic-ivory-style-contract/v1',palette:'classic',heading:'classic-serif'};
const altered={contract:CLASSIC_IVORY_STYLE_CONTRACT,palette:'shubhavele-warm',heading:'existing-system-sans'};
const body='system-ui,"Noto Sans Kannada",sans-serif';

test('default/reset is exact Classic Ivory theme and existing guest font roles, independent of earlier choices',()=>{
  assert.deepEqual(DEFAULT_CLASSIC_IVORY_STYLE,defaults);
  assert.deepEqual(resolveClassicIvoryStyle(defaults),{
    ground:'#f2ebdd',paper:'#faf6ee',ink:'#1c1714',trim:'#8b261d',
    headingFont:'Georgia,"Noto Sans Kannada","Times New Roman",serif',bodyFont:body,
  });
  const first=normalizeClassicIvoryStyle(altered),second=resetClassicIvoryStyle();
  assert.deepEqual(second,defaults);assert.deepEqual(first,altered);
  assert.notEqual(first,second);assert.ok(Object.isFrozen(first)&&Object.isFrozen(second));
  assert.throws(()=>{second.palette='shubhavele-warm';},TypeError);
});

test('all four discrete role selections resolve constant coordinated colors and exact existing stacks',()=>{
  for(const palette of ['classic','shubhavele-warm'])for(const heading of ['classic-serif','existing-system-sans']){
    const style=normalizeClassicIvoryStyle({contract:CLASSIC_IVORY_STYLE_CONTRACT,palette,heading});
    assert.deepEqual(style,JSON.parse(JSON.stringify(style)));
    const roles=resolveClassicIvoryStyle(style);
    assert.deepEqual(Object.keys(roles),['ground','paper','ink','trim','headingFont','bodyFont']);
    assert.equal(roles.bodyFont,body);
    assert.equal(roles.headingFont,heading==='classic-serif'?'Georgia,"Noto Sans Kannada","Times New Roman",serif':body);
    if(palette==='shubhavele-warm')assert.deepEqual([roles.ground,roles.paper,roles.ink,roles.trim],
      ['#f4e7d7','#fcf6ec','#4c1f2e','#9c542a']);
    assert.ok(Object.isFrozen(roles));
    // Each combination is scoped and independent; normalization copies input.
    const copy={...style};const saved=normalizeClassicIvoryStyle(copy);copy.palette='not-a-token';
    assert.equal(saved.palette,palette);
  }
});

test('both approved-for-technical-sample coordinated palettes meet 4.5 normal text contrast on declared surfaces',()=>{
  for(const palette of ['classic','shubhavele-warm']){
    const r=resolveClassicIvoryStyle({...defaults,palette});
    for(const foreground of ['ink','trim'])for(const surface of ['ground','paper']){
      const n=contrast(r[foreground],r[surface]);
      assert.ok(n>=4.5,palette+' '+foreground+' on '+surface+' contrast '+n.toFixed(4));
    }
  }
  // Contrast arithmetic anchored to black/white and same-color cases.
  assert.equal(contrast('#000000','#ffffff'),21);
  assert.equal(contrast('#000000','#000000'),1);
});

test('reject malformed/missing/unknown choices and arbitrary colors, CSS, font URLs, or product pins without reset',()=>{
  const getter={...defaults};Object.defineProperty(getter,'heading',{get(){assert.fail('getter executed');}});
  const inherited=Object.create(defaults);const extraSymbol={...defaults,[Symbol('extra')]:true};
  const bad=[null,undefined,[],{},'classic',new Date(0),inherited,extraSymbol,getter,
    {...defaults,contract:'classic-ivory-style-contract/v2'},
    {...defaults,contract:{schema:3,template:9,renderer:9}},
    {palette:'classic',heading:'classic-serif'},
    {...defaults,palette:'#000000'}, {...defaults,palette:'__proto__'},
    {...defaults,heading:'constructor'}, {...defaults,heading:'url(https://fixture.invalid/font)'},
    {...defaults,heading:['classic-serif']}, {...defaults,palette:1},
    {...defaults,css:'color:red'}, {...defaults,ink:'#000000'},
    {...defaults,_versions:{schema:3,template:9,renderer:9}},
  ];
  for(const input of bad){
    assert.throws(()=>normalizeClassicIvoryStyle(input),TypeError);
    assert.throws(()=>resolveClassicIvoryStyle(input),TypeError);
  }
  assert.deepEqual(resetClassicIvoryStyle(),defaults);
});
