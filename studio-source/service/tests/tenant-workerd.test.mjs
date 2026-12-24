import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const origin = 'https://photo-studio.example.test';
const fixtureSource = `
  import defaultWorker, { createPhotoStudioWorker } from './worker.mjs';
  const identities = new Map([
    ['team', { subject: 'fixture-team', teamAdmin: true }],
    ['alice', { subject: 'fixture-alice', teamAdmin: false }],
    ['ben', { subject: 'fixture-ben', teamAdmin: false }],
    ['staff', { subject: 'fixture-staff', teamAdmin: false }],
    ['outsider', { subject: 'fixture-outsider', teamAdmin: false }],
  ]);
  const fixture = createPhotoStudioWorker({
    resolveIdentity: async (request) => identities.get(request.headers.get('x-test-session')) ?? null,
  });
  export default {
    fetch(request, env) {
      return (request.headers.get('x-test-default-worker') ? defaultWorker : fixture).fetch(request, env);
    },
  };
`;

// This control is the Worker acting against native ephemeral D1. The only substitute
// is the credential decoder. Workerd outbound fetch goes to a service that cannot send.
let mf;
let db;
const outbound = [];
before(async () => {
  const workerSource = await readFile(new URL('../worker.mjs', import.meta.url), 'utf8');
  const migrations=await Promise.all(['0001_photo_studio.sql','0002_private_review.sql','0003_owner_activation.sql','../proposed/0004_studio_requests.sql','../proposed/0005_booking_history.sql'].map(f=>readFile(new URL('../migrations/'+f,import.meta.url),'utf8')));
  mf = new Miniflare(convertV4MiniflareOptions({
    workers: [{
      name: 'photo-studio-test',
      bindings: { STUDIO_REQUESTS: 'enabled', STUDIO_BOOKINGS: 'enabled' },
      compatibilityDate: '2026-12-01',
      modules: [
        { type: 'ESModule', path: 'test-fixture.mjs', contents: fixtureSource },
        { type: 'ESModule', path: 'worker.mjs', contents: workerSource },
        ...await Promise.all(['review.mjs','images.mjs','recipient.mjs','desk.mjs','owner-activation.mjs'].map(async(path)=>({type:'ESModule',path,contents:await readFile(new URL('../'+path,import.meta.url),'utf8')}))),
      ],
      d1Databases: ['DB'],
      outboundService: 'qa-no-egress',
    }, {
      name: 'qa-no-egress',
      compatibilityDate: '2026-12-01',
      script: 'export default {fetch(request, env) { return env.CAPTURE.fetch(request); }}',
      modules: true,
      serviceBindings: {
        CAPTURE(request) {
          outbound.push({ method: request.method, host: new URL(request.url).host });
          return new Response('External traffic is blocked in this test', { status: 502 });
        },
      },
    }],
  }));
  db = await mf.getD1Database('DB', 'photo-studio-test');
  // Statement terminators are at end-of-line. Keep each trigger's inline BEGIN...END together.
  const statements = migrations.join('\n').replace(/^\s*--.*$/gm, '').split(/;[ \t]*(?:\r?\n|$)/)
    .map(sql => sql.trim()).filter(Boolean);
  await db.batch(statements.map(sql => db.prepare(sql)));
  await db.prepare("INSERT INTO photo_team_operators VALUES ('fixture-team',1)").run();
  for(const [ref,owner] of [['owner-a','alice'],['tenant-one','alice'],['tenant-two','ben'],['revocation','alice'],['concurrency','alice']]){
    await db.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind('test-order-'+ref,'fixture-'+owner).run();
  }
});

after(async () => {
  if (mf) await mf.dispose();
  assert.deepEqual(outbound, [], 'application attempted payment, email, or other outside calls');
});

async function req(path, { who, method = 'GET', body, headers = {}, expected = 200, withStatus = false } = {}) {
  const res = await mf.dispatchFetch(new URL(path, origin), {
    method,
    redirect: 'manual',
    headers: {
      ...(who ? { 'x-test-session': who } : {}),
      ...(!['GET', 'HEAD', 'OPTIONS'].includes(method) ? { Origin: origin } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  const label = `${method} ${path} as ${who ?? 'signed out'} returned ${res.status}: ${text}`;
  if (Array.isArray(expected)) assert.ok(expected.includes(res.status), label);
  else assert.equal(res.status, expected, label);
  if (res.status !== 204) assert.match(res.headers.get('cache-control') ?? '', /\bno-store\b/i, label);
  const data = res.headers.get('content-type')?.includes('json') && text ? JSON.parse(text) : text;
  return withStatus ? { status: res.status, data } : data;
}

const team = '/api/team/studios';
const studio = id => '/api/studios/' + id;
const activate = async(id,owner) => {
  const issued=await req(team+'/'+id+'/activation',{who:'team',method:'POST',body:{expectedGeneration:0},expected:201});
  return req('/api/studio-activation/consume',{who:owner,method:'POST',body:{token:new URLSearchParams(issued.activationPath.split('#')[1]).get('activation')}});
};
const createStudio = async(name,purchaseReference,ownerSubject,options={})=>{
  const result=await req(team,{who:'team',method:'POST',body:{name,purchaseReference,ownerSubject},expected:201,...options});
  if(result.activationStatus==='pending' && (options.expected??201)===201)await activate(result.id,ownerSubject.replace('fixture-',''));
  return result;
};
const paths = (id, resource, item) => studio(id) + '/' + resource + (item ? '/' + item : '');
const create = (id, resource, who, body, options = {}) =>
  req(paths(id, resource), { who, method: 'POST', body, expected: 201, ...options });

test('default export and browser-provided identities cannot provision access', async () => {
  await req('/api/session', { expected: 401 });
  await req('/api/session', {
    who: 'team',
    headers: { 'x-test-default-worker': '1', 'CF-Access-Authenticated-User-Email': 'fake@example.test', Cookie: 'user=admin' },
    expected: 401,
  });
  await req(team, {
    who: 'alice', method: 'POST', headers: { 'x-role': 'teamAdmin' },
    body: { name: 'Unapproved', purchaseReference: 'test-order-self-001', ownerSubject: 'fixture-alice', teamAdmin: true },
    expected: 403,
  });
  assert.deepEqual(await req('/api/session', { who: 'alice' }), {
    subject: 'fixture-alice', teamAdmin: false, studios: [],
  });
});

test('team records a purchase reference and grants exactly one initial studio membership', async () => {
  await createStudio('No verified reference', '', 'fixture-alice', { expected: 400 });
  await createStudio('No owner', 'test-order-no-owner', '', { expected: 400 });
  await createStudio('Cross-origin', 'test-order-cross-origin', 'fixture-alice', {
    headers: { Origin: 'https://unrelated.example.test' }, expected: 403,
  });
  await createStudio('Cross-site', 'test-order-cross-site', 'fixture-alice', {
    headers: { 'Sec-Fetch-Site': 'cross-site' }, expected: 403,
  });
  await createStudio('Wrong MIME type', 'test-order-wrong-mime-type', 'fixture-alice', {
    headers: { 'Content-Type': 'text/plain' }, expected: 400,
  });
  assert.deepEqual((await req('/api/session', { who: 'alice' })).studios, []);

  const body = { name: 'Purchase grant A', purchaseReference: 'test-order-owner-a', ownerSubject: 'fixture-alice' };
  const attempt = (data) => req(team, { who: 'team', method: 'POST', body: data, expected: [200, 201], withStatus: true });
  const attempts = await Promise.all([attempt(body), attempt({ ...body, name: ' ' + body.name + ' ' })]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 201]);
  assert.ok(attempts.every(x=>x.data.activationStatus==='pending'));
  assert.deepEqual((await req('/api/session',{who:'alice'})).studios,[]);
  await activate(attempts[0].data.id,'alice');
  const one = (await req('/api/session', { who: 'alice' })).studios;
  assert.equal(one.length, 1);
  assert.equal(one[0].name, 'Purchase grant A');
  assert.ok(one[0].id);
  assert.deepEqual(attempts.map(({data:{id,name}})=>({id,name})), [one[0], one[0]]);
  assert.deepEqual((await req('/api/session', { who: 'ben' })).studios, []);
  const view = JSON.stringify(one);
  assert.doesNotMatch(view, /test-order-owner-a|ownerSubject|purchaseReference/);
  await createStudio('Duplicate purchase', body.purchaseReference, 'fixture-alice', { expected: 409 });
  await createStudio(body.name, body.purchaseReference, 'fixture-ben', { expected: 409 });
  await createStudio('Duplicate purchase', body.purchaseReference, 'fixture-ben', { expected: 409 });
  assert.deepEqual((await req('/api/session', { who: 'ben' })).studios, []);
});

test('Workerd lists only the active studio’s clients/projects/galleries, with same-name clients isolated', async () => {
  const a = await createStudio('Tenant One', 'test-order-tenant-one', 'fixture-alice');
  const b = await createStudio('Tenant Two', 'test-order-tenant-two', 'fixture-ben');
  const ac = await create(a.id, 'clients', 'alice', { name: 'Skylar Example' });
  const bc = await create(b.id, 'clients', 'ben', { name: 'Skylar Example' });
  assert.notEqual(ac.id, bc.id);
  const ap = await create(a.id, 'projects', 'alice', { clientId: ac.id, name: 'Tenant One private project' });
  const bp = await create(b.id, 'projects', 'ben', { clientId: bc.id, name: 'Tenant Two private project' });
  const ag = await create(a.id, 'galleries', 'alice', { projectId: ap.id, name: 'Tenant One private gallery' });
  const bg = await create(b.id, 'galleries', 'ben', { projectId: bp.id, name: 'Tenant Two private gallery' });
  for (const [resource, aItem, bItem] of [['clients', ac, bc], ['projects', ap, bp], ['galleries', ag, bg]]) {
    assert.deepEqual((await req(paths(a.id, resource), { who: 'alice' }))[resource].map(x => x.id), [aItem.id]);
    assert.deepEqual((await req(paths(b.id, resource), { who: 'ben' }))[resource].map(x => x.id), [bItem.id]);
    await req(paths(b.id, resource), { who: 'alice', expected: 404 });
    await req(paths(a.id, resource), { who: 'outsider', expected: 404 });
    await req(paths(a.id, resource), { expected: 401 });
    await req(paths(a.id, resource), { who: 'team', expected: 404 });
  }
  await create(a.id, 'projects', 'alice', { clientId: bc.id, name: 'Cross-tenant attempt' }, { expected: 404 });
  await create(b.id, 'galleries', 'ben', { projectId: ap.id, name: 'Cross-tenant attempt' }, { expected: 404 });
  await assert.rejects(
    db.prepare('INSERT INTO photo_projects (id, studio_id, client_id, name, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind('foreign-project', a.id, bc.id, 'Invalid parent', '2027-01-01').run(),
    /FOREIGN KEY constraint failed/i,
  );
  await assert.rejects(
    db.prepare('INSERT INTO photo_galleries (id, studio_id, project_id, name, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind('foreign-gallery', b.id, ap.id, 'Invalid parent', '2027-01-01').run(),
    /FOREIGN KEY constraint failed/i,
  );
  const valid = await req(paths(a.id, 'galleries', ag.id), { who: 'alice' });
  assert.equal(valid.id, ag.id);
  assert.equal(valid.currentVersion, 0);
  assert.equal(valid.latestRevision, null);
  await req(paths(a.id, 'galleries', bg.id), { who: 'alice', expected: 404 });
  await req(paths(a.id, 'galleries', bg.id) + '/revisions', {
    who: 'alice', method: 'POST', body: { expectedVersion: 0, items: [{ assetId: 'asset-demo-one', fileName: 'one.jpg' }] }, expected: 404,
  });
  await req(paths(a.id, 'galleries', bg.id) + '/approvals', {
    who: 'alice', method: 'POST', body: { version: 1, selectedAssetIds: ['asset-demo-one'] }, expected: 404,
  });
});

test('member grant is team-only, revocation checks the same session and preserves owner’s records', async () => {
  const a = await createStudio('Grant-and-revoke fixture', 'test-order-revocation', 'fixture-alice');
  const members = team + '/' + a.id + '/members';
  const body = { subject: 'fixture-staff' };
  await req(members, { method: 'POST', body, expected: 401 });
  await req(members, { who: 'alice', method: 'POST', body, expected: 403 });
  await req(paths(a.id, 'clients'), { who: 'staff', expected: 404 });
  assert.deepEqual(await req(members, { who: 'team', method: 'POST', body }), { subject: body.subject, active: true });
  assert.deepEqual((await req('/api/session', { who: 'staff' })).studios.map(x => x.id), [a.id]);
  const record = await create(a.id, 'clients', 'staff', { name: 'Fictional customer' });
  await req(members + '/' + body.subject, { who: 'team', method: 'DELETE', expected: 204 });
  const audit = await db.prepare('SELECT active, updated_by, updated_at FROM photo_studio_memberships WHERE studio_id=? AND subject=?').bind(a.id, body.subject).first();
  await req(members + '/' + body.subject, { who: 'team', method: 'DELETE', expected: 204 });
  await req(members, { who: 'team', method: 'POST', body, expected: 409 });
  assert.deepEqual(await db.prepare('SELECT active, updated_by, updated_at FROM photo_studio_memberships WHERE studio_id=? AND subject=?').bind(a.id, body.subject).first(), audit);
  assert.deepEqual((await req('/api/session', { who: 'staff' })).studios, []);
  await req(paths(a.id, 'clients'), { who: 'staff', expected: 404 });
  await create(a.id, 'clients', 'staff', { name: 'Revoked write' }, { expected: 404 });
  assert.deepEqual((await req(paths(a.id, 'clients'), { who: 'alice' })).clients.map(x => x.id), [record.id]);
  await req(members + '/fixture-alice', { who: 'team', method: 'DELETE', expected: 204 });
  const replay = await createStudio(a.name, 'test-order-revocation', 'fixture-alice', { expected: 200 });
  assert.deepEqual([replay.id,replay.name,replay.activationStatus],[a.id,a.name,'revoked']);
  await req(paths(a.id, 'clients'), { who: 'alice', expected: 404 });
  assert.equal(await db.prepare('SELECT count(*) AS n FROM photo_clients WHERE studio_id = ?').bind(a.id).first('n'), 1);
});

test('competing writes keep one revision per version and only one internal approval per saved revision', async () => {
  const a = await createStudio('Concurrency fixture', 'test-order-concurrency', 'fixture-alice');
  const client = await create(a.id, 'clients', 'alice', { name: 'Fictional couple' });
  const project = await create(a.id, 'projects', 'alice', { clientId: client.id, name: 'Selection fixture' });
  const gallery = await create(a.id, 'galleries', 'alice', { projectId: project.id, name: 'Proof fixture' });
  const path = paths(a.id, 'galleries', gallery.id);
  const revise = (expectedVersion, items, options = {}) =>
    req(path + '/revisions', { who: 'alice', method: 'POST', body: { expectedVersion, items }, expected: 201, ...options });
  const approve = (version, selectedAssetIds, options = {}) =>
    req(path + '/approvals', { who: 'alice', method: 'POST', body: { version, selectedAssetIds }, expected: 201, ...options });
  const first = { assetId: 'asset-demo-first', fileName: ' ceremony.jpg ' };
  const second = { assetId: 'asset-demo-second', fileName: ' ceremony.jpg ' };
  await revise(0, [first, first], { expected: 400 });
  await revise(0, [{ ...first, fileName: 'invalid/folder-name.jpg' }], { expected: 400 });
  const competing = { expected: [201, 409], withStatus: true };
  const two = await Promise.all([revise(0, [first], competing), revise(0, [second], competing)]);
  assert.deepEqual(two.map(({ status }) => status).sort(), [201, 409]);
  const detail = await req(path, { who: 'alice' });
  assert.equal(detail.currentVersion, 1);
  assert.equal(detail.latestRevision.version, 1);
  assert.equal(detail.latestRevision.items.length, 1, 'stale writes must not rewrite the winning snapshot');
  const winner = detail.latestRevision.items[0];
  assert.equal(winner.fileName, first.fileName, 'preserve an exact filename when matching externally selected files');
  const loser = winner.assetId === first.assetId ? second : first;
  await approve(1, [loser.assetId], { expected: 400 });
  await approve(1, [winner.assetId], { who: 'outsider', expected: 404 });
  const approvals = await Promise.all([approve(1, [winner.assetId], competing), approve(1, [winner.assetId], competing)]);
  assert.deepEqual(approvals.map(({ status }) => status).sort(), [201, 409]);
  const next = await revise(1, [first, second]);
  assert.equal(next.version, 2);
  await revise(1, [first], { expected: 409 });
  const latest = await req(path, { who: 'alice' });
  assert.equal(latest.latestRevision.version, 2);
  assert.equal(latest.approvals.length, 1);
  assert.equal(latest.approvals[0].version, 1, 'an earlier approval must not count for a new snapshot');
  assert.deepEqual(latest.approvals[0].selectedAssetIds, [winner.assetId]);
  await approve(1, [winner.assetId], { expected: 409 });
  assert.deepEqual(
    (await req(path + '/revisions', { who: 'alice' })).revisions.map(r => r.version),
    [2, 1],
  );
  const savedFirst = await req(path + '/revisions/1', { who: 'alice' });
  assert.deepEqual(savedFirst, detail.latestRevision);
  await req(path + '/revisions/1', { who: 'outsider', expected: 404 });
  for (const [table, column] of [['photo_gallery_revisions', 'items_json'], ['photo_gallery_approvals', 'selected_ids_json']]) {
    await assert.rejects(
      db.prepare(`UPDATE ${table} SET ${column} = '[]' WHERE studio_id = ? AND gallery_id = ? AND version = 1`)
        .bind(a.id, gallery.id).run(),
      /immutable/i,
    );
  }
});

test('public signup, payments, provider webhooks, upload delivery and notifications are not exposed', async () => {
  for (const path of ['/api/signup', '/api/auth/signup', '/api/auth/sign-up/email', '/api/payments', '/api/webhooks/cashfree', '/api/send', '/api/uploads', '/api/public/galleries/demo']) {
    await req(path, { who: 'outsider', method: 'POST', body: {}, expected: 404 });
  }
  await req('/api/public/galleries/demo', { expected: 401 });
  await req('/api/public/galleries/demo', { who: 'outsider', expected: 404 });
  assert.deepEqual((await req('/api/session', { who: 'outsider' })).studios, []);
});

test('request review matches applicant and purchase, then requires separate activation', async () => {
  const mine='/api/studio-requests', queue='/api/team/studio-requests';
  const post=(path,who,body,expected=200)=>req(path,{who,method:'POST',body,expected});
  const name='Synthetic intake';
  await req(mine,{expected:401});
  await req(queue,{who:'ben',expected:403});
  await post(mine,'alice',{name,role:'owner'},400);
  const receipt=await post(mine,'alice',{name},201);
  assert.deepEqual(await post(mine,'alice',{name}),receipt);
  await post(mine,'alice',{name:'Different'},409);
  assert.deepEqual(await req(mine,{who:'ben'}),[]);
  assert.equal((await req(queue,{who:'team'}))[0].applicant,'fixture-alice');
  const decision=queue+'/'+receipt.id;
  await post(mine+'/'+receipt.id,'ben',{state:'withdrawn'},409);
  await post(mine+'/'+receipt.id,'alice',{state:'approved'},400);
  const prepare=async owner=>{
    const purchaseReference='intake-'+owner,ownerSubject='fixture-'+owner;
    await db.prepare('INSERT INTO photo_verified_purchases VALUES(?,?,1)').bind(purchaseReference,ownerSubject).run();
    return (await post(team,'team',{name,purchaseReference,ownerSubject},201)).id;
  };
  await post(decision,'team',{state:'approved',studioId:await prepare('ben')},409);
  const studioId=await prepare('alice'), approval={state:'approved',studioId};
  await db.prepare("UPDATE photo_verified_purchases SET active=0 WHERE purchase_reference='intake-alice'").run();
  await post(decision,'team',approval,409);
  await db.prepare("UPDATE photo_verified_purchases SET active=1 WHERE purchase_reference='intake-alice'").run();
  await post(decision,'team',approval);
  await post(decision,'team',{state:'declined'},409);
  assert.equal((await req(mine,{who:'alice'}))[0].state,'approved');
  const retry=await post(mine,'alice',{name},201);
  await post(queue+'/'+retry.id,'team',approval,409);
  await post(mine+'/'+retry.id,'alice',{state:'withdrawn'});
  await req(paths(studioId,'clients'),{who:'alice',expected:404});
  await activate(studioId,'alice');
  await req(paths(studioId,'clients'),{who:'alice'});
  const members=team+'/'+studioId+'/members';
  await db.prepare("UPDATE photo_team_operators SET active=0").run();
  try {
    await post(members,'team',{subject:'fixture-staff'},403);
    await req(members+'/fixture-alice',{who:'team',method:'DELETE',expected:403});
    await req(queue,{who:'team',expected:403});
    await req(paths(studioId,'clients'),{who:'alice'});
  } finally { await db.prepare("UPDATE photo_team_operators SET active=1").run(); }
});

test('only one withdrawal or operator decision wins, with a durable receipt',async()=>{
  const path='/api/studio-requests', method='POST', who='ben';
  const {id}=await req(path,{who,method,body:{name:'Race'},expected:201});
  const results=await Promise.all([['ben',path,'withdrawn'],['team','/api/team/studio-requests','declined']]
    .map(([actor,base,state])=>req(base+'/'+id,{who:actor,method,body:{state},expected:[200,409],withStatus:true})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.deepEqual(await req(path,{who}),[results.find(r=>r.status===200).data]);
});

test('owner calendar serializes overlapping crew, retains terms and custody through moves and cancellation',async()=>{
  await db.prepare("INSERT INTO photo_verified_purchases VALUES ('booking','fixture-alice',1)").run();
  const {id}=await createStudio('Calendar','booking','fixture-alice');
  const who='alice', method='POST';
  await req(team+'/'+id+'/members',{who:'team',method,body:{subject:'fixture-staff'}});
  const client=await create(id,'clients',who,{name:'Family'});
  const project=await create(id,'projects',who,{name:'Celebration',clientId:client.id});
  const base=paths(id,'bookings');
  const starts=1800000000000, ends=starts+3600000;
  const body={expectedRevision:0,projectId:project.id,ceremony:'Morning',starts,ends,
    crew:['fixture-alice','fixture-staff'],state:'confirmed',terms:'Original agreement'};
  const save=(key,data,expected=200)=>req(base+'/'+key,{who,method,body:data,expected});
  await req(base+'/a',{who:'staff',method,body,expected:404});
  await save('foreign',{...body,projectId:'missing'},409);
  await save('unknown',{...body,crew:['fixture-ben']},409);
  const attempts=await Promise.all(['a','b'].map(key=>req(base+'/'+key,{who,method,body,expected:[201,409],withStatus:true})));
  assert.deepEqual(attempts.map(a=>a.status).sort(),[201,409]);
  const key=attempts.find(a=>a.status===201).data.id;
  await save('next',{...body,starts:ends,ends:ends+3600000},201);
  const clash=await save(key,{...body,expectedRevision:1,ends:ends+1},409);
  assert.deepEqual(clash.conflicts,[{id:'next',starts:ends,ends:ends+3600000,ceremony:'Morning'}]);
  await save(key,{...body,expectedRevision:1,projectId:'other'},409);
  await save(key,{...body,expectedRevision:1,starts:starts+1});
  const calendar=base+'?from='+starts+'&to='+ends;
  assert.deepEqual((await req(calendar,{who})).map(x=>x.id),[key]);
  await req(calendar,{who:'ben',expected:404});
  await save(key,{expectedRevision:1,state:'cancelled',reason:'stale'},409);
  await save(key,{expectedRevision:2,state:'cancelled'},400);
  await save(key,{expectedRevision:2,state:'cancelled',reason:'Changed plans',terms:'overwrite'});
  await save(key,{...body,expectedRevision:3},409);
  await save('replacement',body,201);
  const history=await req(base+'/'+key,{who});
  assert.deepEqual(history.map(x=>x.revision),[3,2,1]);
  assert.deepEqual(await req(base+'/'+key+'?before=2',{who}),history.slice(2));
  assert.equal(history[0].reason,'Changed plans');
  assert.ok(history.every(x=>x.details.terms===body.terms && x.projectId===project.id));
  await req(base+'/'+key,{who:'staff',expected:404});
  await save('empty',{...body,crew:[]},400);
  await save('bad-zone',{...body,timeZone:'Not/AZone'},400);
  const overnight={...body,starts:ends+3600000,ends:ends+86400000,timeZone:'Asia/Kolkata'};
  const night=await save('night',overnight,201);
  assert.equal(night.details.timeZone,'Asia/Kolkata');
  await save('night',overnight,409);
  // Simulate a dense week without hundreds of HTTP round trips.
  await db.prepare(`WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<101)
    INSERT INTO photo_booking_history(studio_id,project_id,booking_id,revision,state,starts,ends,crew,details,actor)
    SELECT ?,?,'entry-'||n,1,'enquiry',?,?, '[]','{"ceremony":"Sample"}','fixture-alice' FROM seq`)
    .bind(id,project.id,starts,ends).run();
  const firstPage=await req(calendar,{who}),secondPage=await req(calendar+'&offset=100',{who});
  assert.equal(firstPage.length,100);
  assert.equal(new Set([...firstPage,...secondPage].map(r=>r.id)).size,103);
  const searched=await req(calendar+'&q=FAMILY&state=cancelled',{who});
  assert.deepEqual(searched.map(row=>row.id),[key]);
  assert.equal((await req(calendar+'&q=morning&state=confirmed',{who})).length,1);
  assert.equal((await req(calendar+'&q=%25',{who})).length,0);
  await req(calendar+'&q=family',{who:'ben',expected:404});
  await db.prepare(`WITH RECURSIVE seq(n) AS (VALUES(2) UNION ALL SELECT n+1 FROM seq WHERE n<103)
    INSERT INTO photo_booking_history(studio_id,project_id,booking_id,revision,state,starts,ends,crew,details,actor)
    SELECT ?,?,'entry-1',n,'enquiry',?,?, '[]','{"ceremony":"Sample"}','fixture-alice' FROM seq`)
    .bind(id,project.id,starts,ends).run();
  const revisions=await req(base+'/entry-1',{who});
  assert.equal(revisions.length,100);
  assert.deepEqual((await req(base+'/entry-1?before='+revisions.at(-1).revision,{who})).map(r=>r.revision),[3,2,1]);
});
