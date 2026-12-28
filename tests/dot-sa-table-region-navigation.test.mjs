import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../docs/phase0/design-wireframes/super-admin.html',import.meta.url),'utf8');
const once=(text,needle)=>assert.equal(text.split(needle).length-1,1,needle);
const section=id=>{
 const start=source.indexOf('<section id="'+id+'"');
 assert.ok(start>=0,id);
 const end=source.indexOf('<section id=',start+1);
 return source.slice(start,end<0?source.length:end);
};
const targets=[
 ['payments','sa15-order-table-heading','Order reconciliation',
  'No provider connected','Verify transaction (disabled)','Review reconciliation queue (disabled)'],
 ['audit','sa20-audit-table-heading','Authorized audit history',
  'No records loaded','Search scoped audit (disabled)','Export approved audit (disabled)']
];

for(const [id,heading,name,empty,action,otherAction] of targets){
 test(id+' existing static table has a named keyboard scroll target and four scoped headers',()=>{
  const html=section(id);
  once(html,'<h4 id="'+heading+'">'+name+'</h4><div class="table" role="region" tabindex="0" aria-labelledby="'+heading+'"><table aria-labelledby="'+heading+'">');
  once(source,'id="'+heading+'"');
  assert.deepEqual([...html.matchAll(/<th\b[^>]*>/g)].map(m=>m[0]),Array(4).fill('<th scope="col">'));
  once(source,'#'+id+' .table:focus-visible{outline:2px solid var(--accent);outline-offset:2px}');
  assert.ok(html.includes(empty));
  once(html,'<span class="button off">'+action+'</span>');
  once(html,'<span class="button off">'+otherAction+'</span>');
  once(html,'Illustrative wireframe · no actual customer records, permissions or operation executed.');
  assert.doesNotMatch(html,/<(?:script|form|input|button|iframe)\b/);
 });
}
test('existing SA06 keyboard semantics and local scroll containment remain',()=>{
 once(section('studio-queue'),'role="region" tabindex="0" aria-labelledby="sa06-studio-table-heading"');
 once(source,'#studio-queue .table:focus-visible{outline:2px solid var(--accent);outline-offset:2px}');
 once(source,'.table{overflow-x:auto;max-width:100%}');
 once(source,'table{width:100%;border-collapse:collapse;min-width:395px;font-size:.78rem}');
});

test('inert SA15/SA20 source sections support named keyboard scrolling at narrow enlarged text',{skip:process.env.SA_TABLE_REGION_BROWSER!=='1'},async()=>{
 const {chromium,expect}=await import('@playwright/test');
 const css=source.match(/<style>([\s\S]*?)<\/style>/)?.[1]??'';
 assert.ok(css);
 const browser=await chromium.launch({headless:true,...(process.env.LOCAL_CHROMIUM?{executablePath:process.env.LOCAL_CHROMIUM}:{})});
 try{
  for(const [id,,name] of targets) for(const width of [320,390]){
   const page=await browser.newPage({viewport:{width,height:844},javaScriptEnabled:false,reducedMotion:'reduce'});
   try{
    const requests=[],errors=[];
    page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
    await page.setContent('<!doctype html><html lang="en"><head><style>'+css+'html{font-size:32px}</style></head><body><main>'+section(id)+'</main></body></html>');
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),'32px');
    const region=page.getByRole('region',{name,exact:true});
    await expect(region).toHaveCount(1);
    const table=region.getByRole('table',{name,exact:true});
    await expect(table).toHaveCount(1);
    await expect(table.getByRole('columnheader')).toHaveCount(4);
    assert.equal(await region.evaluate(el=>el.scrollWidth>el.clientWidth),true);
    assert.equal(await page.locator('html').evaluate(el=>el.scrollWidth<=innerWidth),true);
    await page.keyboard.press('Tab');await expect(region).toBeFocused();
    assert.deepEqual(await region.evaluate(el=>{const s=getComputedStyle(el);return [s.outlineStyle,s.outlineWidth,s.outlineOffset]}),['solid','2px','2px']);
    await page.keyboard.press('ArrowRight');await expect.poll(()=>region.evaluate(el=>el.scrollLeft)).toBeGreaterThan(0);
    assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
   }finally{await page.close();}
  }
 }finally{await browser.close();}
});
