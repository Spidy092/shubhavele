import {expect,test} from '@playwright/test';
test('ordinary Naadu guest photo picker rejects incomplete JPEGs without losing an existing preview or draft',async({page})=>{
 await page.setViewportSize({width:390,height:844});const mutations:string[]=[],outside:string[]=[];
 await page.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.protocol==='blob:'||u.protocol==='data:'||u.protocol==='about:')return r.continue();if(u.hostname!=='127.0.0.1'){outside.push(u.origin);return r.abort()}
 if(!u.pathname.startsWith('/api/'))return r.continue();
 if(req.method()!=='GET')mutations.push(req.method()+' '+u.pathname);
 if(u.pathname==='/api/auth/capabilities')return r.fulfill({json:{google:false,password:true}});
 if(u.pathname==='/api/auth/get-session')return r.fulfill({json:null});
 if(u.pathname==='/api/templates')return r.fulfill({json:{templates:[{id:'naadu',name:'Naadu'}]}});
 return r.fulfill({status:404,json:{error:'not_found'}});
 });
 await page.goto('/app/?template=naadu');await expect(page.locator('#guest-workspace')).toBeVisible();await expect(page.locator('#guest-local-photos')).toBeVisible();
 await page.locator('#guest-title').fill('Fictional local draft');await expect(page.locator('#guest-save-status')).toHaveText('Saved on this device');
 const before=await page.evaluate(()=>localStorage.getItem('shubhavele:guest:naadu:v1'));
 const jpeg=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=96;c.height=64;const x=c.getContext('2d')!;const data=x.createImageData(96,64);for(let p=0;p<data.data.length;p+=4){const i=p/4;data.data[p]=(i*47)%256;data.data[p+1]=(i*13)%256;data.data[p+2]=(i*73)%256;data.data[p+3]=255}x.putImageData(data,0,0);return c.toDataURL('image/jpeg',.85).split(',')[1]}),'base64');
 expect([...jpeg.subarray(-2)]).toEqual([255,217]);
 const picker=page.locator('#guest-local-photo-files'),imgs=page.locator('#guest-local-photo-list img'),status=page.locator('#guest-local-photo-status');
 const file=(name:string,buffer:Buffer)=>({name,mimeType:'image/jpeg',buffer});
 await picker.setInputFiles(file('fixture.jpg',jpeg));await expect(imgs).toHaveCount(1);await expect.poll(()=>imgs.first().evaluate(e=>(e as HTMLImageElement).naturalWidth)).toBe(96);await expect(picker).toHaveValue('');
 const first=await imgs.first().getAttribute('src');
 for(const [name,broken] of [['missing-eoi.jpg',jpeg.subarray(0,-2)],['truncated-scan.jpg',jpeg.subarray(0,Math.floor(jpeg.length*.85))]] as const){
   await picker.setInputFiles(file(name,broken));await expect(status).toHaveText('Could not preview that selection. Choose still JPEG, PNG or WebP sample photos.');
   await expect(imgs).toHaveCount(1);await expect(imgs.first()).toHaveAttribute('src',first!);await expect(picker).toHaveValue('');await expect(page.locator('#guest-discard-photos')).toBeEnabled();
   expect(await page.evaluate(()=>localStorage.getItem('shubhavele:guest:naadu:v1'))).toBe(before);
 }
 await page.locator('#guest-open-preview').click();await expect(page.frameLocator('#guest-preview').locator('h1')).toHaveText('Fictional local draft');await expect(page.frameLocator('#guest-preview').locator('img[src^="blob:"]')).toHaveCount(0);expect(mutations).toEqual([]);expect(outside).toEqual([]);
});

