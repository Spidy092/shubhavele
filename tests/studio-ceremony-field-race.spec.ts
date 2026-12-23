import {expect,test,type Page} from '@playwright/test';
import {normalizeInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';
type Ceremony={id:string;enabled:boolean;title:string;date:string;time:string;timeZone:string;venue:string};
type Draft=ReturnType<typeof normalizeInvitation>&{ceremonies:Ceremony[]};

const seed:Ceremony[]=[
 {id:'first',title:'Mehendi',date:'2028-02-14',time:'17:00',timeZone:'Asia/Kolkata',venue:'Hall',enabled:true},
 {id:'hidden',title:'ಖಾಸಗಿ rehearsal',date:'2028-02-15',time:'07:00',timeZone:'Asia/Kolkata',venue:'Private hall',enabled:false},
 {id:'third',title:'Muhurtham',date:'2028-02-15',time:'10:30',timeZone:'Asia/Kolkata',venue:'Courtyard',enabled:true},
 {id:'last',title:'Reception',date:'2028-02-16',time:'16:00',timeZone:'Asia/Kolkata',venue:'Garden',enabled:true},
];

async function editor(page:Page){
 await page.setViewportSize({width:320,height:800});
 const origin=new URL(test.info().project.use.baseURL!).origin;
 let releaseFirst!:()=>void;
 const gate = new Promise<void>(resolve=>{ releaseFirst=resolve; });
 const writes:{version:number;draft:Draft}[]=[];
 const unexpected:string[]=[];
 const id='owned-ceremony-reorder';
 let draft=normalizeInvitation({templateId:'naadu',title:'A private invitation',ceremonies:seed}) as Draft;
 let version=1,previewRequests=0;
 await page.context().route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin){unexpected.push(url.href);return route.abort();}
  if(url.pathname==='/preview/'+id+'/'){
   previewRequests++;
   return route.fulfill({status:200,contentType:'text/html',body:renderInvitationHtml(draft,{preview:true})});
  }
  if(!url.pathname.startsWith('/api/'))return route.continue();
  const req=route.request(),p=new URL(req.url()).pathname;
  const out=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(p==='/api/auth/capabilities')return out({password:true,google:false});
  if(p==='/api/auth/get-session')return out({user:{id:'fixture-owner',email:'editor@example.invalid',emailVerified:true},session:{}});
  if(p==='/api/templates')return out({templates:[{id:'naadu',name:'Naadu'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return out({invitations:[{id,title:draft.title,templateId:draft.templateId,version}]});
  if(p.endsWith('/previews'))return out({previews:[]});
  if(p.endsWith('/publication'))return out({state:'not-published',entitled:false});
  if(p.endsWith('/orders'))return out({order:null});
  if(p!=='/api/invitations/'+id)return out({error:'not_found'},404);
  if(req.method()==='PUT'){
    const data=req.postDataJSON();
    writes.push(data);
    if(writes.length===1)await gate;
    if(data.version!==version)return out({error:'version_conflict',version,draft},409);
    draft=normalizeInvitation(data.draft,{templateId:'naadu'}) as Draft;
    version++;
  }
  return out({id,version,draft});
 });
 await page.goto('/app/?invitation='+id);
 await expect(page.getByRole('heading',{name:'Ceremonies',exact:true})).toBeVisible();
 return {read:()=>structuredClone(draft),writes,unexpected,releaseFirst,previewRequests:()=>previewRequests};
}
const ceremony=(page:Page,id:string)=>page.locator('#owner-ceremony-list [data-ceremony="'+id+'"]');

test('in-flight reorder keeps typed venue, focus and ID through the second acknowledged autosave',async({page})=>{
 const api=await editor(page);
 const item=ceremony(page,'hidden');
 const down=item.getByRole('button',{name:/^Move down ceremony/});
 const venue=item.getByRole('textbox',{name:'Ceremony 3 venue',exact:true});
 await down.focus();
 await page.keyboard.press('Enter');
 await expect(down).toBeFocused();
 await expect.poll(()=>api.writes.length).toBe(1);
 expect(api.writes[0].version).toBe(1);
 expect(api.writes[0].draft.ceremonies.map(row=>row.id)).toEqual(['first','third','hidden','last']);
 expect(api.writes[0].draft.ceremonies[2]).toEqual(seed[1]);
 const newest='ಮಲೆನಾಡು · Private new hall';
 await venue.fill(newest);
 await page.keyboard.press('Tab');
 const show=item.getByRole('checkbox',{name:'Show ceremony 3',exact:true});
 await expect(show).toBeFocused();
 await venue.focus();
 await expect(venue).toBeFocused();
 // Let the venue autosave timer run while the reorder response stays held.
 await page.waitForTimeout(750);
 expect(api.writes).toHaveLength(1);
 expect(api.read().ceremonies).toEqual(seed);
 api.releaseFirst();
 await expect.poll(()=>api.writes.length).toBe(2);
 await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(venue).toBeFocused();
 await expect(venue).toHaveValue(newest);
 expect(api.writes.map(write=>write.version)).toEqual([1,2]);
 expect(api.read().ceremonies).toEqual([seed[0],seed[2],{...seed[1],venue:newest},seed[3]]);
 expect(renderInvitationHtml(api.read(),{preview:true})).not.toContain('Private new hall');
 await page.reload();
 await expect(venue).toHaveValue(newest);
 await expect(show).not.toBeChecked();
 expect(api.writes).toHaveLength(2);
 expect(api.unexpected).toEqual([]);
});
test('closing the pending private preview tab does not navigate away from the owner editor',async({page})=>{
 const api=await editor(page);
 const ownerUrl=page.url();
 const newTitle='Latest title for private preview';
 const title=page.locator('#draft-form [name="title"]');
 await title.fill(newTitle);
 const popup=page.waitForEvent('popup');
 await page.getByRole('link',{name:'Open private preview',exact:true}).click();
 const pending=await popup;
 await expect.poll(()=>api.writes.length).toBe(1);
 expect(pending.url()).toBe('about:blank');
 await pending.close();
 api.releaseFirst();
 await expect.poll(()=>api.read().title).toBe(newTitle);
 await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(page).toHaveURL(ownerUrl);
 await expect(title).toHaveValue(newTitle);
 expect(api.previewRequests()).toBe(0);
 expect(api.writes).toHaveLength(1);
 expect(api.unexpected).toEqual([]);
});
test('an open private preview waits for the private draft save and keeps the editor open',async({page})=>{
 const api=await editor(page);
 const ownerUrl=page.url();
 const title='Saved title across owner preview tabs';
 await page.locator('#draft-form [name="title"]').fill(title);
 const popup=page.waitForEvent('popup');
 await page.getByRole('link',{name:'Open private preview',exact:true}).click();
 const pending=await popup;
 await expect.poll(()=>api.writes.length).toBe(1);
 expect(pending.url()).toBe('about:blank');
 expect(api.previewRequests()).toBe(0);
 api.releaseFirst();
 await expect(pending).toHaveURL(/\/preview\/owned-ceremony-reorder\/$/);
 await expect(pending.locator('body')).toContainText(title);
 await expect(page.locator('#save-state')).toHaveText('Saved');
 await expect(page).toHaveURL(ownerUrl);
 expect(api.previewRequests()).toBe(1);
 expect(api.writes).toHaveLength(1);
 expect(api.unexpected).toEqual([]);
});

test('a blocked private preview popup falls back to the same tab after saving',async({page})=>{
 const api=await editor(page);
 const ownerUrl=page.url();
 await page.evaluate(()=>{window.open=()=>null;});
 const title='After popup blocker fallback';
 await page.locator('#draft-form [name="title"]').fill(title);
 await page.getByRole('link',{name:'Open private preview',exact:true}).click();
 await expect.poll(()=>api.writes.length).toBe(1);
 await expect(page).toHaveURL(ownerUrl);
 expect(api.previewRequests()).toBe(0);
 api.releaseFirst();
 await expect(page).toHaveURL(/\/preview\/owned-ceremony-reorder\/$/);
 await expect(page.locator('body')).toContainText(title);
 expect(api.previewRequests()).toBe(1);
 expect(api.writes).toHaveLength(1);
 expect(api.unexpected).toEqual([]);
});
