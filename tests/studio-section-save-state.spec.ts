import {expect,test,type Page} from '@playwright/test';
import {normalizeInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';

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
      if(sent.version!==version){
        unexpected.push('draft version '+sent.version+' expected '+version);
        return reply({error:'version_conflict',version,draft},409);
      }
      let replyWith!:(status:number)=>void;
      const gate=new Promise<number>(done=>{replyWith=done;});
      responses.push({draft:sent.draft,version:sent.version,replyWith});
      const status=await gate;
      if(status!==200)return reply({error:'service_unavailable'},status);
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

test.use({hasTouch:true});
for(const width of [320,390])test('the active section shows acknowledged and failed draft saves at '+width+' px',async({page})=>{
 test.setTimeout(60000);
 await page.setViewportSize({width,height:width===320?800:844});
 if(width===390)await page.emulateMedia({reducedMotion:'reduce'});
 const api=await openDraftFixture(page);
 const section=rowId(page,'private-copy');
 const move=section.locator('[data-action="section-up"]');
 const mirror=section.locator('[data-section-save-state]');
 const title=section.locator('[data-field="title"]');
 if(width===320)await move.press('Enter');else await move.tap();
 await expect(move).toBeFocused();
 await expect.poll(()=>api.responses.length).toBe(1);
 await expect(save(page)).toHaveText('Saving…');
 const main=await save(page).boundingBox();
 expect(main!.y+main!.height).toBeLessThan(0);
 // Same visual label moves from pending, through a confirmed failure, to acknowledged success.
 const pendingLabel=await mirror.textContent();
 await expect(mirror).toBeInViewport();
 api.responses[0].replyWith(503);
 await expect(save(page)).toHaveText('Not saved');
 await expect(page.locator('#draft-save-failure-message')).toContainText('Your edits are still in this tab.');
 await expect(move).toBeFocused();
 expect(api.draft().sections[31].id).toBe('private-copy');
 expect(api.responses[0].draft.sections[30].id).toBe('private-copy');
 expect(pendingLabel,'sighted owner sees saving, not success, during the held request').toBe('Draft: Saving…');
 await expect(mirror).toHaveText('Draft: Not saved');
 await expect(mirror).toBeInViewport();
 await expect(mirror).toHaveAttribute('aria-hidden','true');
 await expect(mirror).not.toHaveAttribute('aria-live');
 await expect(rowId(page,src).locator('[data-section-save-state]')).toBeHidden();
 await expect(rows(page)).toHaveCount(32);
 await title.fill('Latest private copy title');
 await expect.poll(()=>api.responses.length).toBe(2);
 await expect(mirror).toHaveText('Draft: Saving…');
 await expect(save(page)).toHaveText('Saving…');
 expect(api.draft().sections[31].title).toBe('Existing hidden copy');
 api.responses[1].replyWith(200);
 await expect(save(page)).toHaveText('Saved');
 await expect(mirror).toHaveText('Draft: Saved');
 await expect(save(page)).toHaveAttribute('role','status');
 await expect(mirror).not.toHaveAttribute('role');
 await expect(mirror).toBeInViewport();
 await expect(title).toBeFocused();
 expect(api.responses.map(item=>item.version)).toEqual([1,1]);
 expect(api.draft().sections[30]).toMatchObject({id:'private-copy',title:'Latest private copy title',enabled:false});
 expect(renderInvitationHtml(api.draft(),{preview:true})).not.toContain('Latest private copy title');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 expect(api.unexpected).toEqual([]);
});
