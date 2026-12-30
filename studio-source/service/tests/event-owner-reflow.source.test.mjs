import test from 'node:test';
import assert from 'node:assert/strict';
import { eventOwnerPage } from '../event-owner-page.mjs';
import { deskPage } from '../desk.mjs';

// Source-only checks for the actual serialized route. These do not substitute
// for a browser rendering, zoom, keyboard, assistive technology or device test.
const eventCSS=await eventOwnerPage('/desk/events/style.css').text();
const commonCSS=await deskPage(new Request('http://fixture.invalid/desk/style.css'),'/desk/style.css',true).text();
function declaration(css,selector,property){
  const rule=css.replace(/\/\*[\s\S]*?\*\//g,'').split('}').map(x=>x.split('{')).find(x=>x.length===2&&x[0].trim()===selector);
  assert.ok(rule,selector+' must exist');
  const field=rule[1].split(';').map(x=>x.trim()).find(x=>x.startsWith(property+':'));
  assert.ok(field,selector+' '+property);
  return field.slice(property.length+1).replace(/!important$/,'').trim();
}
function color(value){
  const token=value.match(/^var\((--[\w-]+)\)$/);
  return token?declaration(commonCSS,':root',token[1]):value;
}
function luminance(value){
  let hex=color(value).slice(1);
  if(hex.length===3)hex=[...hex].map(x=>x+x).join('');
  assert.match(hex,/^[0-9a-f]{6}$/i);
  const [r,g,b]=hex.match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
  return 0.2126*r+0.7152*g+0.0722*b;
}
function contrast(a,b,min){
  const l=[luminance(a),luminance(b)].sort((a,b)=>b-a);
  const ratio=(l[0]+0.05)/(l[1]+0.05);
  assert.ok(ratio>=min,`${a} / ${b}: ${ratio.toFixed(2)} < ${min}`);
}
const prop=(selector,property)=>declaration(eventCSS,selector,property);
test('event page normal and evaluation form labels, error associations and landmark source',async()=>{
  for(const internal of [false,true]){
    const html=await eventOwnerPage('/desk/events/',internal).text();
    assert.match(html,/<main[^>]*id="studio-main"[^>]*tabindex="-1"/);
    assert.match(html,/href="#studio-main">Skip to event workspace/);
    assert.match(html,/id="event-status"[^>]*role="status"[^>]*aria-live="polite"/);
    for(const [id,error] of [['event-gallery','event-gallery-error'],['event-minutes','event-minutes-error']]){
      assert.ok(html.includes('for="'+id+'"'));
      const element=html.match(new RegExp('<(?:input|select) id="'+id+'"[^>]*>'))?.[0];
      assert.ok(element, id);
      assert.ok(element.match(/aria-describedby="([^"]+)"/)?.[1].split(' ').includes(error));
      assert.match(html,new RegExp('id="'+error+'"[^>]*role="alert"[^>]*hidden'));
    }
    assert.match(html,/id="event-draft-state"[^>]*role="status"/);
  }
});
test('event status and field text declared source contrast meets 4.5:1',()=>{
  const badge='.studio-events .event-state';
  for(const selector of [badge,badge+'[data-state=expired]',badge+'[data-state=closed],.studio-events .event-state[data-state=pending]','.studio-events .event-warning','.studio-events .event-status[data-tone=error]']){
    contrast(prop(selector,'color'),prop(selector,'background'),4.5);
  }
  contrast(prop('.studio-events .event-metrics dt','color'),prop('.studio-events .event-metrics>div','background'),4.5);
  contrast(prop('.studio-events .event-text','color'),'var(--sp-surface)',4.5);
});
test('meaningful event control boundaries and inherited focus token source contrast',()=>{
  const controls='.studio-events .event-panel input,.studio-events .event-panel select';
  contrast(prop(controls,'border-color'),'var(--sp-surface)',3);
  contrast(prop('.studio-events .event-close','border-color'),'var(--sp-surface)',3);
  const focus=declaration(commonCSS,'.studio-product :focus-visible','outline').split(' ').at(-1);
  assert.equal(focus,'var(--sp-focus)');
  contrast(focus,'var(--sp-surface)',3);
  contrast(focus,'var(--sp-base)',3);
});
test('event route source retains narrow layout, reduced motion and minimum action targets',()=>{
  assert.equal(prop('.studio-events .event-panel button,.studio-events .event-panel .studio-primary','min-height'),'44px');
  assert.equal(prop('.studio-events .event-panel button,.studio-events .event-panel .studio-primary','white-space'),'normal');
  assert.match(eventCSS,/@media\(max-width:800px\)\{\.studio-events \.event-layout,\.studio-events \.event-manage-head\{grid-template-columns:1fr\}/);
  assert.match(eventCSS,/@media\(prefers-reduced-motion:reduce\)\{\.studio-events \*\{scroll-behavior:auto!important;animation:none!important;transition:none!important\}/);
});