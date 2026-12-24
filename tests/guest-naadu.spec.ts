import {expect,test,type Route} from '@playwright/test';
test('Naadu can edit and preview before sign-in; reload and claim retry preserve the exact private draft',async({page})=>{
 test.setTimeout(45000);await page.setViewportSize({width:320,height:780});
 const a={id:'owner-a',email:'a@example.test',emailVerified:true}, b={id:'owner-b',email:'b@example.test',emailVerified:true};
 const path='/api/invitations/claim-local', id='9ccc4a33-1285-46d7-b5d6-cc1ccc501234';
 let session:typeof a|null=null, desired={...a,emailVerified:false}, saved:any;
 const mutations:{p:string,d:any}[]=[];
 let release!:()=>void;const defer=new Promise<void>(resolve=>release=resolve);
 const send=(r:Route,data:unknown,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url()),p=url.pathname;
  if(url.hostname!=='127.0.0.1'&&url.protocol!=='about:'&&!(url.protocol==='blob:'&&url.pathname.startsWith('http://127.0.0.1:')))return r.abort();
  if(!p.startsWith('/api/'))return r.continue();
  if(req.method()!=='GET'&&!p.startsWith('/api/auth/'))mutations.push({p,d:req.postDataJSON()});
  if(p==='/api/auth/capabilities')return send(r,{google:false,password:true});
  if(p==='/api/auth/get-session')return send(r,session?{user:session,session:{}}:null);
  if(p==='/api/auth/sign-in/email'){session=desired;return send(r,{user:session});}
  if(p==='/api/auth/sign-out'){session=null;return send(r,{success:true});}
  if(p==='/api/templates')return send(r,{templates:[{id:'naadu',name:'Naadu'}]});
  if(p===path){
   if(!session?.emailVerified||session.id!==a.id)return send(r,{error:'mismatch'},409);
   if(!saved){saved={id,templateId:'naadu',version:1,draft:req.postDataJSON().draft};await defer;return send(r,{error:'response_lost'},503);}
   return send(r,saved);
  }
  if(p==='/api/invitations')return send(r,{invitations:saved&&session?.id===a.id?[saved]:[]});
  if(p==='/api/invitations/'+id&&req.method()==='PUT'&&session?.id===a.id){
   const put=req.postDataJSON();
   if(put.version!==saved.version)return send(r,{error:'version_conflict',...saved},409);
   saved={...saved,version:saved.version+1,draft:put.draft};return send(r,saved);
  }
  if(p==='/api/invitations/'+id&&session?.id===a.id)return send(r,saved);
  if(p.endsWith('/previews'))return send(r,{previews:[]});
  if(p.endsWith('/publication'))return send(r,{state:'not-published',entitled:false,url:null,pending:null});
  return send(r,{error:'not_found'},404);
 });
 const title=page.locator('#guest-title'), names=page.locator('#guest-celebrants'), claim=page.locator('#guest-claim'), signOut=page.locator('#sign-out');
 const count=(n:number)=>expect.poll(()=>mutations.length).toBe(n);
 const sampleImages=page.locator('#guest-local-photo-list img'), sampleFiles=page.locator('#guest-local-photo-files');
 const textDraft=()=>page.evaluate(()=>localStorage.getItem('shubhavele:guest:naadu:v1'));
 async function addLocalImages(){
  const fixtures=await page.evaluate(()=>['image/jpeg','image/png'].map(type=>{
   const c=document.createElement('canvas');c.width=3;c.height=2;
   const ctx=c.getContext('2d')!;ctx.fillStyle='#245db5';ctx.fillRect(0,0,3,2);
   return {type,data:c.toDataURL(type).split(',')[1]};
  }));
  await sampleFiles.setInputFiles(fixtures.map(({type,data})=>({
   name:'synthetic-naadu-image.'+(type==='image/jpeg'?'jpg':'png'),mimeType:type,buffer:Buffer.from(data,'base64')
  })));
  await expect(sampleImages).toHaveCount(2);
  await expect.poll(()=>sampleImages.evaluateAll(images=>images.every(element=>{
   const img=element as HTMLImageElement;
   return img.complete&&img.naturalWidth===3&&img.naturalHeight===2&&img.src.startsWith('blob:');
  }))).toBe(true);
  await expect(sampleFiles).toHaveValue('');
 }
 async function login(user:typeof a){
  desired=user;await page.locator('#guest-sign-in').click();
  await page.getByLabel('Email',{exact:true}).fill(user.email);
  await page.getByLabel('Password',{exact:true}).fill('fictional-password-only');
  await page.locator('#auth-submit').click();await expect(signOut).toBeVisible();
 }
 async function logout(){await signOut.click();await expect(signOut).toBeHidden();}
 try{
  await page.goto('/app/?template=naadu');
  await expect(page.locator('#guest-workspace')).toBeVisible();await expect(page.locator('#auth')).toBeHidden();
  await title.fill('Evening under the banyan');await names.fill('ಮೀರಾ ಮತ್ತು ಕಿರಣ್');
  await page.locator('#guest-add-section').click();
  await page.getByLabel('Section 1 title',{exact:true}).fill('Private rehearsal');
  await page.getByRole('button',{name:'Duplicate section 1',exact:true}).press('Enter');
  const copy=page.getByLabel('Section 2 title',{exact:true});
  await expect(copy).toHaveValue('Private rehearsal');
  await expect(page.getByRole('checkbox',{name:'Show section 2'})).not.toBeChecked();
  await copy.fill('Hidden independent copy');
  await page.getByRole('button',{name:'Remove section 2',exact:true}).click();
  await expect(copy).toHaveCount(0);
  await page.getByRole('checkbox',{name:'Show section 1'}).uncheck();
  await page.locator('#guest-undo-section').press('Enter');
  await expect(copy).toBeFocused();
  await expect(copy).toHaveValue('Hidden independent copy');
  await expect(page.getByLabel('Section 1 title',{exact:true})).toHaveValue('Private rehearsal');
  await expect(page.getByRole('checkbox',{name:'Show section 1'})).not.toBeChecked();
  await page.locator('#guest-add-ceremony').click();
  await page.getByLabel('Ceremony 1 name',{exact:true}).fill('Fictional welcome');
  await page.getByLabel('Ceremony 1 date',{exact:true}).fill('2028-02-14');
  await page.getByLabel('Ceremony 1 time zone',{exact:true}).fill('Asia/Kolkata');
  await page.getByLabel('Ceremony 1 time',{exact:true}).fill('17:30');
  await page.locator('#guest-add-ceremony').click();
  await page.getByLabel('Ceremony 2 name',{exact:true}).fill('Hidden family celebration');
  await page.getByRole('button',{name:'Move up ceremony 2',exact:true}).click();
  await page.getByRole('checkbox',{name:'Show ceremony 1',exact:true}).uncheck();
  await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device');
  await expect.poll(async()=>JSON.parse(await textDraft()||'null')?.draft?.ceremonies?.[0]?.enabled).toBe(false);
  const beforePhotos=await textDraft();
  await addLocalImages();expect(await textDraft()).toBe(beforePhotos);await count(0);
  await page.locator('#guest-discard-photos').click();await expect(sampleImages).toHaveCount(0);
  await expect(page.locator('#guest-local-photo-status')).toHaveText('Sample photos discarded.');
  await addLocalImages();
  await page.locator('#guest-open-preview').click();
  const frame=page.frameLocator('#guest-preview');await expect(frame.getByRole('heading',{level:1})).toHaveText('Evening under the banyan');
  await expect(frame.getByText('Hidden independent copy')).toHaveCount(0);
  await expect(frame.getByText('Private rehearsal')).toHaveCount(0);
  await expect(frame.getByRole('heading',{name:'Fictional welcome'})).toBeVisible();
  await expect(frame.getByText('Asia/Kolkata')).toBeVisible();
  await expect(frame.getByText('Hidden family celebration')).toHaveCount(0);
  await expect(frame.locator('img[src^="blob:"]')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await count(0);await page.reload();await expect(title).toHaveValue('Evening under the banyan');await expect(names).toHaveValue('ಮೀರಾ ಮತ್ತು ಕಿರಣ್');
  await expect(page.getByLabel('Ceremony 1 name',{exact:true})).toHaveValue('Hidden family celebration');
  await expect(page.getByRole('checkbox',{name:'Show ceremony 1',exact:true})).not.toBeChecked();
  await expect(sampleImages).toHaveCount(0);await addLocalImages();
  await login({...a,emailVerified:false});await expect(sampleImages).toHaveCount(0);
  await expect(page.locator('#guest-local-photos')).toBeHidden();await expect(claim).toBeHidden();await count(0);
  await logout();await login(a);await expect(claim).toBeEnabled();await count(0);
  await claim.evaluate(node=>{(node as HTMLButtonElement).click();(node as HTMLButtonElement).click();});
  await count(1);await expect(claim).toBeDisabled();release();
  await expect(page.locator('#guest-error')).toContainText('still on this device');await expect(title).toHaveValue('Evening under the banyan');
  await logout();await login(b);await expect(claim).toBeHidden();await expect(title).toHaveValue('');await count(1);
  await logout();await login(a);await expect(claim).toBeEnabled();await count(1);
  await claim.click();await expect(page.locator('#guest-saved-link')).toBeVisible();await count(2);
  const [original,duplicate]=mutations[0].d.draft.sections;
  expect(duplicate.id).not.toBe(original.id);
  expect(duplicate).toMatchObject({enabled:false,title:'Hidden independent copy'});
  expect(mutations.map(x=>x.p)).toEqual([path,path]);expect(mutations[0].d).toEqual(mutations[1].d);
  expect(JSON.stringify(mutations[0].d)).not.toMatch(/blob:|data:image|synthetic-naadu-image/);
  await page.locator('#guest-saved-link').click();
  await expect(page.getByLabel('Invitation title',{exact:true})).toHaveValue('Evening under the banyan');
  const editor=page.locator('#owner-ceremony-panel');
  await expect(editor).toBeVisible();
  const rowIds=()=>editor.locator('[data-ceremony]').evaluateAll(rows=>rows.map(row=>row.getAttribute('data-ceremony')));
  const claimed=await rowIds();expect(claimed).toHaveLength(2);
  const save=()=>editor.getByRole('button',{name:'Save ceremony changes'}).click();
  await editor.getByRole('button',{name:'Move up ceremony 2',exact:true}).click();
  await expect(editor.getByLabel('Ceremony 1 name',{exact:true})).toHaveValue('Fictional welcome');
  await save();await expect.poll(()=>saved.draft.ceremonies.map((c:any)=>c.id)).toEqual([...claimed].reverse());
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await editor.getByLabel('Ceremony 1 name',{exact:true}).fill('ಸ್ವಾಗತ · Revised welcome');
  await editor.getByLabel('Ceremony 1 venue',{exact:true}).fill('Fictional courtyard');
  await save();await expect.poll(()=>saved.draft.ceremonies[0].title).toBe('ಸ್ವಾಗತ · Revised welcome');
  await expect(page.locator('#save-state')).toHaveText('Saved');
  await page.reload();
  await expect(editor.getByLabel('Ceremony 1 venue',{exact:true})).toHaveValue('Fictional courtyard');
  await expect(editor.getByRole('checkbox',{name:'Show ceremony 2',exact:true})).not.toBeChecked();
  expect(await rowIds()).toEqual([...claimed].reverse());
 }finally{release();}
});
