const {test}=require('node:test'),{chromium}=require('playwright'),{assert,path,serve}=require('../qa/lib.cjs');
for(const locks of [true,false])test('different project saves are conserved after restart; Web Locks '+(locks?'available':'absent'),{timeout:45000},async()=>{
 const {server,url}=await serve(path.join(__dirname,'..'));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
  const c=await browser.newContext();if(!locks)await c.addInitScript(()=>Object.defineProperty(Navigator.prototype,'locks',{configurable:true,get:()=>undefined}));
  const p=await c.newPage(),q=await c.newPage();
  // Seed a real pre-migration list without executing Worktable initialization first.
  await p.goto(url+'/web/store.js');await p.evaluate(()=>{localStorage.setItem('shubhavele.photo.desk.v1:projects',JSON.stringify([{id:'old-A',title:'0'},{id:'old-B',title:'0'}]));localStorage.setItem('shubhavele.photo.desk.v1:clients',JSON.stringify([{id:'kept-client',name:'Fictional client'}]))});
  for(const tab of [p,q]){await tab.goto(url+'/web/#projects');await tab.getByRole('heading',{name:'Projects',exact:true}).waitFor()}
  const count=100;
  for(const result of await Promise.all([p,q].map((tab,i)=>tab.evaluate(async({id,count})=>{
   const s=await import('./store.js');let done=0,conflicts=0;
   for(let n=0;n<count;n++){const old=s.projects().find(p=>p.id===id);try{await s.updateProject({...old,title:String(Number(old.title)+1)},old);done++}catch(e){if(!e.message.includes('changed in another tab'))throw e;conflicts++}}
   return {done,conflicts};
  },{id:i?'old-B':'old-A',count})))){assert.equal(result.done,count);assert.equal(result.conflicts,0)}
  const fresh=await c.newPage();await fresh.goto(url+'/web/#projects');await fresh.getByRole('heading',{name:'Projects',exact:true}).waitFor();
  const actual=()=>fresh.evaluate(async()=>{const m=await import('./store.js');return [m.projects().map(p=>[p.id,p.title]),m.clients().map(c=>c.id)]});
  assert.deepEqual(await actual(),[[['old-A',String(count)],['old-B',String(count)]],['kept-client']]);
  // A post-commit cache error must not erase the committed edit or invite a blind retry.
  const msg=await fresh.evaluate(async()=>{const s=await import('./store.js'),old=s.projects()[0],orig=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,v){if(k.endsWith(':projects'))throw new DOMException('Synthetic quota','QuotaExceededError');return orig.call(this,k,v)};
   try{await s.updateProject({...old,title:'Committed despite cache failure'},old);return ''}catch(e){return e.message}finally{Storage.prototype.setItem=orig}});
  assert.match(msg,/saved in this browser.*reopen/i);
  await fresh.reload();await fresh.getByRole('heading',{name:'Projects',exact:true}).waitFor();
  assert.deepEqual(await actual(),[[['old-A','Committed despite cache failure'],['old-B',String(count)]],['kept-client']]);
 }finally{await browser?.close();await new Promise(ok=>server.close(ok))}
});
