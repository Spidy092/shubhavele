import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('./style.css', import.meta.url), 'utf8');
const album = '.al-host button,.al-host select,.al-host input:not([type=range]),.al-host textarea';
const albumEnabled = '.al-host button:where(:enabled),.al-host select:where(:enabled),.al-host input:not([type=range]):where(:enabled),.al-host textarea:where(:enabled)';
const lab = '.al-print-panel input:not([type=checkbox]),.al-print-panel select';
const labEnabled = '.al-print-panel input:not([type=checkbox]):where(:enabled),.al-print-panel select:where(:enabled)';

function rule(selector) {
  const start = css.indexOf(selector + '{');
  return start < 0 ? null : css.slice(start + selector.length + 1, css.indexOf('}', start));
}
function declaration(source, key) {
  return source?.split(';').find(part => part.trim().startsWith(key + ':'))?.split(':').slice(1).join(':').trim();
}
function resolve(value) {
  const match = /^var\((--[\w-]+)\)$/.exec(value);
  if (!match) return value;
  const token = css.match(new RegExp(match[1] + ':([^;}]+)'))?.[1].trim();
  assert.ok(token, 'defined design token ' + match[1]);
  return token;
}
function boundary(base, enabled) {
  const color = declaration(rule(enabled), 'border-color') ?? declaration(rule(base), 'border')?.split(' ').at(-1);
  assert.ok(color, 'enabled control boundary is declared in the real stylesheet');
  return resolve(color);
}
function rgb(color) {
  if (color.startsWith('#')) {
    const hex = color.slice(1);
    return hex.match(/../g).map(v => parseInt(v,16));
  }
  const components = color.match(/\d+/g);
  assert.equal(components?.length,3,'expected an opaque computed color: '+color);
  return components.map(Number);
}
function luminance(color) {
  const [r,g,b] = rgb(color).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  return 0.2126*r+0.7152*g+0.0722*b;
}
function contrast(a,b) {
  const x=luminance(a),y=luminance(b);
  return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
}
function passes(a,b,label) {
  const ratio = contrast(a,b);
  assert.ok(ratio>=3, label+' contrast must be at least 3:1; observed '+ratio.toFixed(2)+':1');
}

test('enabled album form and lab controls meet the project 3:1 boundary contrast requirement', () => {
  const albumBorder=boundary(album,albumEnabled),labBorder=boundary(lab,labEnabled);
  for(const background of ['#fffefa','#fcf9f4','#e9e8df','#eef0e8'])
    passes(albumBorder,background,'Album enabled control '+background);
  for(const background of ['#fffefa','#f6f5ed'])
    passes(labBorder,background,'Lab enabled control '+background);
  // Keep the established decorative token and enabled-only override separate.
  assert.equal(resolve('var(--a-rule)'),'#c9c9bc');
  assert.equal(declaration(rule(album),'border'),'1px solid var(--a-rule)');
  assert.equal(declaration(rule(lab),'border'),'1px solid #c7cabc');
  assert.equal(declaration(rule('.al-host .al-primary'),'border-color'),'var(--a-dark)');
  assert.equal(declaration(rule('.al-host .al-frame,.al-frame'),'border'),'0');
  assert.equal(declaration(rule('.al-swatch[aria-current=true]'),'border-color'),'#284c38');
  assert.equal(resolve('var(--a-copper)'),'#8e4e38','preserve established decorative copper');
});

test('existing album keyboard outline meets 3:1 against tray and paper without changing geometry',()=>{
  const focus=rule('.al-host button:focus-visible,.al-host input:focus-visible,.al-host select:focus-visible,.al-host textarea:focus-visible');
  const outline=declaration(focus,'outline');
  assert.ok(outline.startsWith('3px solid '));
  assert.equal(declaration(focus,'outline-offset'),'3px');
  const color=resolve(outline.split(' ').at(-1));
  for(const background of ['#e9e8df','#fcf9f4'])passes(color,background,'Album keyboard focus');
  passes('#b97c48','#f6f5ed','Existing lab keyboard focus');
});

const executable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
test('fictional static album controls: computed contrast, disabled styling, keyboard focus and five-width reflow',
  {skip:!executable?'Set PLAYWRIGHT_CHROMIUM_EXECUTABLE to run the static browser fixture':false}, async t=>{
  const {chromium}=await import('playwright');
  const browser=await chromium.launch({executablePath:executable,args:['--no-sandbox','--disable-dev-shm-usage']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:900},reducedMotion:'reduce'});
  await page.setContent(`<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{margin:16px;background:#fcf9f4} ${css}</style>
    <main class="al-entry">
      <div class="al-host">
        <h1>Fictional album control fixture</h1>
        <div class="al-work">
          <section class="al-table"><div class="al-stage"><div class="al-book" aria-label="Sample spread">
            <div class="al-page"><span class="al-frame"><span>Empty frame</span></span></div>
            <div class="al-page"><span class="al-frame"><span>Empty frame</span></span></div></div></div>
            <div class="al-pager">
              <button id="previous">Previous spread</button><button class="al-primary" id="save">Save sample layout</button>
              <button id="disabled" disabled>Unavailable</button>
            </div></section>
          <aside class="al-inspect"><h3>Spread details</h3>
            <label class="al-ctrl"><span>Album title · ಕಾಲ್ಪನಿಕ ಆಲ್ಬಮ್</span><input id="title" value="Fictional sample"></label>
            <label class="al-ctrl"><span>Page layout</span><select id="layout"><option>Full frame</option></select></label>
            <label class="al-ctrl al-ctrl-text"><span>Sample caption</span><textarea id="caption">Sample text</textarea></label>
            <label class="al-ctrl"><span>Unavailable input</span><input id="disabled-input" disabled></label>
            <button id="swatch" class="al-swatch" aria-current="true"><span>Current spread</span></button>
          </aside></div></div>
      <section id="delivery"><details class="al-print-panel" open><summary>Fictional lab planning</summary>
        <div class="al-print-form"><label>Sample width<input id="lab-width" value="30"></label>
        <label>Sample unit<select id="lab-unit"><option>Centimetres</option></select></label>
        <label>Unavailable field<input id="lab-disabled" disabled></label></div></details></section>
    </main></html>`);
  const computed=id=>page.locator('#'+id).evaluate(el=>{
    const s=getComputedStyle(el);return {border:s.borderTopColor,outline:s.outlineColor,
      outlineStyle:s.outlineStyle,outlineWidth:s.outlineWidth,background:s.backgroundColor,opacity:s.opacity};
  });
  const controls=['previous','title','layout','caption','lab-width','lab-unit'];
  for(const width of [320,360,390,768,1440]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no static horizontal overflow at '+width);
    for(const id of controls){
      const box=await page.locator('#'+id).boundingBox();assert.ok(box&&box.width>0&&box.x>=0&&box.x+box.width<=width+1,id+' reachable at '+width);
      const s=await computed(id);
      passes(s.border,s.background,id+' actual computed contrast at '+width);
    }
  }
  const disabled=await computed('disabled'),disabledInput=await computed('disabled-input'),labDisabled=await computed('lab-disabled');
  assert.equal(disabled.border,'rgb(201, 201, 188)');
  assert.equal(disabledInput.border,'rgb(201, 201, 188)');
  assert.equal(disabled.opacity,'0.43');
  assert.equal(labDisabled.border,'rgb(199, 202, 188)');
  assert.equal((await computed('save')).border,'rgb(35, 63, 52)');
  assert.equal((await computed('swatch')).border,'rgb(40, 76, 56)');
  assert.equal(await page.locator('.al-frame').first().evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
  await page.setViewportSize({width:390,height:900});
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'previous');
  const focus=await computed('previous');
  assert.equal(focus.outlineStyle,'solid');assert.equal(focus.outlineWidth,'3px');
  passes(focus.outline,'#e9e8df','Album keyboard focus on existing gray tray');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'save');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'title','disabled control is skipped by keyboard');
  const titleFocus=await computed('title');assert.equal(titleFocus.outlineStyle,'solid');
  passes(titleFocus.outline,'#fcf9f4','Album keyboard focus on existing paper');
  await page.locator('#lab-width').focus();
  const labFocus=await computed('lab-width');
  assert.equal(labFocus.outlineStyle,'solid');assert.equal(labFocus.outlineWidth,'3px');
  passes(labFocus.outline,'#f6f5ed','Lab keyboard focus');
});
