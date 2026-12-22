import {expect,test,type Page} from '@playwright/test';
import {normalizeInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';

const id='synthetic-owner-32-sections', detail='/api/invitations/'+id, preview='/preview/'+id+'/';
const otherId='next-owned-invitation', otherTitle='Another private invitation', otherDetail='/api/invitations/'+otherId;
const imageId='875155f3-f1a8-4dfd-93cb-5878c6077b25';
const src='sample-source';
const base=[
  ...Array.from({length:28},(_,i)=>({id:'sample-note-'+i,type:'text',title:'Custom note '+(i+1),text:'Welcome to celebration '+(i+1)})),
  {id:src,type:'gallery',title:'Studio gallery',text:'A synthetic existing gallery',images:[{assetId:imageId,alt:'Original photo caption'}],enabled:false},
  {id:'sample-image',type:'image',title:'A photo section',imageAssetId:imageId,imageAlt:'Private fixture content'},
  {id:'sample-schedule',type:'schedule',title:'A schedule',text:'Programme summary'}
];
const rows=(page:Page)=>page.locator('#section-list > [data-section]');
const save=(page:Page)=>page.locator('#save-state');

async function openDraftFixture(page:Page){
  let version=1;
  let draft=normalizeInvitation({templateId:'classic-ivory',title:'A full invitation',sections:[...base,{id:'private-copy',type:'gallery',enabled:false,title:'Existing hidden copy',images:[{assetId:imageId,alt:'Initial private caption'}]}]});
  const other=normalizeInvitation({templateId:'classic-ivory',title:otherTitle});
  type Draft=typeof draft;
  const responses:{draft:Draft;version:number;replyWith:(status:number)=>void}[]=[];
  const unexpected:string[]=[];
  const previews:{version:number;title:string}[]=[];
  const origin=new URL(test.info().project.use.baseURL!).origin;
  await page.context().route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const reply=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    if(url.origin!==origin){unexpected.push(url.href);return route.abort();}
    if(path===preview){
      previews.push({version,title:draft.title});
      return route.fulfill({status:200,contentType:'text/html; charset=utf-8',headers:{'cache-control':'private, no-store'},body:renderInvitationHtml(draft,{preview:true})});
    }
    if(!path.startsWith('/api/'))return route.continue();
    if(path==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
    if(path==='/api/auth/capabilities')return reply({google:false,password:true});
    if(path==='/api/auth/get-session')return reply({user:{id:'fixture-owner',email:'owner@example.invalid',emailVerified:true}});
    if(path==='/api/invitations'&&req.method()==='GET')return reply({invitations:[{id,version,draft},{id:otherId,title:otherTitle,version:1,draft:other}]});
    if(path===otherDetail&&req.method()==='GET')return reply({id:otherId,version:1,draft:other});
    if(path===detail+'/previews'||path===otherDetail+'/previews')return reply({previews:[]});
    if(path===detail+'/orders'||path===otherDetail+'/orders')return reply({order:null});
    if(path===detail+'/publication'||path===otherDetail+'/publication')return reply({state:'not-published',entitled:false});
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
  return {responses,unexpected,previews,draft:()=>structuredClone(draft)};
}

async function activatePreview(page:Page){
 const link=page.getByRole('link',{name:'Open private preview',exact:true});
 await link.scrollIntoViewIfNeeded();
 const width=page.viewportSize()!.width;
 if(width===360)await link.tap();
 else if(width===768)await link.press('Enter');
 else await link.click();
 return link;
}

test('private preview failure is explained beside the same control and retry opens only the saved revision',async({page})=>{
 test.setTimeout(60000);
 const api=await openDraftFixture(page);
 const ownerUrl=page.url();
 const savedTitle=api.draft().title;
 const newest='Updated private invitation · ಕನ್ನಡ';
 const title=page.locator('#draft-form [name="title"]');
 const feedback=page.locator('#private-preview-feedback');
 const opening=page.waitForEvent('popup');
 await title.fill(newest);
 const link=await activatePreview(page);
 const pending=await opening;
 await expect.poll(()=>api.responses.length).toBe(1);
 expect(pending.url()).toBe('about:blank');
 await expect(feedback).toHaveText('Saving your changes before opening the preview…');
 await expect(feedback).toBeInViewport({ratio:1});
 expect(api.previews).toEqual([]);
 const closed=pending.waitForEvent('close');
 api.responses[0].replyWith(503);
 await closed;
 await expect(page).toHaveURL(ownerUrl);
 await expect(link).toBeFocused();
 await expect(link).toBeInViewport({ratio:1});
 await expect(save(page)).toHaveText('Not saved');
 await expect(title).toHaveValue(newest);
 expect(api.draft().title).toBe(savedTitle);
 expect(api.previews).toEqual([]);
 await expect(feedback).toContainText('Preview didn’t open');
 await expect(feedback).toContainText('Choose Open private preview to try again');
 await expect(feedback).toBeInViewport({ratio:1});
 await expect(link).toHaveAccessibleDescription(/Preview didn’t open/);
 await expect(link).not.toHaveAttribute('aria-busy');
 await expect(feedback).not.toHaveAttribute('aria-live');

 const retryOpening=page.waitForEvent('popup');
 await activatePreview(page);
 const retry=await retryOpening;
 await expect.poll(()=>api.responses.length).toBe(2);
 expect(api.responses.map(item=>item.version)).toEqual([1,1]);
 expect(api.responses[1].draft).toEqual(api.responses[0].draft);
 expect(retry.url()).toBe('about:blank');
 expect(api.previews).toEqual([]);
 api.responses[1].replyWith(200);
 await expect(retry).toHaveURL(new URL(preview,ownerUrl).href);
 await expect(retry.locator('body')).toContainText(newest);
 await expect(page).toHaveURL(ownerUrl);
 await expect(feedback).toBeHidden();
 expect(api.previews).toEqual([{version:2,title:newest}]);
 expect(api.unexpected).toEqual([]);
 await retry.close();
});

test('repeated activation while preview waits keeps one popup, one save and one preview read',async({page})=>{
 const api=await openDraftFixture(page);
 const latest='Only one preview opened';
 const title=page.locator('#draft-form [name="title"]');
 await title.fill(latest);
 const opening=page.waitForEvent('popup');
 const link=await activatePreview(page);
 const pending=await opening;
 await expect.poll(()=>api.responses.length).toBe(1);
 await expect(link).toHaveAttribute('aria-busy','true');
 await activatePreview(page);
 expect(page.context().pages()).toHaveLength(2);
 expect(pending.url()).toBe('about:blank');
 expect(api.responses).toHaveLength(1);
 expect(api.previews).toEqual([]);
 api.responses[0].replyWith(200);
 await expect(pending).toHaveURL(new URL(preview,page.url()).href);
 await expect(pending.locator('body')).toContainText(latest);
 await expect(link).not.toHaveAttribute('aria-busy');
 expect(api.previews).toEqual([{version:2,title:latest}]);
 expect(api.unexpected).toEqual([]);
 await pending.close();
});

test('choosing another owned invitation cancels the earlier preview without stale feedback or a preview request',async({page})=>{
 const api=await openDraftFixture(page);
 const title=page.locator('#draft-form [name="title"]');
 const feedback=page.locator('#private-preview-feedback');
 await title.fill('First owner invitation change');
 const opening=page.waitForEvent('popup');
 const link=await activatePreview(page);
 const pending=await opening;
 await expect.poll(()=>api.responses.length).toBe(1);
 const next=page.getByRole('button',{name:otherTitle,exact:true});
 await next.click();
 await expect(next).toBeDisabled();
 await expect(title).not.toHaveValue(otherTitle);
 const closed=pending.waitForEvent('close');
 api.responses[0].replyWith(200);
 await closed;
 await expect(title).toHaveValue(otherTitle);
 await expect(link).toHaveAttribute('href','/preview/'+otherId+'/');
 await expect(link).not.toHaveAttribute('aria-busy');
 await expect(feedback).toBeHidden();
 expect(api.responses).toHaveLength(1);
 expect(api.draft().title).toBe('First owner invitation change');
 expect(api.previews).toEqual([]);
 expect(api.unexpected).toEqual([]);
});
