import {test} from 'node:test';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {openFixtureVersionRelease} from '../fixture-version-release.mjs';import {openFixtureEventEntry} from '../fixture-event-entry.mjs';import {openFixtureVariantDelivery} from '../fixture-variant-delivery.mjs';import {fixtures,scopes} from './fixtures/guest-entry-authority.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex'),held={state:'not_available'},asset='fixture-artifact',v1='fixture-v1',v2='fixture-v2',staff={};
const scoped=a=>({workspace:'fixture-'+a.tenant,project:'fixture-'+a.project,event:'fixture-'+a.event});
function rig(t){
 const dir=mkdtempSync(join(tmpdir(),'live11-')),entryFixture=fixtures(join(dir,'entry.db')),entry=openFixtureEventEntry(entryFixture.rt),handles=[entry],decisions=new Map(),sources=new Map(),permission=new Map(),manifests=new Map(),packets=new Map();
 let sourceReads=0,signCount=0;
 const rs=scoped(scopes[0]);
 const release=openFixtureVersionRelease({file:join(dir,'release.db'),authorizeStaff:(actor,_,op)=>actor===staff&&['read','approve','suppress'].includes(op),
  readDecision:(_actor,_s,ref)=>decisions.get(ref),readPrivateVersion:(_,q)=>sources.get(q.version),guestMayView:()=>false});handles.push(release);
 const source=(version,pixels=[1,2,3,4])=>sources.set(version,{scope:rs,asset,version,pixels:Uint8Array.from(pixels),state:'ready'});
 const releaseAction=(op,version,generation)=>{const ref='fixture-release-'+(++signCount),fingerprint=version?hash(sources.get(version).pixels):null;
  decisions.set(ref,{scope:rs,asset,op,version,generation,ref,fingerprint,current:true});return release[op](staff,rs,{asset,version,expectedGeneration:generation,decision:ref})};
 source(v1);releaseAction('approve',v1,0);
 const file=join(dir,'delivery.db');
 const adapter={file,resolveSession:(peer,key)=>entry.deliveryContext(peer,key),readRelease:(ctx,key)=>release.deliveryEvidence(staff,scoped(ctx),key),readDecision:ref=>permission.get(ref),
  readManifest:(_ctx,d)=>manifests.get(d.ref),readPrivatePacket:d=>{sourceReads++;return packets.get(d.ref)},now:()=>entryFixture.state.at};
 const open=(o={})=>{const x=openFixtureVariantDelivery({...adapter,...o});handles.push(x);return x};
 const service=open(),session=entry.admit('a','fixture-print','fixture-pass').session;
 const other=entry.admit('a','fixture-second-print','fixture-second').session;
 function permit(variant,sessionKey=session,over={}){
  const a=entry.deliveryContext('a',sessionKey),r=adapter.readRelease(a,asset),ref='fixture-variant-'+(++signCount);
  const bytes=Buffer.from('fixture-packet/'+variant+'/'+asset+'/'+r.version+'/PAYLOAD');
  const d={...a,ref,asset,version:r.version,generation:r.generation,fingerprint:r.fingerprint,variant,purpose:variant==='thumbnail'?'view':'download',byteCount:bytes.length,sha256:hash(bytes),policyRevision:'fixture-policy-a',until:1100,current:true,...over};
  permission.set(ref,d);packets.set(ref,bytes);manifests.set(ref,{...d,ready:true});return ref;
 }
 t.after(()=>{for(const h of handles.reverse())h.close();rmSync(dir,{recursive:true,force:true})});
 return {file,service,release,entry,entryFixture,session,other,releaseAction,source,permit,open,adapter,permission,manifests,packets,get reads(){return sourceReads}};
}
test('LIVE-05 release and LIVE-06 entry do not authorize any packet without an independently issued variant permission',async t=>{
 const r=rig(t),{service:s,session:a}=r;
 assert.deepEqual(s.issue('a',a,'fixture-unapproved'),held);
 assert.equal(s.deliver('a',a,'private-object-key').status,404);
 assert.equal(s.deliver('a',a,'fixture-delivery.'+'a'.repeat(43)).status,404);
 assert.equal(r.reads,0);
 const ref=r.permit('thumbnail'),{token}=s.issue('a',a,ref);
 assert.deepEqual(s.issue('a',a,ref),held);
 assert.equal(s.deliver('b',a,token).status,404);
 assert.equal(s.deliver('a',r.other,token).status,404);
 assert.equal(s.deliver('a',a,token,'POST').status,404);
 assert.equal(r.reads,0);
 const resp=s.deliver('a',a,token);
 assert.equal(resp.status,200);assert.equal(resp.headers.get('Content-Disposition'),'inline');assert.match(resp.headers.get('Cache-Control'),/no-store/);assert.equal(resp.headers.get('etag'),null);
 assert.equal(await resp.text(),'fixture-packet/thumbnail/fixture-artifact/fixture-v1/PAYLOAD');
 const head=s.deliver('a',a,token,'HEAD');assert.equal(head.status,200);assert.equal(await head.text(),'');
 assert.equal(readFileSync(r.file).includes(Buffer.from(token)),false);
});
test('view and original download require separate rights; mid-session disabling downloads leaves the permitted thumbnail only',async t=>{
 const r=rig(t),{service:s,session:a}=r;
 const p=r.permit('thumbnail'),q=r.permit('original'),thumb=s.issue('a',a,p).token,download=s.issue('a',a,q).token;
 const d=s.deliver('a',a,download);assert.equal(d.status,200);assert.match(d.headers.get('Content-Disposition'),/^attachment/);assert.match(await d.text(),/original/);
 r.permission.get(q).current=false;
 assert.equal(s.deliver('a',a,download).status,404);
 assert.equal(s.deliver('a',a,thumb).status,200);
 r.entryFixture.state.at=1100;assert.equal(s.deliver('a',a,thumb).status,404);
});
test('a failed edit does not invalidate the correct thumbnail; replacement and suppression fence all previous grants across connections',t=>{
 const r=rig(t),{service:s,session:a}=r;
 const old=s.issue('a',a,r.permit('thumbnail')).token,bytes=s.issue('a',a,r.permit('original')).token;
 r.source(v2,[5,6,7,8]);
 // Stale generation cannot replace the correct v1 release.
 assert.deepEqual(r.releaseAction('approve',v2,0),{status:'held'});assert.equal(s.deliver('a',a,old).status,200);
 assert.equal(r.releaseAction('approve',v2,1).status,'fixture-approved');
 const peer=r.open();assert.equal(peer.deliver('a',a,old).status,404);assert.equal(peer.deliver('a',a,bytes).status,404);
 const fresh=peer.issue('a',a,r.permit('thumbnail')).token;assert.equal(peer.deliver('a',a,fresh).status,200);
 r.releaseAction('suppress',null,2);assert.equal(peer.deliver('a',a,fresh).status,404);
});
test('modified packets, changed policy, absent manifest, changed source fingerprint and unknown authorities deliver no bytes',t=>{
 const r=rig(t),a=r.session,ref=r.permit('thumbnail'),secret=r.service.issue('a',a,ref).token;
 const original=r.packets.get(ref);r.packets.set(ref,Buffer.alloc(original.length));assert.equal(r.service.deliver('a',a,secret).status,404);r.packets.set(ref,original);
 // Exact digest alone is insufficient for a non-fixture packet.
 const invalid=Buffer.from('HELLO PHOTO BYTES'),bad=r.permit('thumbnail',a,{sha256:hash(invalid),byteCount:invalid.length});
 r.packets.set(bad,invalid);assert.equal(r.service.deliver('a',a,r.service.issue('a',a,bad).token).status,404);
 const p=r.permission.get(ref);p.policyRevision='fixture-policy-b';assert.equal(r.service.deliver('a',a,secret).status,404);p.policyRevision='fixture-policy-a';
 const m=r.manifests.get(ref);m.ready=false;assert.equal(r.service.deliver('a',a,secret).status,404);m.ready=true;
 r.source(v1,[4,3,2,1]);assert.equal(r.service.deliver('a',a,secret).status,404);
 r.source(v1);
 assert.equal(r.open({readRelease:()=>Promise.resolve({status:'fixture-approved'})}).deliver('a',a,secret).status,404);
 assert.equal(r.open({readDecision:()=>{throw Error('down')}}).deliver('a',a,secret).status,404);
});
test('grant and release are rechecked after packet loading; an interrupted request can retry only while still entitled',t=>{
 const r=rig(t),a=r.session,p=r.permit('thumbnail'),q=r.permit('original'),thumb=r.service.issue('a',a,p).token,orig=r.service.issue('a',a,q).token;
 assert.equal(r.open({readPrivatePacket:()=>null}).deliver('a',a,thumb).status,404);
 assert.equal(r.service.deliver('a',a,thumb).status,200);
 const revokeOnRead=r.open({readPrivatePacket:d=>{r.permission.get(d.ref).current=false;return r.packets.get(d.ref)}});
 assert.equal(revokeOnRead.deliver('a',a,orig).status,404);
 assert.equal(r.service.deliver('a',a,thumb).status,200);
 r.entryFixture.grants[0].active=false;assert.equal(r.service.deliver('a',a,thumb).status,404);
});
test('reissued guest pass and grant epoch cannot revive old variant links, and a forwarded link alone never yields a packet',t=>{
 const r=rig(t),a=r.session,ref=r.permit('original'),token=r.service.issue('a',a,ref).token;
 r.entry.end('a',a);const another=r.entry.admit('a','fixture-print','fixture-approved').session;
 assert.ok(another);assert.notEqual(another,a);
 assert.equal(r.service.deliver('a',another,token).status,404);
 assert.deepEqual(r.service.issue('a',another,ref),held);
 const second=r.service.issue('a',another,r.permit('thumbnail',another)).token;
 assert.equal(r.service.deliver('a',another,second).status,200);
 r.entryFixture.grants[0].epoch++;r.entryFixture.add('fixture-approved-again');const fresh=r.entry.admit('a','fixture-print','fixture-approved-again').session;
 assert.ok(fresh);assert.equal(r.service.deliver('a',fresh,second).status,404);
 assert.equal(r.service.deliver('a',null,second).status,404);
 assert.equal(r.service.deliver('a',another,second).status,404);
 assert.equal(r.service.deliver('a',fresh,r.service.issue('a',fresh,r.permit('thumbnail',fresh)).token).status,200);
});
