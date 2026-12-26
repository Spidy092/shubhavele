import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../docs/phase0/design-wireframes/super-admin.html',import.meta.url),'utf8');
const section=source.slice(source.indexOf('<section id="studio-queue"'),source.indexOf('</section>',source.indexOf('<section id="studio-queue"'))+10);
const heading=section.match(/<h4\b[^>]*>[^<]*<\/h4>/)?.[0];
const wrapper=section.match(/<div class="table"[^>]*>/)?.[0];
const table=section.match(/<table\b[^>]*>/)?.[0];
const headers=[...section.matchAll(/<th\b[^>]*>/g)].map(m=>m[0]);
const wrapCSS=source.match(/\.table\{overflow-x:auto;max-width:100%\}/)?.[0];
const tableCSS=source.match(/table\{width:100%;border-collapse:collapse;min-width:395px;font-size:\.78rem\}/)?.[0];
const focusCSS=source.match(/#studio-queue \.table:focus-visible\{outline:2px solid var\(--accent\);outline-offset:2px\}/)?.[0];
test('SA06 existing static table has an explicit named keyboard scroll target',()=>{
 assert.equal(heading,'<h4 id="sa06-studio-table-heading">Trial and purchase approval</h4>');
 assert.equal(wrapper,'<div class="table" role="region" tabindex="0" aria-labelledby="sa06-studio-table-heading">');
 assert.equal(table,'<table aria-labelledby="sa06-studio-table-heading">');
 assert.deepEqual(headers,Array(4).fill('<th scope="col">'));
 assert.equal(source.split('id="sa06-studio-table-heading"').length-1,1);
 assert.equal(source.split('role="region" tabindex="0" aria-labelledby="sa06-studio-table-heading"').length-1,1);
 assert.ok(wrapCSS);
 assert.ok(tableCSS);
 assert.ok(focusCSS);
 assert.equal(source.split(focusCSS).length-1,1);
});
test('inert fictional SA06 scroll fixture preserves local constraints and keyboard focus',{skip:process.env.SA06_WIREFRAME_BROWSER!=='1'},async()=>{
 const {chromium,expect}=await import('@playwright/test');
 const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{})});
 try{
  for(const width of [320,390]){
   const page=await browser.newPage({viewport:{width,height:568}});
   const requests=[],errors=[];
   page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
   // Reuse only the exact reviewed static structural opening tags and CSS. No wireframe rows, links or actions.
   const html='<style>:root{--accent:#7a2335}body{margin:0}'+wrapCSS+tableCSS+focusCSS+'</style><section id="studio-queue"><h4 id="sa06-studio-table-heading">Fictional table</h4>'+wrapper+table+'<thead><tr>'+headers.map((tag,i)=>tag+'Example '+(i+1)+'</th>').join('')+'</tr></thead><tbody><tr><td>Example A</td><td>Example B</td><td>Example C</td><td>Example D</td></tr></tbody></table></div></section>';
   await page.setContent(html);
   const region=page.getByRole('region',{name:'Fictional table'}),namedTable=page.getByRole('table',{name:'Fictional table'});
   await expect(region).toHaveCount(1);await expect(namedTable).toHaveCount(1);
   await expect(namedTable.getByRole('columnheader')).toHaveCount(4);
   assert.equal(await region.evaluate(el=>el.scrollWidth>el.clientWidth),true);
   assert.equal(await page.locator('html').evaluate(el=>el.scrollWidth<=innerWidth),true);
   await page.keyboard.press('Tab');await expect(region).toBeFocused();
   assert.deepEqual(await region.evaluate(el=>{const s=getComputedStyle(el);return [s.outlineStyle,s.outlineWidth,s.outlineOffset]}),['solid','2px','2px']);
   await page.keyboard.press('ArrowRight');await expect.poll(()=>region.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
   assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();}
});
