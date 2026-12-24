import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';
import {deskPage} from '../desk.mjs';
const base='/api/studios/studio-1/galleries/gallery-1',assetId='sha256:'+'a'.repeat(64);
const approvedItem={assetId,fileName:'original.jpg',ceremony:'Mehendi'};
const laterItem={assetId,fileName:'renamed.jpg',ceremony:'Reception'};
const approval={version:7,assetIds:[assetId],approvedAt:'2026-12-22T11:00:00.000Z'};
async function scene(exact,{switchStudio=false, accountChanged=false}={}){
 const js=await deskPage(new Request('https://desk.invalid/desk/client.js'),'/desk/client.js').text();
 const nodes=new Map(), downloads=[], requests=[];
 class Option{constructor(name,value){this.name=name;this.value=value;}}
 function node(id){
  if(!nodes.has(id))nodes.set(id,{children:[],value:'',hidden:true,disabled:true,inert:false,
   replaceChildren(){this.children=[];this.value='';},
   append(...x){for(const option of x){if(!this.children.length&&option instanceof Option)this.value=option.value;this.children.push(option);}}
  });return nodes.get(id);
 }
 let race=false,blob,expired=false,changed=false;
 const replies={
  '/api/session':{subject:'synthetic-user',studios:[{id:'studio-1',name:'Studio A'},{id:'studio-2',name:'Studio B'}]},
  '/api/studios/studio-1/clients':{clients:[{id:'client-1',name:'Fictional client'}]},
  '/api/studios/studio-1/projects':{projects:[{id:'project-1',name:'Fictional project',clientId:'client-1'}]},
  '/api/studios/studio-1/galleries':{galleries:[{id:'gallery-1',name:'Fictional gallery',projectId:'project-1'}]},
  [base+'/couple-approval']:{approval},[base+'/grants']:{grants:[]},
 };
 vm.runInNewContext(js,{Blob,Option,setTimeout(){},URL:{createObjectURL(x){blob=x;return 'blob:synthetic';},revokeObjectURL(){}},
  document:{getElementById:node,createElement(tag){return tag==='a'?{click(){downloads.push(this.download);}}:node(tag);}},
  async fetch(path,opts){
   requests.push([path,opts.method,opts.credentials,opts.cache]);
   if(path.startsWith('/api/studios/')){
    assert.equal(opts.headers['x-studio-context'],'synthetic-user');
    if(changed)return Response.json({error:'Account changed. Refresh access.'},{status:403});
   }
   if(path==='/api/session'&&expired)return Response.json({error:'Sign in again'},{status:401});
   if(path.startsWith('/api/studios/studio-2/'))return Response.json({error:'Studio unavailable'},{status:404});
   if(path===base+'/revisions/7')return exact;
   if(path===base)return Response.json({id:'gallery-1',projectId:'project-1',currentVersion:race?8:7,latestRevision:{version:race?8:7,items:[race?laterItem:approvedItem]}});
   assert.ok(Object.hasOwn(replies,path),path);return Response.json(replies[path]);
  },
 });
 for(let i=0;i<50&&node('workspace').inert;i++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(node('export').disabled,false);
 if(accountChanged){
  changed=true;
  await node('refresh').onclick();
  assert.equal(node('workspace').hidden,true);
  assert.equal(node('export').disabled,true);
  assert.equal(node('status').textContent,'Account changed. Refresh access.');
  return;
 }
 if(switchStudio){
  node('out').value='/review/synthetic-pass';node('outlabel').hidden=false;
  node('files').value='selected-original.png';node('ceremony').value='Mehendi';
  node('studio').value='studio-2';
  const switched=node('studio').onchange();
  assert.equal(node('studio-tools').hidden,true);
  assert.equal(node('client').value,'');assert.equal(node('out').value,'');assert.equal(node('files').value,'');
  await switched;
  assert.equal(node('status').textContent,'Studio unavailable');
  assert.equal(node('studio-tools').hidden,true);assert.equal(node('export').disabled,true);
  node('studio').value='studio-1';await node('studio').onchange();
  assert.equal(node('studio-tools').hidden,false);assert.equal(node('client').value,'client-1');
  expired=true;await node('reload-access').onclick();
  assert.equal(node('workspace').hidden,true);assert.equal(node('studio').value,'');
  assert.equal(node('status').textContent,'Sign in again');
  return;
 }
 race=true;requests.length=0;
 await node('export').onclick();
 return {result:blob?JSON.parse(await blob.text()):null,downloads,requests,status:node('status').textContent};
}
test('Desk uses exact approved v7 metadata even when the current gallery is v8',async()=>{
 const x=await scene(Response.json({version:7,items:[approvedItem]}));
 assert.deepEqual(x.result.records,[{...approvedItem,sourceSHA256:assetId.slice(7)}]);
 assert.deepEqual(x.downloads,['approved-gallery-v7.json']);
 assert.deepEqual(x.requests.filter(y=>y[0].includes('/revisions/')),[[base+'/revisions/7','GET','same-origin','no-store']]);
});
test('Desk does not download when the exact approved item is denied, missing, or the wrong revision',async()=>{
 for(const r of [Response.json({version:8,items:[laterItem]}),Response.json({version:7,items:[]}),Response.json({error:'Studio unavailable'},{status:404})]){
  const x=await scene(r);assert.equal(x.result,null);assert.deepEqual(x.downloads,[]);
 }
});

test('Desk clears the previous studio before a denied switch and clears access when the session ends',async()=>{
 await scene(null,{switchStudio:true});
});

test('Desk binds requests to the account used to open the workspace and clears it on account change',async()=>{
 await scene(null,{accountChanged:true});
});
