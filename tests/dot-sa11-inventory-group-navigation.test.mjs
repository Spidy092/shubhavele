import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../docs/phase0/design-wireframes/super-admin.html',import.meta.url),'utf8');
const start=source.indexOf('<section id="template-catalog"'),end=source.indexOf('<section id="template-review"',start);
const sa11=source.slice(start,end);
const groups=[['conventional','Conventional samples (20)',20],['bespoke','Bespoke samples (3)',3],['absent','No sample editor declared (6)',6],['savedate','Save-the-Date samples (7)',7]];
const once=(text,needle)=>assert.equal(text.split(needle).length-1,1,needle);
test('SA11 frozen inventory has native same-document group and return navigation',()=>{
 assert.ok(start>=0&&end>start);
 const nav=sa11.match(/<nav id="sa11-inventory-groups" class="sa11-group-nav" aria-label="Inventory groups">[\s\S]*?<\/nav>/)?.[0]??'';
 once(sa11,'id="sa11-inventory-groups"');
 assert.equal([...nav.matchAll(/<a\b[^>]*>/g)].length,4);
 for(const [id,label,count] of groups){
  once(nav,'<a href="#sa11-'+id+'-heading">'+label+'</a>');
  once(sa11,'id="sa11-'+id+'-heading"');
  const group=sa11.match(new RegExp('<section class="panel" data-sa11-group="'+id+'"[^>]*>[\\s\\S]*?<\\/section>'))?.[0]??'';
  assert.equal([...group.matchAll(/data-sa11-id=/g)].length,count,id);
  once(group,'</ul><a class="sa11-group-return" href="#sa11-inventory-groups">Back to inventory groups</a></section>');
 }
 assert.equal([...sa11.matchAll(/class="sa11-group-return"/g)].length,4);
 assert.doesNotMatch(sa11,/<(?:form|button|script|input)\b/);
 assert.match(source,/#template-catalog \.sa11-group-nav\{display:flex;flex-wrap:wrap;/);
 assert.match(source,/#template-catalog \.sa11-group-nav a,#template-catalog \.sa11-group-return\{[^}]*min-height:44px;[^}]*overflow-wrap:anywhere;/);
 assert.match(source,/#template-catalog \.sa11-group-nav a:focus-visible,#template-catalog \.sa11-group-return:focus-visible\{outline:2px solid var\(--accent\);outline-offset:2px\}/);
});
test('SA11 earlier frozen inventory and Admin static notes remain',()=>{
 assert.equal([...sa11.matchAll(/data-sa11-id=/g)].length,36);
 assert.equal([...sa11.matchAll(/data-sa11-group=/g)].length,4);
 assert.equal([...sa11.matchAll(/<ul class="sa11-list"/g)].length,4);
 once(sa11,'QA and launch status: not established');
 once(sa11,'This frozen inventory does not establish current release status.');
 once(source,'role="region" tabindex="0" aria-labelledby="sa06-studio-table-heading"');
 once(source,'#studio-queue .table:focus-visible{outline:2px solid var(--accent);outline-offset:2px}');
 once(source,'#template-review .work > .intro + .intro,#privacy-media .work > .intro + .intro{overflow-wrap:anywhere}');
 once(source,'#refunds .work > .intro + .intro,#publishing .work > .intro + .intro{overflow-wrap:anywhere}');
});
test('inert SA11 native group and return links work without script',{skip:process.env.SA11_NAV_BROWSER!=='1'},async()=>{
 const {chromium,expect}=await import('@playwright/test');
 const css=source.match(/<style>([\s\S]*?)<\/style>/)?.[1]??'';
 const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{})});
 try{
  for(const width of [320,360,390,768,1440]) for(const font of [16,32]){
   const page=await browser.newPage({viewport:{width,height:844},javaScriptEnabled:false});
   const requests=[],errors=[];
   page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
   // Isolate only public frozen SA11 metadata and exact static stylesheet; no other mock Admin sections/routes.
   await page.setContent('<!doctype html><html><head><style>'+css+'html{font-size:'+font+'px}</style></head><body>'+sa11+'</body></html>');
   assert.equal(await page.evaluate(()=>document.compatMode),'CSS1Compat');
   assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),font+'px');
   const nav=page.getByRole('navigation',{name:'Inventory groups'});
   await expect(nav.getByRole('link')).toHaveCount(4);
   const firstLink=nav.getByRole('link',{name:groups[0][1],exact:true});
   await page.keyboard.press('Tab');await expect(firstLink).toBeFocused();
   for(const [index,[id,label]] of groups.entries()){
    for(let step=0;step<index;step++) await page.keyboard.press('Tab');
    const link=nav.getByRole('link',{name:label,exact:true}),heading=page.locator('#sa11-'+id+'-heading');
    await expect(link).toBeFocused();
    const metrics=await link.evaluate(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {height:r.height,outline:s.outlineStyle,within:r.left>=0&&r.right<=innerWidth}});
    assert.ok(metrics.height>=44);assert.equal(metrics.outline,'solid');assert.equal(metrics.within,true);
    await page.keyboard.press('Enter');
    await expect.poll(()=>page.evaluate(()=>location.hash)).toBe('#sa11-'+id+'-heading');
    await expect(heading).toBeInViewport();
    // No claim that the non-focusable existing heading receives focus.
    await page.keyboard.press('Tab');
    const back=page.locator('[data-sa11-group="'+id+'"]').getByRole('link',{name:'Back to inventory groups',exact:true});
    await expect(back).toBeFocused();
    const backMetrics=await back.evaluate(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {height:r.height,outline:s.outlineStyle,within:r.left>=0&&r.right<=innerWidth}});
    assert.ok(backMetrics.height>=44);assert.equal(backMetrics.outline,'solid');assert.equal(backMetrics.within,true);
    await page.keyboard.press('Enter');
    await expect.poll(()=>page.evaluate(()=>location.hash)).toBe('#sa11-inventory-groups');
    await expect(nav).toBeInViewport();
    await page.keyboard.press('Tab');await expect(firstLink).toBeFocused();
   }
   await nav.getByRole('link',{name:'Save-the-Date samples (7)',exact:true}).click();
   await expect.poll(()=>page.evaluate(()=>location.hash)).toBe('#sa11-savedate-heading');
   await expect(page.locator('#sa11-savedate-heading')).toBeInViewport();
   await page.locator('[data-sa11-group="savedate"]').getByRole('link',{name:'Back to inventory groups',exact:true}).click();
   await expect.poll(()=>page.evaluate(()=>location.hash)).toBe('#sa11-inventory-groups');
   await expect(nav).toBeInViewport();
   await page.keyboard.press('Tab');await expect(firstLink).toBeFocused();
   assert.equal(await page.locator('html').evaluate(el=>el.scrollWidth<=innerWidth),true);
   assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();}
});
