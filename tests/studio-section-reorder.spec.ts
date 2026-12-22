import {expect,test} from '@playwright/test';

test('keyboard section moves keep the same card in focus, report position and save order',async({page})=>{
 await page.setViewportSize({width:320,height:800});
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
 const down=card.locator('[data-action="section-down"]');
 const up=card.locator('[data-action="section-up"]');
 const controls=page.locator('#section-list > [data-section]');
 async function order(){
  return controls.evaluateAll(nodes=>nodes.map(x=>(x as HTMLElement).dataset.section));
 }
 await down.focus();
 await page.keyboard.press('Enter');
 expect(await order()).toEqual(['first','third','move','fourth']);
 await expect(down).toBeFocused();
 await expect(down).toHaveAccessibleName('Move down section 3');
 await expect(page.locator('#section-move-status')).toHaveText('Section moved to position 3 of 4.');

 // No extra tab navigation between repeats. The hard end has no valid "down".
 await page.keyboard.press('Enter');
 expect(await order()).toEqual(['first','third','fourth','move']);
 await expect(down).toBeDisabled();
 await expect(up).toBeFocused();
 await expect(up).toHaveAccessibleName('Move up section 4');
 await expect(page.locator('#section-move-status')).toHaveText('Section moved to position 4 of 4.');
 await page.keyboard.press('Enter');
 expect(await order()).toEqual(['first','third','move','fourth']);
 await expect(up).toBeFocused();
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await expect(page.locator('#save-state')).toHaveText('Saved');
 expect(draft.sections.map(x=>x.id)).toEqual(['first','third','move','fourth']);
 expect(draft.sections[2]).toEqual(section('move','Movable note',false));
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
