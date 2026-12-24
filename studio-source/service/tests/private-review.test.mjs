import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
const base='https://photos.example.test', dig=(x)=>Buffer.from(x), place='photo-service', calls=[];
let mf,db,bucket;
before(async()=>{
 const modules=await Promise.all(['worker.mjs','review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async(path)=>({type:'ESModule',path,contents:await readFile(new URL('../'+path,import.meta.url),'utf8')})));
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:place,compatibilityDate:'2026-12-01',modules,d1Databases:['DB'],r2Buckets:['PROOFS'],bindings:{STUDIO_REVIEW_NOTES:'enabled',AUTH_ORIGIN:'https://accounts.example.test'},serviceBindings:{IDENTITY(request){
 assert.equal(request.url,'https://accounts.example.test/api/auth/get-session');assert.equal(request.method,'GET');assert.equal(request.headers.has('x-test-session'),false);
 const cookie=request.headers.get('cookie')||'',who=({team:'operator-id',a:'photographer-a',b:'photographer-b',personal:'fixture-personal-client',pending:'unconfirmed'})[cookie.slice(2)];
 return Response.json(who?{user:{id:who,emailVerified:who!=='unconfirmed'},session:{userId:who,expiresAt:new Date(Date.now()+3600000).toISOString()}}:null);
 }},outboundService:'no-egress'},{name:'no-egress',compatibilityDate:'2026-12-01',modules:true,script:"export default {fetch(r,e){return e.SINK.fetch(r)}}",serviceBindings:{SINK(r){calls.push(r.url);return new Response('No network',{status:502})}}}]}));
 db=await mf.getD1Database('DB',place);bucket=await mf.getR2Bucket('PROOFS',place);
 for(const file of ['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql','../proposed/0008_review_notes.sql']){if(file==='0003_owner_activation.sql')for(const [id,active] of [['legacy-active',1],['legacy-revoked',0]]){
   await db.prepare('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)').bind(id,id,id,'photographer-b','operator-id','fixture').run();
   await db.prepare('INSERT INTO photo_studio_memberships VALUES(?,?,?,?,?)').bind(id,'photographer-b',active,'operator-id','fixture').run();
 }const sql=await readFile(new URL('../migrations/'+file,import.meta.url),'utf8');const stmts=sql.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean);await db.batch(stmts.map(q=>db.prepare(q)))}
 await db.prepare("INSERT INTO photo_team_operators VALUES('operator-id',1)").run();
});
after(async()=>{if(mf)await mf.dispose();assert.deepEqual(calls,[])});
async function req(path,opt={}){const {who,token,method='GET',body,raw,ctype='image/png',status=200}=opt;
 const res=await mf.dispatchFetch(base+path,{method,headers:{...(who?{Cookie:'s='+who}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(method!=='GET'?{Origin:base}:{}),...(body===undefined?{}:{'content-type':'application/json'}),...(raw?{'content-type':ctype}:{})},body:raw??(body===undefined?undefined:JSON.stringify(body))});
 assert.match(res.headers.get('cache-control')||'',/no-store/);const content=res.headers.get('content-type')?.includes('json')?await res.json():Buffer.from(await res.arrayBuffer());
 assert.ok([status].flat().includes(res.status),method+' '+path+' expected '+status+' returned '+res.status+': '+JSON.stringify(content));return {content,status:res.status};
}
async function tree(n){
 const ref='purchase-'+n,owner='photographer-a';await db.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind(ref,owner).run();
 const post=(path,body,status=201,who='a')=>req(path,{who,body,method:'POST',status}).then(r=>r.content);
 const studio=await post('/api/team/studios',{name:'Studio '+n,purchaseReference:ref,ownerSubject:owner},201,'team');
 const issued=await post('/api/team/studios/'+studio.id+'/activation',{expectedGeneration:0},201,'team');
 await post('/api/studio-activation/consume',{token:new URLSearchParams(issued.activationPath.split('#')[1]).get('activation')},200);
 const path='/api/studios/'+studio.id,c=await post(path+'/clients',{name:'Fictional couple'}),p=await post(path+'/projects',{clientId:c.id,name:n}),g=await post(path+'/galleries',{projectId:p.id,name:'Ceremonies'}),gal=path+'/galleries/'+g.id;
 await post(gal+'/revisions',{expectedVersion:0,items:[{assetId:'A',fileName:'same.png'},{assetId:'B',fileName:'same.png'}]});
 const grant=(role)=>post(gal+'/grants',{role,expiresInHours:24,version:1});
 return {gal,grant,post,studio};
}
const hexcrc=(buf)=>{let n=0xffffffff;for(const b of buf){n^=b;for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1}return(n^0xffffffff)>>>0};
function png(){const chunk=(str,data)=>{const h=Buffer.from(str),head=Buffer.alloc(4),check=Buffer.alloc(4);head.writeUInt32BE(data.length);check.writeUInt32BE(hexcrc(Buffer.concat([h,data])));return Buffer.concat([head,h,data,check])};const ihdr=Buffer.from([0,0,0,1,0,0,0,1,8,2,0,0,0]);return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('tEXt',Buffer.from('Caption\0Unshared location')),chunk('IDAT',deflateSync(Buffer.from([0,150,12,49]))),chunk('IEND',Buffer.alloc(0))])}
test('unsigned, unverified and unpurchased accounts cannot provision; purchased staff records create one studio',async()=>{
 await req('/api/session',{status:401});await req('/api/session',{who:'pending',status:401});
 assert.equal((await req('/api/session',{who:'a'})).content.teamAdmin,false);
 const path='/api/team/studios',body={name:'Unpurchased',ownerSubject:'photographer-a',purchaseReference:'not-recorded'};
 await req(path,{who:'a',method:'POST',body,status:403});await req(path,{who:'team',method:'POST',body,status:409});
 const {studio}=await tree('provision');assert.equal((await req('/api/session',{who:'a'})).content.studios.some(s=>s.id===studio.id),true);
});
test('private PNG upload strips metadata and stays specific to revision, gallery and authenticated reviewer',async()=>{
 const {gal,grant}=await tree('media'),f=await grant('family');
 await req(gal+'/proofs/A',{who:'b',method:'PUT',raw:png(),status:404});
 await req(gal+'/proofs/not-in-gallery',{who:'a',method:'PUT',raw:png(),status:404});
 await req(gal+'/proofs/A',{who:'a',method:'PUT',raw:dig('Not a PNG'),status:422});
 await req(gal+'/proofs/A',{who:'a',method:'PUT',raw:png(),ctype:'image/jpeg',status:415});
 await req(gal+'/proofs/A',{who:'a',method:'PUT',raw:Buffer.alloc(4*1024*1024+1),status:413});
 const uploaded=(await req(gal+'/proofs/A',{who:'a',method:'PUT',raw:png(),status:201})).content;assert.equal(uploaded.assetId,'A');
 await req(gal+'/proofs/A',{who:'a',method:'PUT',raw:png(),status:409});
 const {content}=await req('/api/review/proofs/A',{token:f.token});assert.ok(content.subarray(0,8).equals(png().subarray(0,8)));assert.ok(!content.includes('Unshared location')&&!content.includes('tEXt'));
 await req('/api/review/proofs/A',{status:401});const other=await tree('other-gallery-media'),otherGrant=await other.grant('family');
 await req('/api/review/proofs/A',{token:otherGrant.token,status:404});
 assert.equal((await req('/api/review',{token:f.token})).content.items[0].hasProof,true);
 const privateRows=await db.prepare('SELECT token_digest FROM photo_review_grants WHERE id=?').bind(f.id).first();assert.equal(privateRows.token_digest.length,64);assert.notEqual(privateRows.token_digest,f.token);
 const inventory=await bucket.list();assert.ok(inventory.objects.some(object=>object.key.startsWith('proofs/')));
});
test('family recommends, couple reviews aggregated picks and freezes the exact revision, studio sees immutable final',async()=>{
 const {gal,grant}=await tree('family-couple'),f=await grant('family'),c=await grant('couple');
 await req(gal+'/proofs/A',{who:'a',method:'PUT',raw:png(),status:201});
 const put=(token,ids,e,status)=>req('/api/review/picks',{token,method:'PUT',body:{expectedEdition:e,selectedAssetIds:ids},status});
 await put(f.token,['B'],0,200);await put(f.token,['A'],0,409);await put(c.token,['unknown'],0,400);
 assert.deepEqual((await req('/api/review',{token:c.token})).content.familyCounts,{B:1});
 await req('/api/review/approve',{token:f.token,method:'POST',body:{expectedEdition:1},status:403});
 await put(c.token,['A'],0,200);const approve=(status)=>req('/api/review/approve',{token:c.token,method:'POST',body:{expectedEdition:1},status});
 assert.deepEqual((await approve(201)).content.approval.assetIds,['A']);assert.equal((await approve(200)).content.approval.version,1);
 assert.deepEqual((await req(gal+'/couple-approval',{who:'a'})).content.approval.assetIds,['A']);assert.equal((await req('/api/review',{token:f.token})).content.approval,null);
 await put(c.token,['B'],1,409);await put(f.token,[],1,409);
});
test('competing couple sessions yield exactly one authoritative final; double-save conflict preserves orientation',async()=>{
 const {grant,gal}=await tree('race'),a=await grant('couple'),b=await grant('couple');
 for(const aid of ['A','B'])await req(gal+'/proofs/'+aid,{who:'a',method:'PUT',raw:png(),status:201});
 const pick=(t,ids,ed,status)=>req('/api/review/picks',{method:'PUT',body:{expectedEdition:ed,selectedAssetIds:ids},token:t,status});
 const concurrent=await Promise.all([pick(a.token,['A'],0,[200,409]),pick(a.token,['B'],0,[200,409])]);assert.deepEqual(concurrent.map(x=>x.status).sort(),[200,409]);await pick(b.token,['B'],0,200);
 const result=await Promise.all([a,b].map(v=>req('/api/review/approve',{method:'POST',token:v.token,body:{expectedEdition:1},status:[201,409]})));
 assert.deepEqual(result.map(v=>v.status).sort(),[201,409]);
});
test('staff revocation, expiry and changing the gallery version stop a recipient; token cannot act as staff',async()=>{
 const {gal,grant,post}=await tree('closure'),a=await grant('family'),b=await grant('family'),c=await grant('couple');
 assert.ok((await req(gal+'/grants',{who:'a'})).content.grants.every(g=>!g.token&&!g.token_digest));
 await req(gal+'/grants/'+a.id,{method:'DELETE',who:'a'});await req('/api/review',{token:a.token,status:404});
 await db.prepare('UPDATE photo_review_grants SET expires_at=unixepoch()-1 WHERE id=?').bind(b.id).run();await req('/api/review',{token:b.token,status:404});
 await req(gal+'/grants',{method:'POST',token:c.token,body:{role:'couple',version:1,expiresInHours:24},status:401});
 await post(gal+'/revisions',{expectedVersion:1,items:[{assetId:'C',fileName:'new.png'}]});await req('/api/review',{token:c.token,status:404});
});

test('couple cannot approve a metadata-only image; earlier approvals remain explicitly addressable after a new revision',async()=>{const {gal,grant,post}=await tree('required-proof'),c=await grant('couple');
 await req('/api/review/picks',{token:c.token,method:'PUT',body:{expectedEdition:0,selectedAssetIds:['A']}});
 const doIt=status=>req('/api/review/approve',{method:'POST',token:c.token,body:{expectedEdition:1},status});await doIt(409);
 await req(gal+'/proofs/A',{method:'PUT',who:'a',raw:png(),status:201});await doIt(201);
 await post(gal+'/revisions',{expectedVersion:1,items:[{assetId:'C',fileName:'new.png',ceremony:'Mehendi'}]});
 const old=await req(gal+'/couple-approval/1',{who:'a'});assert.deepEqual(old.content.approval.assetIds,['A']);assert.equal((await req(gal+'/couple-approval',{who:'a'})).content.approval,null);
});

test('verified fulfilment is subject-bound and concurrent provisioning replay cannot restore access',async()=>{
 const reference='purchase-provisioning-replay-fixture';
 const path='/api/team/studios';
 const person='photographer-a';
 const body={name:'Purchase replay fixture',ownerSubject:person,purchaseReference:reference};
 const provision=(data=body,status=201,who='team')=>req(path,{who,method:'POST',body:data,status});
 const count=()=>db.prepare('SELECT count(*) AS n FROM photo_studios WHERE purchase_reference=?').bind(reference).first('n');
 await db.prepare('INSERT INTO photo_verified_purchases VALUES (?,?,0)').bind(reference,person).run();
 await provision(body,403,'a');
 await provision(body,409);
 assert.equal(await count(),0,'an inactive recorded purchase must not create a studio');
 await db.prepare('UPDATE photo_verified_purchases SET active=1 WHERE purchase_reference=?').bind(reference).run();
 await provision({...body,ownerSubject:'photographer-b'},409);
 assert.equal(await count(),0,'another subject cannot receive access from the recorded purchase');
 const grants=await Promise.all([provision(body,[200,201]),provision(body,[200,201])]);
 assert.deepEqual(grants.map(r=>r.status).sort(),[200,201]);
 assert.deepEqual(grants[0].content,grants[1].content);
 assert.equal(await count(),1);
 const {id}=grants[0].content;
 assert.deepEqual(await db.prepare('SELECT owner_subject,provisioned_by FROM photo_studios WHERE id=?').bind(id).first(),{
  owner_subject:person,provisioned_by:'operator-id'
 });
 const member=()=>db.prepare('SELECT active,updated_by,updated_at FROM photo_studio_memberships WHERE studio_id=? AND subject=?').bind(id,person).first();
 assert.equal(await member(),null,'provisioning alone does not activate even on replay');
 const issued=await req(path+'/'+id+'/activation',{who:'team',method:'POST',body:{expectedGeneration:0},status:201});
 await req('/api/studio-activation/consume',{who:'a',method:'POST',body:{token:new URLSearchParams(issued.content.activationPath.split('#')[1]).get('activation')}});
 assert.equal((await member()).active,1);
 assert.equal(await db.prepare('SELECT count(*) AS n FROM photo_studio_memberships WHERE studio_id=?').bind(id).first('n'),1);
 assert.ok((await req('/api/session',{who:'a'})).content.studios.some(s=>s.id===id));
 assert.ok(!(await req('/api/session',{who:'b'})).content.studios.some(s=>s.id===id));
 await provision({...body,name:'Conflicting studio details'},409);
 await req(path+'/'+id+'/members/'+person,{who:'team',method:'DELETE',status:204});
 const revoked=await member();
 assert.equal(revoked.active,0);
 const replay=(await provision(body,200)).content;assert.deepEqual([replay.id,replay.name,replay.activationStatus],[id,body.name,'revoked']);
 assert.deepEqual(await member(),revoked,'replaying recorded provisioning must not recreate access or change revocation audit');
 await req('/api/studios/'+id+'/clients',{who:'a',status:404});
 assert.equal(await count(),1);
});

// P01: exercise authorization through the served endpoints; purchase/operator and time
// fixtures are injected at their existing trusted boundaries, never by public HTTP.
const activationBody=(name)=>({name,ownerSubject:'photographer-a',purchaseReference:'p01-activation-'+name});
async function newPending(label){
 const body=activationBody(label);
 await db.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind(body.purchaseReference,body.ownerSubject).run();
 const s=(await req('/api/team/studios',{who:'team',method:'POST',body,status:201})).content;
 assert.equal(s.activationStatus,'pending');assert.equal(s.generation,0);
 const path='/api/team/studios/'+s.id+'/activation',members='/api/team/studios/'+s.id+'/members';
 const info=async(who='team',status=200)=>(await req(path,{who,status})).content;
 const issue=async(gen,who='team',status=201)=>(await req(path,{who,method:'POST',status,body:{expectedGeneration:gen}}));
 const member=()=>db.prepare('SELECT active FROM photo_studio_memberships WHERE studio_id=? AND subject=?').bind(s.id,body.ownerSubject).first();
 return {s,body,path,members,info,issue,member};
}
const rawActivation=issued=>new URLSearchParams(issued.content.activationPath.split('#')[1]).get('activation');
const redeem=(token,who='a',status=200)=>req('/api/studio-activation/consume',{who,method:'POST',status,body:{token}});
test('activation invitation is team-issued, bound to the verified purchaser, secret-free on reads and exactly 24 hours',async()=>{
 const {s,path,members,info,issue,member}=await newPending('bound');
 const page=await req('/activate/');assert.match(page.content.toString(),/Activate my studio/);
 await req('/api/studio-activation/consume',{who:'a',status:404});
 await issue(0,'a',403);await info('a',403);await req(path,{status:401});
 for(const subject of ['photographer-a','photographer-b'])await req(members,{method:'POST',who:'team',body:{subject},status:409});
 assert.equal(await member(),null);assert.ok(!(await req('/api/session',{who:'a'})).content.studios.some(x=>x.id===s.id));
 const a=await issue(0),token=rawActivation(a);
 let rec=await db.prepare('SELECT * FROM photo_owner_activations WHERE studio_id=?').bind(s.id).first();
 assert.equal(rec.expires_at-rec.issued_at,86400);assert.equal(rec.token_digest.length,64);
 assert.ok(!Object.values(rec).includes(token));assert.ok(!JSON.stringify(await info()).includes(token));
 const denied=await mf.dispatchFetch(base+path,{method:'POST',headers:{Origin:'https://elsewhere.invalid',Cookie:'s=team','Content-Type':'application/json'},body:JSON.stringify({expectedGeneration:1})});
 assert.equal(denied.status,403);assert.equal((await info()).generation,1);
 await req('/api/studio-activation/consume',{method:'POST',body:{token},status:401}); await redeem(token,'b',409);
 assert.equal(await member(),null);assert.equal((await info()).activationStatus,'issued');
});
test('rotating and consuming are compare-and-set operations; replays and later expiry cannot extend or end an activated account',async()=>{
 const {s,issue,member,info,members}=await newPending('rotate');
 const first=await issue(0),results=await Promise.all([issue(1,'team',[201,409]),issue(1,'team',[201,409])]);
 assert.deepEqual(results.map(x=>x.status).sort(),[201,409]);
 const current=rawActivation(results.find(x=>x.status===201));
 await redeem(rawActivation(first),'a',409);
 await redeem(current,'b',409);await redeem(current,'pending',401);
 assert.equal(await member(),null);
 const two=await Promise.all([redeem(current,'a',[200,409]),redeem(current,'a',[200,409])]);assert.deepEqual(two.map(x=>x.status).sort(),[200,409]);
 const row=await db.prepare('SELECT used_at,token_digest FROM photo_owner_activations WHERE studio_id=?').bind(s.id).first();
 assert.ok(Number.isInteger(row.used_at));assert.equal(row.token_digest,null);assert.deepEqual(await member(),{active:1});
 await db.prepare('UPDATE photo_owner_activations SET issued_at=unixepoch()-172800,expires_at=unixepoch()-86400 WHERE studio_id=?').bind(s.id).run();
 assert.equal((await info()).activationStatus,'activated');assert.ok((await req('/api/session',{who:'a'})).content.studios.some(x=>x.id===s.id));
 await redeem(current,'a',409);await issue(2,'team',409);
 await req(members+'/photographer-a',{method:'DELETE',who:'team',status:204});
 await issue(2,'team',409);await redeem(current,'a',409);assert.deepEqual(await member(),{active:0});
 const history=await db.prepare('SELECT generation,kind,actor FROM photo_owner_activation_events WHERE studio_id=? ORDER BY rowid').bind(s.id).all();
 assert.deepEqual(history.results.map(e=>[e.generation,e.kind,e.actor]),[[1,'issued','operator-id'],[2,'issued','operator-id'],[2,'consumed','photographer-a'],[2,'revoked','operator-id']]);
 await assert.rejects(db.prepare("UPDATE photo_owner_activation_events SET actor='someone' WHERE studio_id=?").bind(s.id).run(),/immutable/);
});
test('time boundary, purchase withdrawal and explicit pending revocation are checked on writes, not just when issuing',async()=>{
 const {s,body,issue,member,info,members}=await newPending('closed');
 const a=await issue(0);
 await db.prepare('UPDATE photo_owner_activations SET issued_at=unixepoch()-86400,expires_at=unixepoch() WHERE studio_id=?').bind(s.id).run();
 assert.equal((await info()).activationStatus,'expired');await redeem(rawActivation(a),'a',409);
 await db.prepare('UPDATE photo_verified_purchases SET active=0 WHERE purchase_reference=?').bind(body.purchaseReference).run();
 await issue(1,'team',409);
 await db.prepare('UPDATE photo_verified_purchases SET active=1 WHERE purchase_reference=?').bind(body.purchaseReference).run();
 const b=await issue(1);
 await db.prepare('UPDATE photo_verified_purchases SET active=0 WHERE purchase_reference=?').bind(body.purchaseReference).run();
 await redeem(rawActivation(b),'a',409);assert.equal(await member(),null);
 await db.prepare('UPDATE photo_verified_purchases SET active=1 WHERE purchase_reference=?').bind(body.purchaseReference).run();
 await req(members+'/photographer-a',{method:'DELETE',who:'team',status:204});
 await req(members+'/photographer-a',{method:'DELETE',who:'team',status:204});
 assert.equal((await info()).activationStatus,'revoked');
 await issue(2,'team',409);await redeem(rawActivation(b),'a',409);assert.equal(await member(),null);
});
test('legacy active and revoked studios remain unchanged; an old Worker instant-grant batch rolls back after migration',async()=>{
 const get=(id)=>req('/api/team/studios/'+id+'/activation',{who:'team'}).then(r=>r.content);
 assert.equal((await get('legacy-active')).activationStatus,'activated');assert.equal((await get('legacy-revoked')).activationStatus,'revoked');
 const studios=(await req('/api/session',{who:'b'})).content.studios.map(x=>x.id);
 assert.ok(studios.includes('legacy-active'));assert.ok(!studios.includes('legacy-revoked'));
 for(const id of ['legacy-active','legacy-revoked'])await req('/api/team/studios/'+id+'/activation',{who:'team',method:'POST',status:409,body:{expectedGeneration:0}});
 await assert.rejects(db.batch([
   db.prepare("INSERT INTO photo_studios VALUES('old-write','Old worker','old-write-ref','photographer-a','operator-id','fixture')"),
   db.prepare("INSERT INTO photo_studio_memberships VALUES('old-write','photographer-a',1,'operator-id','fixture')"),
 ]),/activation is required/);
 assert.equal(await db.prepare("SELECT 1 FROM photo_studios WHERE id='old-write'").first(),null);
});

test('a client contact and its project review pass do not grant workspace or team authority',async()=>{
 const {studio,post}=await tree('client-contact-boundary');
 const root='/api/studios/'+studio.id, memberRoute='/api/team/studios/'+studio.id+'/members';
 const studioIds=async who=>(await req('/api/session',{who})).content.studios.map(s=>s.id);
 assert.deepEqual(await studioIds('personal'),[]);
 assert.deepEqual(await studioIds('team'),[]);
 assert.ok((await studioIds('a')).includes(studio.id));

 // An existing verified personal account with the same identity label as this client
 // remains separate. Two ordinary project records for that contact grant nothing.
 const contact=await post(root+'/clients',{name:'fixture-personal-client'});
 const projectA=await post(root+'/projects',{clientId:contact.id,name:'Project left'});
 const projectB=await post(root+'/projects',{clientId:contact.id,name:'Project right'});
 assert.notEqual(projectA.id,projectB.id);
 assert.deepEqual(await studioIds('personal'),[]);
 const assigned=await post(root+'/galleries',{projectId:projectA.id,name:'Project left proof'});
 const gal=root+'/galleries/'+assigned.id;
 await post(gal+'/revisions',{expectedVersion:0,items:[{assetId:'A',fileName:'same.png'},{assetId:'B',fileName:'second.png'}]});
 const other=await post(root+'/galleries',{projectId:projectB.id,name:'Project right proof'});
 const outside=root+'/galleries/'+other.id;
 await post(outside+'/revisions',{expectedVersion:0,items:[{assetId:'outside-project',fileName:'same.png'}]});
 await req(outside+'/proofs/outside-project',{who:'a',method:'PUT',raw:png(),status:201});

 // The same studio and duplicate source filenames are not an authorization boundary.
 // Only the expressly shared gallery revision and operations are allowed by the pass.
 const pass=(await post(gal+'/grants',{role:'couple',expiresInHours:24,version:1})).token;
 await req(gal+'/proofs/A',{who:'a',method:'PUT',raw:png(),status:201});
 const granted=await req('/api/review',{who:'personal',token:pass});
 assert.deepEqual(granted.content.items.map(x=>x.assetId),['A','B']);
 await req('/api/review/proofs/A',{who:'personal',token:pass});
 await req('/api/review/proofs/outside-project',{who:'personal',token:pass,status:404});
 await req('/api/review/picks',{who:'personal',token:pass,method:'PUT',body:{expectedEdition:0,selectedAssetIds:['outside-project']},status:400});
 await req('/api/review/picks',{who:'personal',token:pass,method:'PUT',body:{expectedEdition:0,selectedAssetIds:['A']}});
 await req('/api/review/approve',{who:'personal',token:pass,method:'POST',body:{expectedEdition:1},status:201});
 assert.deepEqual((await req(gal+'/couple-approval',{who:'a'})).content.approval.assetIds,['A']);
 assert.equal((await req(outside+'/couple-approval',{who:'a'})).content.approval,null);

 // A reviewer cannot enumerate clients, write projects, upload proofs or provision
 // membership. Being platform team does not grant visibility into a client's photos.
 for(const who of ['personal','team']){
  await req(root+'/clients',{who,token:pass,status:404});
  await req(outside+'/proofs/outside-project',{who,token:pass,status:404});
  await req(root+'/projects',{who,token:pass,method:'POST',body:{clientId:contact.id,name:'Denied project'},status:404});
  await req(outside+'/proofs/outside-project',{who,token:pass,method:'PUT',raw:png(),status:404});
 }
 await req(memberRoute,{who:'personal',token:pass,method:'POST',body:{subject:'fixture-personal-client'},status:403});
 await req(memberRoute,{token:pass,method:'POST',body:{subject:'fixture-personal-client'},status:401});
 assert.deepEqual(await studioIds('personal'),[]);
 const persisted=(await req(root+'/projects',{who:'a'})).content.projects.filter(r=>r.clientId===contact.id);
 assert.deepEqual(new Set(persisted.map(r=>r.id)),new Set([projectA.id,projectB.id]));
 assert.deepEqual((await db.prepare('SELECT subject FROM photo_studio_memberships WHERE studio_id=?').bind(studio.id).all()).results,[{subject:'photographer-a'}]);
});

test('relative source labels stay private and malformed folder paths cannot create revisions',async()=>{
 const {gal,post}=await tree('source-labels');
 const media={assetId:'A',fileName:'=File.png',ceremony:'Portraits'};
 for(const sourcePath of ['../=File.png','/root/=File.png','C:/private/=File.png','dir/mismatch.png','a//b/=File.png']){
   await post(gal+'/revisions',{expectedVersion:1,items:[{...media,sourcePath}]},400);
 }
 const sourcePath='camera-private/=File.png';
 await post(gal+'/revisions',{expectedVersion:1,items:[{...media,sourcePath}]});
 const exact=await req(gal+'/revisions/2',{who:'a'});
 assert.equal(exact.content.items[0].sourcePath,sourcePath);
 const {token}=await post(gal+'/grants',{role:'couple',version:2,expiresInHours:1});
 const response=await req('/api/review',{token});
 assert.equal(response.content.items[0].sourcePath,undefined);
 assert.ok(!JSON.stringify(response.content).includes('camera-private'));
});

test('retouching notes stay private to the current couple pass and approved Studio, with no stale consent',async()=>{
 const [left,right]=await Promise.all([tree('first-notes'),tree('second-notes')]);
 const [first,second,family]=await Promise.all([left.grant('couple'),right.grant('couple'),left.grant('family')]);
 for(const {token} of [first,second])await req('/api/review/picks',{token,method:'PUT',body:{expectedEdition:0,selectedAssetIds:['A']}});
 const note=(pass,text,status,expectedEdition=1,assetId='A')=>req('/api/review/note',{token:pass.token,method:'PUT',body:{expectedEdition,assetId,text},status});
 await note(family,'hidden',403);
 await note(first,'not picked',400,1,'B');
 await note(first,'x'.repeat(501),400);
 await Promise.all([note(first,'reduce glare',200),note(second,'leave unchanged',200)]);
 await note(first,'stale overwrite',409);
 assert.equal((await req('/api/review',{token:second.token})).content.notes[0].text,'leave unchanged');
 assert.equal((await req('/api/review',{token:family.token})).content.notes,undefined);
 await req(left.gal+'/proofs/A',{who:'a',method:'PUT',raw:png(),status:201});
 const approve=(notes,status)=>req('/api/review/approve',{token:first.token,method:'POST',body:{expectedEdition:2,notes},status});
 await approve([],409);
 const notes=[{assetId:'A',text:'reduce glare'}];
 await approve(notes,201);
 await note(first,'late edit',409,2);
 assert.deepEqual((await req(left.gal+'/couple-approval',{who:'a'})).content.approval.notes,notes);
 await req(left.gal+'/couple-approval',{who:'b',status:404});
 assert.equal((await req(right.gal+'/couple-approval',{who:'a'})).content.approval,null);
 await req(right.gal+'/grants/'+second.id,{who:'a',method:'DELETE'});
 await note(second,'revoked',404,2);
});

test('a recipient revoked while storage is reading receives no proof bytes',async()=>{
 const {recipientReview}=await import('../review.mjs');
 const {gal,grant}=await tree('revoked-during-read');
 await req(gal+'/proofs/A',{who:'a',method:'PUT',raw:png(),status:201});
 const pass=await grant('couple');
 let start,continueRead;
 const started=new Promise(resolve=>{start=resolve});
 const checkpoint=new Promise(resolve=>{continueRead=resolve});
 const deny=()=>{throw Object.assign(new Error('Denied'),{status:404})};
 const delayed=recipientReview(new Request(base+'/api/review/proofs/A',{
   headers:{Authorization:'Bearer '+pass.token}
 }),{DB:db,PROOFS:{async get(key){const object=await bucket.get(key);start();await checkpoint;return object}}},
 ['api','review','proofs','A'],{notFound:deny,reject:(status,message)=>{throw Object.assign(new Error(message),{status})}});
 const denied=assert.rejects(delayed,{status:404});
 await Promise.race([started,denied.then(()=>{throw Error('Read ended before the storage checkpoint')})]);
 try{await req(gal+'/grants/'+pass.id,{who:'a',method:'DELETE',status:200})}
 finally{continueRead()}
 await denied;
});
