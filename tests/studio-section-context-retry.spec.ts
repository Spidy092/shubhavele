import {expect,test,type Page} from '@playwright/test';
import {normalizeInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';

test.use({hasTouch:true});
const id='synthetic-owner-32-sections', detail='/api/invitations/'+id;
const imageId='875155f3-f1a8-4dfd-93cb-5878c6077b25';
const src='sample-source';
const base=[
  ...Array.from({length:28},(_,i)=>({id:'sample-note-'+i,type:'text',title:'Custom note '+(i+1),text:'Welcome to celebration '+(i+1)})),
  {id:src,type:'gallery',title:'Studio gallery',text:'A synthetic existing gallery',images:[{assetId:imageId,alt:'Original photo caption'}],enabled:false},
  {id:'sample-image',type:'image',title:'A photo section',imageAssetId:imageId,imageAlt:'Private fixture content'},
  {id:'sample-schedule',type:'schedule',title:'A schedule',text:'Programme summary'}
];
const rows=(page:Page)=>page.locator('#section-list > [data-section]');
const rowId=(page:Page,id:string)=>page.locator('#section-list > [data-section="'+id+'"]');
const save=(page:Page)=>page.locator('#save-state');

async function openDraftFixture(page:Page){
  let version=1;
  let draft=normalizeInvitation({templateId:'classic-ivory',title:'A full invitation',sections:[...base,{id:'private-copy',type:'gallery',enabled:false,title:'Existing hidden copy',images:[{assetId:imageId,alt:'Initial private caption'}]}]});
  type Draft=typeof draft;
  const responses:{draft:Draft;version:number;replyWith:(status:number)=>void}[]=[];
  const unexpected:string[]=[];
  const origin=new URL(test.info().project.use.baseURL!).origin;
  await page.context().route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const reply=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(url.origin!==origin){unexpected.push(url.href);return route.abort();}
    if(!path.startsWith('/api/'))return route.continue();
    if(path==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
    if(path==='/api/auth/capabilities')return reply({google:false,password:true});
    if(path==='/api/auth/get-session')return reply({user:{id:'fixture-owner',email:'owner@example.invalid',emailVerified:true}});
    if(path==='/api/invitations'&&req.method()==='GET')return reply({invitations:[{id,version,draft}]});
    if(path===detail+'/previews')return reply({previews:[]});
    if(path===detail+'/orders')return reply({order:null});
    if(path===detail+'/publication')return reply({state:'not-published',entitled:false});
    if(path===detail&&req.method()==='PUT'){
      const sent=req.postDataJSON();
      if(sent.version===version-1)return reply({id,error:'version_conflict',version,draft},409);
      if(sent.version!==version){
        unexpected.push('draft version '+sent.version+' expected '+version);
        return reply({error:'version_conflict',version,draft},409);
      }
      let replyWith!:(status:number)=>void;
      const gate=new Promise<number>(done=>{replyWith=done;});
      responses.push({draft:sent.draft,version:sent.version,replyWith});
      const status=await gate;
      if(status===0){draft=sent.draft;version++;return route.abort('connectionreset');}
      if(status===202)return reply({id,version,draft});
      if(status===409)return reply({error:'version_conflict',version:version+1,draft},status);
      if(status!==200)return reply({error:'fixture_save_failure'},status);
      draft=normalizeInvitation(sent.draft,{templateId:'classic-ivory'});version++;
      return reply({id,version,draft});
    }
    if(path===detail&&req.method()==='GET')return reply({id,version,draft});
    unexpected.push(req.method()+' '+path);
    return reply({error:'not_found'},404);
  });
  await page.goto('/app/?invitation='+id);
  await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible({timeout:12000});
  await expect(rows(page)).toHaveCount(32);
  await expect(save(page)).toHaveText('Saved');
  return {responses,unexpected,draft:()=>structuredClone(draft)};
}

for(const width of [320,390])test('contextual retry keeps focus, section identity and save version at '+width+' px',async({page})=>{
 test.setTimeout(45000);
 await page.setViewportSize({width,height:width===320?800:844});
 if(width===390)await page.emulateMedia({reducedMotion:'reduce'});
 const api=await openDraftFixture(page);
 const section=rowId(page,'private-copy');
 const controls=section.getByRole('group',{name:'Section 31 actions'});
 const move=section.locator('[data-action="section-up"]');
 const local=section.getByRole('button',{name:'Retry saving',exact:true});
 const top=page.locator('#draft-save-retry');
 const status=section.locator('[data-section-save-state]');
 if(width===320)await move.press('Enter'); else await move.tap();
 await expect.poll(()=>api.responses.length).toBe(1);
 await expect(local).toHaveCount(0);
 api.responses[0].replyWith(503);
 await expect(save(page)).toHaveText('Not saved');
 await expect(local).toBeInViewport();
 await expect(rowId(page,src).locator('[data-section-save-retry]')).toBeHidden();
 await expect(top).toBeVisible();
 expect((await top.boundingBox())!.y).toBeLessThan(0);
 expect(api.draft().sections[31].id).toBe('private-copy');
 // Reach the recovery action with normal forward Tab steps, not a locator focus shortcut.
 if(width===320){
  for(let i=0;i<3;i++)await page.keyboard.press('Tab');
  await expect(local).toBeFocused();
 }
 await expect(local).toBeInViewport({ratio:1});
 // A distant banner may collapse above this card: document scrollY alone is not screen movement.
 const measure=async()=>({rowY:(await move.boundingBox())!.y,scroll:await page.evaluate(()=>scrollY)});
 const before=await measure();
 if(width===320)await page.keyboard.press('Enter');
 else await local.tap();
 await expect.poll(()=>api.responses.length).toBe(2);
 await expect(controls).toBeFocused();
 await expect(local).toHaveCount(0);
 await expect(status).toHaveText('Draft: Saving…');
 await expect(status).toBeInViewport();
 await expect(top).toBeDisabled();
 const pending=await measure();
 expect(api.responses.map(item=>item.version)).toEqual([1,1]);
 expect(api.responses[1].draft).toEqual(api.responses[0].draft);
 await page.keyboard.press('Enter');
 expect(api.responses).toHaveLength(2);
 api.responses[1].replyWith(200);
 await expect(save(page)).toHaveText('Saved');
 await expect(status).toHaveText('Draft: Saved');
 await expect(controls).toBeFocused();
 await expect(local).toHaveCount(0);
 await expect(top).toBeHidden();
 const settled=await measure();
 console.log(JSON.stringify({width,before,pending,settled}));
 expect(Math.abs(pending.rowY-before.rowY)).toBeLessThanOrEqual(2);
 expect(Math.abs(settled.rowY-before.rowY)).toBeLessThanOrEqual(2);
 expect(api.draft().sections[30]).toMatchObject({id:'private-copy',enabled:false,title:'Existing hidden copy'});
 expect(api.draft().sections[28]).toMatchObject({id:src,title:'Studio gallery'});
 expect(renderInvitationHtml(api.draft(),{preview:true})).not.toContain('Existing hidden copy');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 expect(api.unexpected).toEqual([]);
});

for(const code of [403,409,422,429])test('does not offer a contextual retry for a '+code+' draft rejection',async({page})=>{
 const api=await openDraftFixture(page);
 const section=rowId(page,'private-copy');
 await section.locator('[data-action="section-up"]').press('Enter');
 await expect.poll(()=>api.responses.length).toBe(1);
 api.responses[0].replyWith(code);
 await expect(save(page)).toHaveText(code===409?'Resolve conflict':'Not saved');
 await expect(section.getByRole('button',{name:'Retry saving',exact:true})).toHaveCount(0);
 if(code===409) await expect(page.locator('#conflict')).toBeVisible();
 else await expect(page.locator('#draft-save-retry')).toBeVisible();
 expect(api.responses).toHaveLength(1);
 expect(api.draft().sections[31].id).toBe('private-copy');
 expect(api.unexpected).toEqual([]);
});

test('an invalid local field clears a previous transient retry offer without sending it again',async({page})=>{
 const api=await openDraftFixture(page);
 const section=rowId(page,'private-copy'),move=section.locator('[data-action="section-up"]');
 const local=section.getByRole('button',{name:'Retry saving',exact:true});
 await move.press('Enter');
 await expect.poll(()=>api.responses.length).toBe(1);
 api.responses[0].replyWith(503);
 await expect(local).toBeVisible();
 await page.locator('#draft-form [name="mapUrl"]').fill('http://not-https.example.invalid/');
 await expect(save(page)).toHaveText('Not saved');
 await move.focus();
 await expect(local).toHaveCount(0);
 await expect(page.locator('#map-link-error')).toBeVisible();
 expect(api.responses).toHaveLength(1);
 expect(api.unexpected).toEqual([]);
});

for (const width of [320,360,390,768,1440]) test('offline edit retries once on reconnect at '+width, async ({page})=>{
  await page.setViewportSize({width,height:850});
  const api=await openDraftFixture(page);
  await page.context().setOffline(true);
  await rowId(page,'private-copy').locator('[data-action="section-up"]').press('Enter');
  await expect(page.locator('#draft-save-failure-message')).toContainText('offline');
  expect(api.responses).toHaveLength(0);
  await page.context().setOffline(false);
  await expect.poll(()=>api.responses.length).toBe(1);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await expect(save(page)).toHaveText('Saving…');
  api.responses[0].replyWith(200);
  await expect(save(page)).toHaveText('Saved');
  expect(api.draft().sections[30].id).toBe('private-copy');
  expect(api.responses).toHaveLength(1);
  expect(api.unexpected).toEqual([]);
});

for (const status of [0,202,403,409]) test('reconnect after save response '+status,async({page})=>{
  const api=await openDraftFixture(page);
  await rowId(page,'private-copy').locator('[data-action="section-up"]').press('Enter');
  await expect.poll(()=>api.responses.length).toBe(1);
  api.responses[0].replyWith(status);
  const label=status===409?'Resolve conflict':'Not saved';
  await expect(save(page)).toHaveText(label);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  if(status===202){
    await expect.poll(()=>api.responses.length).toBe(2);
    api.responses[1].replyWith(200);
  }
  await expect(save(page)).toHaveText(status===0||status===202?'Saved':label);
  expect(api.responses).toHaveLength(status===202?2:1);
  expect(api.unexpected).toEqual([]);
});
