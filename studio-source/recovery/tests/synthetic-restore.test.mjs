import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,copyFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {initializeSyntheticAuthority as init,openSyntheticRestore as open,EMPTY_SUPPRESSION_DIGEST as empty} from '../synthetic-restore.mjs';
const S={workspace:'fixture-studio',project:'fixture-wedding',event:'fixture-event'},T={...S,event:'fixture-event-two'};
const ref='fixture-journal', A='fixture-photo', one='fixture-guest-a',two='fixture-guest-b',owner='fixture-operator';
const key=s=>s.event;
const variants=['original','thumbnail','alternate','cached-preview','private-link'];
function snapshot(s=S) {
 const artifacts=[];const row=(part,c,subject)=>artifacts.push({id:'fixture-'+part,class:c,asset:A,subject});
 for(const c of ['original','thumbnail','alternate'])row(c,c,null);
 for(const [n,who] of [[1,one],[2,two]])for(const c of ['guest-grant','cached-preview','private-link','query','index'])row(c+'-'+n,c,who);
 return {scope:s,id:'fixture-old-backup',authorityLineage:ref,capturedHead:0,artifacts};
}
async function rig(t) {
 const dir=await mkdtemp(join(tmpdir(),'sv-restore-')),auth=join(dir,'authority.db');init(auth,ref);
 const heads=new Map([S,T].map(s=>[key(s),{scope:s,lineage:ref,head:0,digest:empty}]));
 const policy={release:true,erase:true,suppress:true,now:10000},handles=[];
 const opts={currentTime:()=>policy.now,approvedSuppression:()=>policy.suppress,currentAnchor:s=>heads.get(key(s)),authorize:(a,s,op)=>a===owner&&s.workspace==='fixture-studio'||
  op==='deliver'&&[one,two].includes(a)&&s.workspace==='fixture-studio',
  allowRelease:(actor,s,req)=>actor===req.subject&&policy.release===true,allowErase:()=>policy.erase===true};
 function mount(v='mirror.db',au=auth){const w=open({authority:au,vault:join(dir,v),...opts});handles.push(w);return w;}
 function anchor(s,r){heads.set(key(s),{scope:s,lineage:r.lineage,head:r.head,digest:r.digest});}
 t.after(async()=>{for(const w of handles)try{w.close();}catch{};await rm(dir,{force:true,recursive:true});});
 return {dir,auth,heads,policy,mount,anchor,w:mount()};
}
function watch(w,s,who,v){return w.delivery(who,s,{asset:A,subject:who,variant:v});}
test('a subject withdraws: grants, links, cached previews and original/alternate delivery close immediately; shared source and another guest remain',async t=>{
 const r=await rig(t), snap=snapshot();assert.equal(r.w.restore(owner,S,snap).status,'restored-private');
 for(const v of variants)assert.equal(watch(r.w,S,one,v),'eligible-private-review');
 const b=r.w.suppress(owner,S,{kind:'subject',target:one,rules:[{class:'query',notBefore:60},{class:'index',notBefore:90}]});
 assert.equal(b.status,'suppressed');assert.equal(watch(r.w,S,two,'thumbnail'),'held'); // newer journal pending independent acknowledgment
 r.anchor(S,b);
 for(const v of variants)assert.equal(watch(r.w,S,one,v),'held');
 for(const v of variants)assert.equal(watch(r.w,S,two,v),'eligible-private-review');
 assert.deepEqual(r.w.sweep(owner,S,59).counts,{});
 r.policy.erase=false;assert.deepEqual(r.w.sweep(owner,S,100).counts,{});
 r.policy.erase=true;assert.deepEqual(r.w.sweep(owner,S,60).counts,{query:1});
 assert.deepEqual(r.w.sweep(owner,S,90).counts,{index:1});assert.deepEqual(r.w.sweep(owner,S,91).counts,{});
 const db=new DatabaseSync(join(r.dir,'mirror.db'),{readOnly:true});try{
 assert.equal(db.prepare("SELECT count(*) AS c FROM artifact WHERE class='original'").get().c,1);}finally{db.close();}
});
test('stale backup with links/grants/caches replays against independent journal and cannot resurrect suppressed subject; source backup unchanged',async t=>{
 const r=await rig(t),snap=snapshot(),before=JSON.stringify(snap);r.w.restore(owner,S,snap);
 const x=r.w.suppress(owner,S,{kind:'subject',target:one,rules:[]});r.anchor(S,x);
 const fresh=r.mount('new.db');assert.deepEqual(fresh.restore(owner,S,snap),{status:'restored-private',included:8,excluded:5,head:1});
 for(const v of variants){assert.equal(watch(fresh,S,one,v),'held');assert.equal(watch(fresh,S,two,v),'eligible-private-review');}
 assert.equal(JSON.stringify(snap),before);assert.equal(fresh.restore(owner,S,snap).status,'scope-not-empty');
 assert.equal(fresh.restore(owner,T,snapshot(T)).included,13);assert.equal(watch(fresh,T,one,'private-link'),'eligible-private-review');
});
test('asset takedown rejects all variants for all subjects even while deletion on hold; an expired file is swept only on explicit schedule',async t=>{
 const r=await rig(t);r.w.restore(owner,S,snapshot());r.w.restore(owner,T,snapshot(T));
 const x=r.w.suppress(owner,S,{kind:'asset',target:A,rules:[{class:'original',notBefore:1000},{class:'cached-preview',notBefore:999}]});
 r.anchor(S,x);
 for(const who of [one,two])for(const v of variants)assert.equal(watch(r.w,S,who,v),'held');
 assert.deepEqual(r.w.sweep(owner,S,999).counts,{'cached-preview':2});assert.deepEqual(r.w.sweep(owner,S,1000).counts,{original:1});
 assert.equal(watch(r.w,T,one,'original'),'eligible-private-review');assert.deepEqual(r.w.sweep(owner,T,10000).counts,{});
});
test('outdated, missing, wrong-scope and forked same-generation authority cannot open stale restores',async t=>{
 const r=await rig(t);await copyFile(r.auth,join(r.dir,'old.db'));await copyFile(r.auth,join(r.dir,'fork.db'));
 const fork=r.mount('fork-vault.db',join(r.dir,'fork.db'));
 const f=fork.suppress(owner,S,{kind:'subject',target:two,rules:[]});const x=r.w.suppress(owner,S,{kind:'subject',target:one,rules:[]});
 assert.equal(f.head,x.head);assert.notEqual(f.digest,x.digest);r.anchor(S,x);
 assert.equal(fork.restore(owner,S,snapshot()).status,'held');
 const stale=r.mount('stale-vault.db',join(r.dir,'old.db'));assert.equal(stale.restore(owner,S,snapshot()).status,'held');
 const good=r.mount('good-vault.db');r.heads.delete(key(S));assert.equal(good.restore(owner,S,snapshot()).status,'held');
 r.heads.set(key(S),{...x,scope:T});assert.equal(good.restore(owner,S,snapshot()).status,'held');
 r.anchor(S,x);assert.equal(good.restore(owner,S,snapshot()).status,'restored-private');
 assert.equal(watch(good,S,one,'private-link'),'held');assert.throws(()=>r.mount('oops.db',join(r.dir,'no-journal.db')));
});
test('explicit scoping, authorization, current release policy and strict synthetic-only metadata precede restore, suppression, delivery and sweep',async t=>{
 const r=await rig(t),snap=snapshot();
 assert.equal(r.w.restore(one,S,snap).status,'held');
 assert.equal(r.w.restore(owner,S,{...snap,scope:T}).status,'invalid-snapshot');
 assert.equal(r.w.restore(owner,S,{...snap,artifacts:[{...snap.artifacts[0],url:'https://example.invalid'}]}).status,'invalid-snapshot');
 assert.equal(r.w.restore(owner,S,{...snap,capturedHead:2}).status,'held');r.w.restore(owner,S,snap);
 assert.equal(r.w.delivery(two,S,{asset:A,subject:one,variant:'original'}),'held');
 r.policy.release=false;assert.equal(watch(r.w,S,one,'original'),'held');
 assert.equal(r.w.suppress(owner,S,{kind:'asset',target:A}).status,'invalid-policy');
 assert.equal(r.w.suppress(one,S,{kind:'asset',target:A,rules:[]}).status,'held');
 assert.equal(r.w.sweep(one,S,10).status,'held');assert.equal(r.w.sweep(owner,S,10001).status,'invalid-time');
 r.policy.suppress=false;assert.equal(r.w.suppress(owner,S,{kind:'asset',target:A,rules:[]}).status,'held');r.policy.suppress=true;
 const d=r.w.suppress(owner,S,{kind:'asset',target:A,rules:[]});r.anchor(S,d);
 assert.equal(r.w.suppress(owner,S,{kind:'asset',target:A,rules:[]}).status,'already-suppressed');
 assert.equal(r.w.suppress(owner,S,{kind:'asset',target:A,rules:[{class:'original',notBefore:0}]}).status,'policy-conflict');
});
