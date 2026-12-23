import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {compileFormalBlock,formalReviewMarker} from '../src/studio/formal-invitation-block.mjs';

test('synthetic scriptless proof renders entered host text and corrected venue without hidden facts',async t=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined});
 t.after(()=>browser.close());
 const ctx=await browser.newContext({javaScriptEnabled:false,viewport:{width:320,height:760}});const page=await ctx.newPage();
 const requests=[];await ctx.route('**/*',r=>{requests.push(r.request().url());return r.abort();});
 const p={id:'fictional-12',draft:{templateId:'naadu',title:'Synthetic invitation',
 sections:[{id:'card',type:'text',title:'ನಮ್ಮ ಆಹ್ವಾನ',text:'Join us <here>.\nإلى اللقاء',enabled:true}],
 ceremonies:[{id:'evening',enabled:true,title:'Fictional gathering',date:'2028-02-18',time:'23:50',timeZone:'Asia/Kolkata',venue:'Synthetic courtyard'},
 {id:'not-shown',enabled:false,title:'Hidden title',venue:'Hidden address'}]}};
 const b={kind:'formal-invitation',version:1,projectId:p.id,sectionId:'card',parties:[{name:'ಕಾವ್ಯ',role:'Host'},{name:'ليلى',honorific:'Mx'}],functionIds:['evening','not-shown']};
 const marker=await formalReviewMarker(p,b),out=await compileFormalBlock(p,b,{mode:'reviewed-proof',trustedReviewMarker:marker});
 const display=async html=>page.setContent('<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><main>'+html+'</main></html>');
 await display(out.html);const region=page.getByRole('region',{name:'ನಮ್ಮ ಆಹ್ವಾನ'});await region.waitFor();
 for(const width of [320,360,390,768,1440]){
  await page.setViewportSize({width,height:760});assert.equal(await region.locator('time').getAttribute('datetime'),'2028-02-18T23:50');
  assert.equal(await region.locator('h2').innerText(),'ನಮ್ಮ ಆಹ್ವಾನ');assert.match(await region.innerText(),/Synthetic courtyard/);
 }
 assert.equal(await region.locator('img,script,iframe').count(),0);assert.equal(await region.getByText('Hidden address').count(),0);
 assert.equal(await region.locator('.inviting-parties li').count(),2);
 assert.match(await region.locator('.formal-wording').innerText(),/Join us <here>\.\nإلى اللقاء/);
 assert.equal(await region.locator('bdi').filter({hasText:'ليلى'}).evaluate(el=>getComputedStyle(el).direction),'rtl');
 p.draft.ceremonies[0].venue='Revised synthetic courtyard';
 assert.equal((await compileFormalBlock(p,b,{mode:'reviewed-proof',trustedReviewMarker:marker})).state,'needs-review');
 await display((await compileFormalBlock(p,b)).html);assert.equal(await page.getByText('Revised synthetic courtyard',{exact:true}).count(),1);
 p.draft.sections[0].enabled=false;await display((await compileFormalBlock(p,b)).html);assert.equal(await page.getByRole('region').count(),0);
 assert.deepEqual(requests,[]);
});