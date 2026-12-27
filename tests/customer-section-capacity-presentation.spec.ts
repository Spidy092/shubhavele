import {expect,test} from '@playwright/test';

// Compiled ordinary Customer app; intercepted same-owner fictional read-only records.
// Canonical section cap is 32; neither a mutation nor a backend grant is exercised.
const origin='http://127.0.0.1:4322';
const owner={id:'fictional-capacity-owner',email:'capacity@example.invalid',emailVerified:true};
const cap=32;
const section=(i:number,type:string)=>({id:'section-'+(i+1),type,enabled:true,title:'Fictional section '+(i+1),text:'Fictional wording '+(i+1),imageAssetId:'',imageAlt:'',images:[]});
const invitation=(id:string,title:string,count:number,type:string)=>({id,version:2,draft:{templateId:'classic-ivory',title,celebrants:'Fictional names',description:'Fictional text only',eventDate:'',eventTime:'',venue:'',address:'',mapUrl:'',coverImageAssetId:'',coverImageAlt:'',ceremonies:[],sections:Array.from({length:count},(_,i)=>section(i,type))}});
const noncopy=invitation('00000000-0000-4000-8000-000000000001','Fictional full schedule draft',cap,'schedule');
const copy=invitation('00000000-0000-4000-8000-000000000002','Fictional full text draft',cap,'text');
const smaller=invitation('00000000-0000-4000-8000-000000000003','Fictional smaller draft',cap-1,'text');
const records=[noncopy,copy,smaller];

test.use({serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Kolkata',viewport:{width:390,height:844}});
test('The section cap is explained next to Add even for noncopyable sections, and selection restores the existing states',async({page})=>{
 test.setTimeout(90_000);
 const unexpected:string[]=[],errors:string[]=[],details:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;
  const reply=(value:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  if(url.origin!==origin){unexpected.push('outside '+url.origin);return route.abort();}
  if(req.method()!=='GET'){unexpected.push(req.method()+' '+p);return route.abort();}
  if(p.startsWith('/preview/')||p.startsWith('/i/')||/\/(?:uploads|media|assets|scene-assets|qr)(?:\/|$)/.test(p)&&p.startsWith('/api/')){unexpected.push('GET '+p);return route.abort();}
  if(['image','media'].includes(req.resourceType())||['/brand/','/art/','/audio/','/music/'].some(prefix=>p.startsWith(prefix)))return route.abort();
  if(!p.startsWith('/api/'))return route.continue();
  if(p==='/api/auth/get-session')return reply({user:owner});
  if(p==='/api/auth/capabilities')return reply({password:true,google:false});
  if(p==='/api/auth/operator-capabilities'||p==='/api/save-date/capabilities')return reply({},404);
  if(p==='/api/templates')return reply({templates:[{id:'classic-ivory',name:'Classic Ivory'}],checkoutEnabled:false,sharedPreviewsEnabled:false});
  if(p==='/api/invitations')return reply({ownerId:owner.id,invitations:records,pageCursor:null,nextCursor:null});
  for(const record of records){
   const base='/api/invitations/'+record.id;
   if(p===base){details.push(record.id);return reply(record);}
   if(p===base+'/orders')return reply({order:null});
   if(p===base+'/publication')return reply({state:'not-published',entitled:false,publicId:null,publicPath:null,url:null,liveGeneration:0,pending:null});
   if(p===base+'/previews')return reply({previews:[]});
  }
  unexpected.push('GET '+p);return reply({},404);
 });
 const add=page.locator('#add-section button[type="submit"]'),chooser=page.locator('#add-section select'),note=page.locator('#section-copy-limit'),cards=page.locator('#section-list > [data-section]'),duplicate=page.locator('#section-list [data-action="section-duplicate"]');
 const select=async(record:typeof noncopy)=>{
  await page.getByRole('button',{name:record.draft.title,exact:true}).press('Enter');
  await expect(page.locator('#draft-form [name="title"]')).toHaveValue(record.draft.title);
 };
 const read=async(record:typeof noncopy,atCap:boolean,copyable:boolean)=>{
  await expect(page.locator('#draft-form [name="title"]')).toHaveValue(record.draft.title);
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await expect(cards).toHaveCount(record.draft.sections.length);
  expect(await cards.evaluateAll(rows=>rows.map(row=>({id:(row as HTMLElement).dataset.section,title:(row.querySelector('[data-field="title"]') as HTMLInputElement).value,text:(row.querySelector('[data-field="text"]') as HTMLTextAreaElement).value})))).toEqual(record.draft.sections.map(row=>({id:row.id,title:row.title,text:row.text})));
  await expect(chooser.locator('option')).toHaveCount(9);
  if(atCap){
   await expect(note).toBeVisible();
   await expect(note).toContainText('32 sections');
   await expect(note).toContainText(/delet.*(?:add|adding|another)/i);
   await expect(add).toBeDisabled();
   await expect(add).toHaveAccessibleDescription(await note.innerText());
  }else{
   await expect(note).toBeHidden();
   await expect(add).toBeEnabled();
   await expect(add).toHaveAccessibleDescription('');
  }
  await expect(duplicate).toHaveCount(copyable?record.draft.sections.length:0);
  if(copyable)for(const button of await duplicate.all()){
   if(atCap){await expect(button).toBeDisabled();await expect(button).toHaveAccessibleDescription(await note.innerText());}
   else await expect(button).toBeEnabled();
  }
  await expect(page.locator('#studio-error')).toBeHidden();
  expect(unexpected).toEqual([]);expect(errors).toEqual([]);
 };
 await page.goto('/app/?invitation='+noncopy.id);
 await read(noncopy,true,false);
 await select(smaller);await read(smaller,false,true);
 await select(copy);await read(copy,true,true);
 await select(smaller);await read(smaller,false,true);
 await select(noncopy);await read(noncopy,true,false);
 expect(details).toEqual([noncopy.id,smaller.id,copy.id,smaller.id,noncopy.id]);
 expect(unexpected).toEqual([]);expect(errors).toEqual([]);
});
