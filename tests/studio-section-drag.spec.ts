import {expect,test} from '@playwright/test';

for (const width of [320,360,390,768,1440]) test('native pointer reorder preserves hidden content at '+width+'px',async({page})=>{
 await page.setViewportSize({width,height:1000});
 const id='accessible-reorder-fixture';
 const path='/api/invitations/'+id;
 const section=(id:string,title:string,enabled:boolean)=>({id,title,text:'Synthetic '+title,type:'text',enabled});
 let draft={templateId:'classic-ivory',title:'Keyboard reorder fixture',sections:[
  section('first','First',true),section('move','Movable note',false),section('third','Third',true),section('fourth','Fourth',true),
 ]};
 let version=1;
 await page.route('**/api/**',async route=>{
  const u=new URL(route.request().url()).pathname;
  const m=route.request().method();
  const out=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(u==='/api/templates')return out({templates:[{id:'classic-ivory',name:'Classic Ivory'}],sharedPreviewsEnabled:false,checkoutEnabled:false});
  if(u==='/api/auth/capabilities')return out({google:false,password:true});
  if(u==='/api/auth/get-session')return out({user:{id:'fixture-owner',email:'accessibility@example.invalid',emailVerified:true}});
  if(u==='/api/invitations')return out({invitations:[{id,version,draft}]});
  if(u===path&&m==='PUT'){
   const sent=route.request().postDataJSON();
   expect(sent.version).toBe(version);
   draft=structuredClone(sent.draft);version++;
   return out({id,version,draft});
  }
  if(u===path)return out({id,version,draft});
  if(u===path+'/previews')return out({previews:[]});
  if(u===path+'/orders')return out({order:null});
  if(u===path+'/publication')return out({state:'not-published',entitled:false});
  return out({error:'not_found'},404);
 });
 await page.goto('/app/?invitation='+id);
 await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible();
 const card=page.locator('[data-section="move"]');
 const up=card.locator('[data-action="section-up"]');
 const controls=page.locator('#section-list > [data-section]');
 async function order(){
  return controls.evaluateAll(nodes=>nodes.map(x=>(x as HTMLElement).dataset.section));
 }
 const grip=card.locator('[data-drag-section]');
 const dest=page.locator('[data-section="third"] strong').first();
 await grip.dragTo(dest);
 expect(await order()).toEqual(['first','third','move','fourth']);
 await expect(page.locator('#section-move-status')).toHaveText('Section moved to position 3 of 4.');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(page.locator('#save-state')).toHaveText('Saved');
 expect(draft.sections[2]).toEqual(section('move','Movable note',false));
 await page.reload();
 await expect(page.locator('[data-section="move"] [data-field="enabled"]')).not.toBeChecked();
 expect(await order()).toEqual(['first','third','move','fourth']);
 await up.focus(); await page.keyboard.press('Enter');
 expect(await order()).toEqual(['first','move','third','fourth']);
 const prev=await order();
 // Initiate the drag before scrolling toward the off-screen heading.
 await grip.evaluate(node=>node.scrollIntoView({block:"center",behavior:"instant"}));
 const box=await grip.boundingBox();
 if(!box)throw new Error('Drag handle missing');
 const x=box.x+box.width/2, y=box.y+box.height/2;
 await page.mouse.move(x,y);
 await page.mouse.down();
 await page.mouse.move(x,y-22,{steps:5});
 const outside=page.locator('#sections-title');
 await outside.evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
 const target=await outside.boundingBox();
 if(!target)throw new Error('Drop target missing');
 await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:8});
 await page.mouse.up();
 await expect(page.locator('#section-move-status')).toContainText('Order unchanged.');
 expect(await order()).toEqual(prev);
 await dest.evaluate(target=>{const dataTransfer=new DataTransfer();dataTransfer.setData('text/plain','move');target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer}));});
 expect(await order()).toEqual(prev);
 await grip.dragTo(grip);
 expect(await order()).toEqual(prev);
});
