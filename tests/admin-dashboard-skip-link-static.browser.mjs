import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from '@playwright/test';

// Extract display-only literals. Never import or invoke the dashboard renderer.
const src=readFileSync(new URL('../workers/application/admin-dashboard.mjs',import.meta.url),'utf8');
const css=/^const css=`\n([\s\S]*?)\n`;/m.exec(src)?.[1];
const skip=src.match(/<a class="skip" href="#dashboard-main">[^<]+<\/a>/)?.[0];
const main=src.match(/<main class="shell" id="dashboard-main" tabindex="-1">/)?.[0];
const intro=src.match(/<header class="intro"><div><p class="kicker">([^<]+)<\/p><h1>([^<]+)<\/h1><p>([^<]+)<\/p><\/div><div class="intro-actions"><a class="button" href="[^"]*">([^<]+)<\/a><\/div><\/header>/);
assert.ok(css&&skip&&main&&intro);
assert.equal(intro[2],'Super Admin');
assert.doesNotMatch(css,/@import|url\s*\(|\$\{|<\/style|<script/i);

const html='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'\nhtml{font-size:200% !important}</style></head><body>'+skip+'<header class="mast"><div class="shell"><a class="brand" href="#fixture-brand" id="fixture-brand">Fixture site</a><nav class="nav" aria-label="Fixture navigation"><a href="#fixture-overview" id="fixture-overview" aria-current="page">Overview</a><a href="#fixture-other" id="fixture-other">Other section</a></nav></div></header>'+main+'<header class="intro"><div><p class="kicker">'+intro[1]+'</p><h1>'+intro[2]+'</h1><p>'+intro[3]+'</p></div><div class="intro-actions"><a class="button" id="fixture-first-action" href="#fixture-end">'+intro[4]+'</a></div></header><section id="fixture-end"><h2>Fixture details</h2><a href="#fixture-middle">Next fixture action</a></section><section id="fixture-middle"><h2>Another fixture section</h2></section></main></body></html>';

test('static fixture contains only unique, resolvable internal fragments and display CSS',()=>{
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 const links=[...html.matchAll(/\bhref="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 assert.equal(links.length,6);
 assert.ok(links.every(href=>href.startsWith('#')&&ids.includes(href.slice(1))));
 assert.doesNotMatch(html,/<(?:img|script|iframe|audio|video|form)\b/i);
});

test('skip link activates the focusable main fragment at enlarged widths and continues inside it',{timeout:60000},async()=>{
 assert.ok(process.env.LOCAL_CHROMIUM,'Use the designated existing Chromium executable');
 const browser=await chromium.launch({executablePath:process.env.LOCAL_CHROMIUM});
 try{
  for(const width of [320,360,390]){
   const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
   try{
    const page=await context.newPage();
    /** @type {string[]} */
    const requests=[];
    await page.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
    await page.setContent(html);
    const active=()=>page.evaluate(()=>({id:document.activeElement?.id,cls:document.activeElement?.className,hash:location.hash}));
    const visible=()=>page.evaluate(()=>{const r=document.activeElement?.getBoundingClientRect();return !!r&&r.width>0&&r.height>0&&r.left>=-1&&r.right<=innerWidth+1&&r.bottom>0&&r.top<innerHeight;});
    await page.keyboard.press('Tab');assert.equal((await active()).cls,'skip');assert.equal(await visible(),true);
    await page.keyboard.press('Enter');const target=await active();assert.equal(target.id,'dashboard-main');assert.equal(target.hash,'#dashboard-main');assert.equal(await visible(),true);
    await page.keyboard.press('Tab');assert.equal((await active()).id,'fixture-first-action');assert.equal(await visible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    assert.deepEqual(requests,[]);
   } finally{await context.close();}
  }
 } finally{await browser.close();}
});
