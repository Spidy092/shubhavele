import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const css=read('src/templates/naadu/styles.css');
const astro=read('src/templates/naadu/Invitation.astro');
const group=css.match(/(html:not\(\.js\) \.na-scratch-canvas,[^{]+)\{\s*display:\s*none;\s*\}/);
const selectors=group?.[1].split(',').map(s=>s.trim())??[];
test('scriptless Naadu hides only the existing JS-only affordances and uncomputed timer placeholders',()=>{
  assert.match(astro,/<script is:inline>document\.documentElement\.classList\.add\('js'\);<\/script>/);
  assert.match(astro,/class="na-lang-toggle" role="group"/);
  assert.match(astro,/class="round-count" role="timer"/);
  assert.match(astro,/class="na-count-grid [^"]+"[^>]*role="timer"/);
  assert.match(astro,/<p class="na-script-sub [^"]+">Time left<\/p>/);
  assert.match(astro,/class="na-chai-actions na-rv"/);
  assert.deepEqual(selectors,[
    '.na-scratch-canvas','.na-scratch-reveal-btn','.na-rail','[data-scratch-hint]','.na-carousel-nav',
    '.na-lang-toggle','.round-count','.na-count-grid','#countdown > .na-script-sub','.na-chai-actions',
  ].map(s=>'html:not(.js) '+s));
});
test('static date, venue, schedule, gallery image and chai caption remain separate from the gated affordances',()=>{
  assert.match(astro,/<details><summary>Reveal the date<\/summary><p><time datetime=\{date\}>\{formatDate\(date\)\}<\/time> · \{template\.venue \?\? template\.city\}<\/p><\/details>/);
  assert.match(astro,/id="details-title"[^>]*tabindex="-1"/);
  assert.match(astro,/<section id="programme"/);
  assert.match(astro,/<time datetime=\{entry\.time\}>\{formatTime\(entry\.time\)\}<\/time>/);
  assert.match(astro,/data-na-gallery-item[\s\S]{0,550}<img[\s\S]{0,450}alt=\{item\.alt\}/);
  assert.match(astro,/class="na-chai-scene[^"]*"[\s\S]*?<figcaption>Chai at the tea shop[^<]*<\/figcaption>/);
  for(const selector of ['.na-chai-scene','.na-gallery-trigger','.na-section','.na-details-grid','#main','#programme','#details','#countdown','details','time','figure'])
    assert.ok(!selectors.includes('html:not(.js) '+selector),'must not hide '+selector);
});
