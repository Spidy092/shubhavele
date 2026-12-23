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
 const id='owned-ceremony-reorder';
 let draft=normalizeInvitation({templateId:'naadu',title:'A private invitation',ceremonies:seed}) as Draft;
 let version=1;
 await page.route('**/api/**',async route=>{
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
    if(data.version!==version)return out({error:'version_conflict',version,draft},409);
    draft=normalizeInvitation(data.draft,{templateId:'naadu'}) as Draft;
    version++;
  }
  return out({id,version,draft});
 });
 await page.goto('/app/?invitation='+id);
 await expect(page.getByRole('heading',{name:'Ceremonies',exact:true})).toBeVisible();
 return {read:()=>structuredClone(draft),save:async()=>{
    await page.getByRole('button',{name:'Save ceremony changes',exact:true}).click();
    await expect(page.locator('#save-state')).toHaveText('Saved');
 }};
}
const ceremony=(page:Page,id:string)=>page.locator('#owner-ceremony-list [data-ceremony="'+id+'"]');

test('repeated Enter keeps the moved ceremony action and preserves hidden visibility',async({page})=>{
 const api=await editor(page);
 const item=ceremony(page,'hidden');
 const down=item.getByRole('button',{name:/^Move down ceremony/});
 const up=item.getByRole('button',{name:/^Move up ceremony/});
 await down.focus();
 await page.keyboard.press('Enter');
 await expect(down).toBeFocused();
 await expect(page.locator('#owner-ceremony-move-status')).toContainText('position 3 of 4');
 await page.keyboard.press('Enter');
 await expect(up).toBeFocused();
 await expect(page.locator('#owner-ceremony-move-status')).toContainText('position 4 of 4');
 await api.save();
 expect(api.read().ceremonies.map(item=>item.id)).toEqual(['first','third','last','hidden']);
 expect(api.read().ceremonies[3]).toEqual(seed[1]);
 expect(renderInvitationHtml(api.read(),{preview:true})).not.toContain('Private hall');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('touch moves a ceremony and keeps its fields attached to the same row',async({page})=>{
 const api=await editor(page);
 const item=ceremony(page,'hidden');
 await item.getByRole('button',{name:/^Move up ceremony/}).tap();
 await expect(item.getByRole('button',{name:'Move up ceremony 1',exact:true})).toBeDisabled();
 await expect(page.locator('#owner-ceremony-move-status')).toContainText('position 1 of 4');
 await expect(item.getByRole('checkbox',{name:'Show ceremony 1',exact:true})).not.toBeChecked();
 await api.save();
 expect(api.read().ceremonies.map(item=>item.id)).toEqual(['hidden','first','third','last']);
 expect(api.read().ceremonies[0]).toEqual(seed[1]);
});
