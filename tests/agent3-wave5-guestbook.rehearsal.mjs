// Explicit integration lane, requires #184 and #182 overlays.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './guestbook/harness.mjs';
import {guestbook} from '../workers/application/guestbook/service.mjs';
import {reconcile,suppressionPage as page} from '../workers/application/guestbook/privacy.mjs';
import {classifyRsvpSubmission} from '../workers/application/rsvp-workflow.mjs';
import {replayLocal} from './agent3-wave5-rehearsal.mjs';

test('A3-05 missing policy stays closed',async()=>{
  const response=await guestbook(new Request('https://local.invalid'),null,{view:'guest',id:'card-a'},undefined);
  assert.equal(response.status,503);
  const policy={mode:'local-rehearsal',ref:'revision',consent:'fiction',origin:'https://local.invalid',
    ttl:1,max:1,bytes:1,page:1,identity:()=>null,direct:()=>false,ready:()=>true,
    admit:()=>false,delivery:()=>undefined};
  const db={prepare:()=>({bind:()=>({first:async()=>({site:'a',owner:'x',generation:1,revision:'r'})})})};
  const denied=await guestbook(new Request(policy.origin),db,{view:'guest',id:'card-a'},policy);
  assert.equal(denied.status,404);
});
test('A3-06 independent checkpoint, interruption, moderation, withdrawal and separation',async t=>{
  const {db:source,call}=await fixture(t);
  const {db:target,call:read}=await fixture(t);
  const owner='/api/invitations/a/guestbook', guest='/i/card-a/guestbook', key=()=>crypto.randomUUID();
  const toggle={enabled:true,version:0,generation:1,key:key()};
  assert.equal((await call(owner,toggle,'studio')).status,403);
  assert.equal((await call(owner,toggle)).status,200);
  const moderate=(x,state)=>call(owner,{id:x.id,expected:x.version,state,version:1,key:key()});
  for(const body of ['one','two','pending']){
    await call(guest,{key:key(),version:1,body,consent:true});
    if(body!=='pending') assert.equal((await moderate((await call(owner)).items[0],'approved')).status,200);
  }
  assert.deepEqual((await call(guest+'?state=pending')).items,[{body:'one'},{body:'two'}]);
  assert.equal(classifyRsvpSubmission({}).code,'rsvp_disabled');
  for(const table of ['gb_books','gb_messages']){
    for(const row of (await source.prepare('SELECT * FROM '+table).all()).results){
      const values=Object.values(row);
      await target.prepare('INSERT INTO '+table+' VALUES ('+values.map(()=>'?')+')').bind(...values).run();
    }
  }
  await target.prepare('CREATE TABLE rsvp_sentinel (n INTEGER)').run();
  await target.prepare('INSERT INTO rsvp_sentinel VALUES (17)').run();
  for(const x of (await call(owner+'?state=approved')).items)
    assert.equal((await moderate(x,'removed')).status,200);
  const ledger=(await source.prepare("SELECT seq,message AS id FROM gb_events WHERE state='removed' ORDER BY seq").all()).results;
  assert.equal(ledger.length,2);
  assert.deepEqual(await page(source,0,1),{ids:[ledger[0].id],after:ledger[0].seq});
  const args={source,target,ledger,page,reconcile,isolated:true,now:Date.now()};
  await assert.rejects(replayLocal({...args,isolated:false}),/isolation/);
  await assert.rejects(replayLocal({...args,ledger:ledger.slice(1)}),/checkpoint/);
  let n=0;
  await assert.rejects(replayLocal({...args,reconcile:async(...a)=>{
    if(++n===2) throw Error('interrupt');
    await reconcile(...a);
  }}),/interrupt/);
  assert.equal((await read(guest,null,'restore')).status,503);
  for(let attempt=0;attempt<2;attempt++)
    assert.deepEqual(await replayLocal(args),{after:ledger[1].seq,count:2,dryRunOnly:true});
  assert.deepEqual((await read(guest)).items,[]);
  assert.equal((await read(owner)).items[0].body,'pending');
  assert.equal(await target.prepare('SELECT n FROM rsvp_sentinel').first('n'),17);
  await target.prepare("DELETE FROM publication_live WHERE invitation_id='a'").run();
  assert.equal((await read(guest)).status,404);
  // A cursor alone cannot prove completeness after upstream expiry cleanup.
  // PR #184 (5426308) requires an independent archive D1 before deleting expired rows.
  const maxExpires = await source.prepare('SELECT MAX(expires) e FROM gb_messages').first('e');
  const { checkpointPage } = await import('../workers/application/guestbook/privacy.mjs');
  const fs = await import('node:fs/promises');
  const { Miniflare, convertV4MiniflareOptions } = await import('miniflare');
  const ckMf = new Miniflare(convertV4MiniflareOptions({
    workers: [{ name: 'gb-ck', modules: true, compatibilityDate: '2026-12-10', script: 'export default {fetch(){return new Response()}}', d1Databases: ['CK'] }],
  }));
  t.after(() => ckMf.dispose());
  const archive = await ckMf.getD1Database('CK', 'gb-ck');
  await archive.prepare(await fs.readFile('workers/application/optional-migrations/guestbook/checkpoint.sql', 'utf8')).run();
  await assert.rejects(reconcile(source, [], maxExpires), /Independent checkpoint required/);
  await reconcile(source, [], maxExpires, archive);
  assert.deepEqual(await page(source, 0, 1), { ids: [], after: 0 });
  const archived = await checkpointPage(archive, 0, 100);
  assert.ok(ledger.every((item) => archived.ids.includes(item.id)));
  await assert.rejects(replayLocal(args), /checkpoint/);
});
