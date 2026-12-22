import {expect,test} from '@playwright/test';
import {normalizeInvitation} from '../workers/shared/invitations.mjs';

test('Add section stays beneath the pointer when the previous section loses focus',async({page})=>{
 const id='focused-pointer-fixture',path='/api/invitations/'+id;
 const origin=new URL(test.info().project.use.baseURL!).origin;
 const unexpected:string[]=[];
 let draft=normalizeInvitation({templateId:'classic-ivory',title:'Private fixture',sections:[
  {id:'first-text',type:'text',title:'First section',text:'Saved owner content',enabled:true},
 ]}),version=1,writes=0;
 await page.context().route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;
  const send=(data:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(url.origin!==origin){unexpected.push(url.origin);return route.abort();}
  if(!p.startsWith('/api/'))return route.continue();
  if(p==='/api/auth/capabilities')return send({password:true,google:false});
  if(p==='/api/auth/get-session')return send({user:{id:'owner-fixture',email:'owner@example.invalid',emailVerified:true}});
  if(p==='/api/templates')return send({templates:[{id:'classic-ivory',name:'Classic Ivory'}]});
  if(p==='/api/invitations')return send({invitations:[{id,version,draft}]});
  if(p===path+'/previews')return send({previews:[]});
  if(p===path+'/orders')return send({order:null});
  if(p===path+'/publication')return send({state:'not-published',entitled:false});
  if(p===path&&req.method()==='PUT'){
   const data=req.postDataJSON();
   if(data.version!==version)return send({error:'version_conflict',version,draft},409);
   draft=normalizeInvitation(data.draft,{templateId:'classic-ivory'});version++;writes++;
   return send({id,version,draft});
  }
  if(p===path&&req.method()==='GET')return send({id,version,draft});
  unexpected.push(req.method()+' '+p);return send({error:'not_found'},404);
 });
 await page.goto('/app/?invitation='+id);
 await expect(page.getByRole('heading',{name:'Edit invitation'})).toBeVisible({timeout:12000});
 const rows=page.locator('#section-list > [data-section]');
 const old=rows.first();
 const status=old.locator('[data-section-save-state]');
 const add=page.getByRole('button',{name:'Add section',exact:true});
 await expect(rows).toHaveCount(1);
 await page.locator('#add-section [name="type"]').selectOption('gallery');
 await old.locator('[data-field="text"]').focus();
 await expect(status).toBeVisible();
 await add.scrollIntoViewIfNeeded();
 await add.evaluate(control=>{
  const r=control.getBoundingClientRect();
  scrollBy({top:r.y+r.height/2-(innerHeight-24),behavior:'instant'});
 });
 const box=(await add.boundingBox())!;
 const x=box.x+box.width/2,y=box.y+box.height/2;
 const oldScroll=await page.evaluate(()=>scrollY);
 await page.evaluate(()=>{
  const add=document.querySelector('#add-section button')!;
  const data:{type:string;target:string;wasAdd:boolean;top:number;y:number}[]=[];
  for(const type of ['pointerdown','pointerup','click']){
   document.addEventListener(type,event=>{
    const e=event as MouseEvent;
    if(e.target instanceof Element)data.push({type,target:e.target.tagName,wasAdd:e.target===add,top:add.getBoundingClientRect().top,y:e.clientY});
   },{capture:true,once:true});
  }
  (globalThis as typeof globalThis&{pointerEvidence:typeof data}).pointerEvidence=data;
 });
 await page.mouse.move(x,y);
 await page.mouse.down();
 const during=(await add.boundingBox())!;
 await page.waitForTimeout(150);
 await page.mouse.up();
 const events=await page.evaluate(()=>(globalThis as typeof globalThis&{pointerEvidence:unknown}).pointerEvidence);
 console.log(JSON.stringify({box,during,scrollY:oldScroll,events}));
 expect(during.y).toBeCloseTo(box.y,0);
 expect(events).toMatchObject([{type:'pointerdown',wasAdd:true},{type:'pointerup',wasAdd:true},{type:'click',wasAdd:true}]);
 await expect(rows).toHaveCount(2);
 await expect(rows.last().locator('[data-field="title"]')).toBeFocused();
 await expect(page.locator('#save-state')).toHaveText('Saved');
 expect(draft.sections.map(section=>section.type)).toEqual(['text','gallery']);
 expect(draft.sections[0]).toMatchObject({id:'first-text',text:'Saved owner content'});
 expect(writes).toBe(1);

 // Pointer cancel and loss of window focus release the one temporary footprint without a click.
 const actions=old.locator('.studio-actions');
 const inlineHeight=()=>actions.evaluate(node=>(node as HTMLElement).style.minHeight);
 for(const reason of ['pointercancel','blur']){
  await old.locator('[data-field="text"]').focus();
  expect(await inlineHeight()).toBe('');
  await add.dispatchEvent('pointerdown',{pointerId:73,isPrimary:true,button:0,pointerType:'touch',bubbles:true});
  expect(await inlineHeight()).toMatch(/px$/);
  if(reason==='pointercancel')await add.dispatchEvent('pointercancel',{pointerId:73,isPrimary:true,pointerType:'touch',bubbles:true});
  else await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  expect(await inlineHeight()).toBe('');
 }
 await expect(rows).toHaveCount(2);
 expect(writes).toBe(1);
 expect(unexpected).toEqual([]);
});
