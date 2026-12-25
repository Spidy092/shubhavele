import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const root = fileURLToPath(new URL('../', import.meta.url));
const D = 86_400_000;
const paidAt = 1_800_000_000_000;
const expiry = paidAt + 30 * D;
const fixture = `
import { queueHostingReminderIntents, readCurrentHostingReminderIntents } from
  './workers/application/hosting-reminders.mjs';
globalThis.fetch = async () => { throw new Error('No outbound calls allowed'); };
export default { async fetch(request, env) {
  const input = await request.json();
  const path = new URL(request.url).pathname;
  if (path === '/race') {
    const db = env.DB;
    // Only the disposable test worker synthesizes a change after SELECT but
    // before INSERT. Actual SQL reads/writes still execute in native D1.
    env = {...env, DB: { prepare(sql) {
      if (!sql.includes('SELECT * FROM hosting_reminder_current_terms')) return db.prepare(sql);
      return { bind(...args) { return { async first() {
        const row = await db.prepare(sql).bind(...args).first();
        await db.prepare("UPDATE invitations SET owner_id='new-race-owner' WHERE id=?")
          .bind(input.invitationId).run();
        return row;
      }}; }};
    }}};
  }
  try {
    const result = path === '/read' ? await readCurrentHostingReminderIntents(env,input)
      : await queueHostingReminderIntents(env,input);
    return Response.json(result);
  } catch (err) {
    if (err instanceof RangeError) return Response.json({ error: err.message }, {status: 400});
    throw err;
  }
}};
`;

test('D05 native D1 source-only hosting reminder intents are durable, term-scoped and fail closed', { timeout: 40_000 }, async t => {
  const bundle = await build({
    stdin: { contents: fixture, resolveDir: root }, bundle: true, write: false,
    platform: 'browser', format: 'esm', conditions: ['workerd','worker','module'],
  });
  const mf = new Miniflare(convertV4MiniflareOptions({ cf: false, workers: [{
    name: 'hosting-intents', compatibilityDate: '2026-12-01',
    modules: [{ type:'ESModule', path:'app.mjs', contents: bundle.outputFiles[0].text }],
    d1Databases: ['DB'],
  }] }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB','hosting-intents');
  const worker = await mf.getWorker('hosting-intents');
  const api = async (path, input, status = 200) => {
    const result = await worker.fetch('https://hosting-intents.test'+path,
      {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});
    assert.equal(result.status,status);
    return result.json();
  };
  const run = (sql,...args) => db.prepare(sql).bind(...args).run();
  const count = () => db.prepare('SELECT COUNT(*) n FROM hosting_reminder_intents').first('n');
  const seed = async (id, options={}) => {
    const rev = id+'-rev', order = id+'-order', pub = id+'-pub';
    const owner = id+'-owner';
    const checkoutExpiry = options.noTerm ? null : expiry+(options.termShift??0);
    await db.batch([
      db.prepare("INSERT INTO invitations (id,owner_id,public_id,template_id,draft,created_at,updated_at) VALUES (?,?,?,'naadu','{}',?,?)").bind(id,owner,pub,paidAt,paidAt),
      db.prepare("INSERT INTO revisions (id,invitation_id,draft_version,snapshot,created_at) VALUES (?,?,1,'{}',?)").bind(rev,id,paidAt),
      db.prepare("INSERT INTO payment_orders (id,invitation_id,revision_id,amount_paisa,currency,provider,idempotency_key,state,created_at,expires_at,paid_at,hosting_offer,hosting_days) VALUES (?,?,?,100,'INR','cashfree_sandbox',?,?,?, ?,?, 'synthetic-offer',30)").bind(order,id,rev,order+'-idem',options.state??'paid',paidAt,paidAt+D,paidAt+(options.paidShift??0)),
      db.prepare('INSERT INTO entitlements (invitation_id,order_id,granted_at) VALUES (?,?,?)').bind(id,order,paidAt+(options.grantedShift??0)),
      db.prepare("INSERT INTO publication_jobs (invitation_id,generation,request_key,revision_id,kind,expires_at,work_state,next_attempt_at,created_at) VALUES (?,1,?,?,'live',?,'done',?,?)").bind(id,options.noPurchaseKey?id+'-publish':'purchase:'+order,rev,checkoutExpiry,paidAt,paidAt+(options.jobShift??0)),
      db.prepare("INSERT INTO publication_live (invitation_id,public_id,generation,revision_id,kind,expires_at,observed_at) VALUES (?,?,1,?,'live',?,?)").bind(id,pub,rev,checkoutExpiry,paidAt),
    ]);
    if (!options.noCapture) await run('INSERT INTO payment_captures VALUES (?,?,?,\'INR\',?)',
      order+'-capture',order,options.wrongAmount?200:100,paidAt+(options.captureShift??0));
  };
  const queue = (id, nowMs = expiry-D, extra = {}) => api('/queue',
    {enabled:true,invitationId:id,nowMs,reminderOffsetsDays:[7,1,1],...extra});
  const read = (id, nowMs = expiry-D, extra = {}) => api('/read',
    {enabled:true,invitationId:id,nowMs,reminderOffsetsDays:[7,1,1],...extra});

  // Disabled branch touches no optional migration (test before any schema).
  assert.deepEqual(await api('/queue', {}), {enabled:false,planned:0,inserted:0});
  assert.deepEqual(await api('/read', {enabled:'true'}), []);
  const migrations = new URL('../workers/application/migrations/',import.meta.url);
  for (const file of ['0001_auth.sql','0002_invitations.sql','0003_payments.sql','0004_publication.sql','0005_hosting.sql','0006_commerce.sql']) {
    const sql = (await fs.readFile(new URL(file,migrations),'utf8')).replace(/^\s*--.*$/gm,'');
    await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
  const optional = (await fs.readFile(new URL('../workers/application/optional-migrations/hosting-reminders/0001.sql',import.meta.url),'utf8')).replace(/^\s*--.*$/gm,'');
  await db.batch(optional.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));

  await seed('alpha'); await seed('beta'); await seed('uncaptured',{noCapture:true});
  await seed('unpaid',{state:'active'}); await seed('wrong-capture',{wrongAmount:true});
  await seed('no-term',{noTerm:true}); await seed('race'); await seed('wrong-order-site');
  await run("UPDATE payment_orders SET revision_id='alpha-rev' WHERE id='wrong-order-site-order'");
  await seed('forged-renew'); await seed('clock'); await seed('recovered');
  await seed('missing-lineage',{noPurchaseKey:true}); await seed('bad-capture-clock',{captureShift:1});
  await seed('bad-grant-clock',{grantedShift:1}); await seed('bad-paid-clock',{paidShift:1});
  await seed('forked-term',{termShift:D}); await seed('bad-initial-clock',{jobShift:1});
  await api('/queue',{enabled:true,invitationId:'alpha',nowMs:expiry-D},400);
  assert.equal((await queue('alpha',expiry-D,{reminderOffsetsDays:[]})).inserted,0);
  assert.equal((await queue('alpha',expiry,{reminderOffsetsDays:[]})).inserted,0,
    'no guessed boundary notice policy');
  for (const id of ['uncaptured','unpaid','wrong-capture','no-term','wrong-order-site','missing-lineage','bad-capture-clock','bad-grant-clock','bad-paid-clock','forked-term','bad-initial-clock','missing']) {
    assert.deepEqual(await queue(id),{enabled:true,planned:0,inserted:0},id);
    assert.deepEqual(await read(id),[]);
  }
  assert.equal(await count(),0);

  const simultaneous = await Promise.all([queue('alpha'),queue('alpha'),queue('alpha')]);
  assert.equal(simultaneous.reduce((n,r)=>n+r.inserted,0),2);
  assert.equal(await count(),2);
  assert.equal((await queue('alpha')).inserted,0);
  const rows = await read('alpha');
  assert.deepEqual(rows.map(r=>r.kind),['pre-expiry-1d','pre-expiry-7d']);
  assert.ok(rows.every(r=>r.invitationId==='alpha' && r.ownerIdAtPlan==='alpha-owner'
    && r.orderId==='alpha-order' && r.expiresAtMs===expiry && r.generationAtPlan===1));
  assert.deepEqual(await read('beta'),[]);
  assert.equal((await queue('clock')).inserted,2);
  assert.deepEqual(await read('clock',expiry-6*D),[], 'a clock rollback may not expose a future-planned notice');
  assert.equal((await read('clock')).length,2);
  assert.deepEqual((await read('alpha',expiry-D,{reminderOffsetsDays:[1]})).map(r=>r.kind),['pre-expiry-1d']);
  assert.equal((await queue('beta')).inserted,2);
  assert.ok((await read('beta')).every(r=>r.invitationId==='beta'));

  // Completed same-term content republication does not duplicate reminder intents.
  const republish = async (id,generation,expiresAt,observedAt,kind='live') => {
    const revision = kind==='live' ? id+'-rev' : null;
    await db.batch([
      db.prepare("INSERT INTO publication_jobs (invitation_id,generation,request_key,revision_id,kind,expires_at,work_state,next_attempt_at,created_at) VALUES (?,?,?,?,?,?,'done',?,?)")
        .bind(id,generation,id+'-job-'+generation,revision,kind,expiresAt,observedAt,observedAt),
      db.prepare('UPDATE publication_live SET generation=?,revision_id=?,kind=?,expires_at=?,observed_at=? WHERE invitation_id=?')
        .bind(generation,revision,kind,expiresAt,observedAt,id),
    ]);
  };
  await republish('alpha',2,expiry,expiry-D-1);
  assert.equal((await queue('alpha')).inserted,0);
  assert.equal((await read('alpha')).length,2);
  assert.ok((await read('alpha')).every(r=>r.generationAtPlan===1));

  // A retained original purchase can be superseded by a recovery candidate,
  // provided the actual observed replacement preserves the original cutoff.
  await republish('recovered',2,expiry,expiry-D-1);
  await run("UPDATE publication_jobs SET work_state='superseded' WHERE invitation_id='recovered' AND generation=1");
  assert.equal((await queue('recovered')).inserted,2);
  assert.ok((await read('recovered')).every(r=>r.expiresAtMs===expiry));

  // A later completed job with an extended cutoff under the same order proves
  // neither a new paid term nor an authorized renewal. Never queue for it.
  assert.equal((await queue('forged-renew')).inserted,2);
  await republish('forged-renew',2,expiry+D,expiry-D);
  assert.deepEqual(await read('forged-renew',expiry),[]);
  assert.deepEqual(await queue('forged-renew',expiry),{enabled:true,planned:0,inserted:0},
    'same-order extended expiry needs independently verified renewal authority');

  // Ownership change fences old rows; it does not infer a new payer or transfer
  // a notice. Same-term keys are not silently recreated under another identity.
  await run("UPDATE invitations SET owner_id='other-owner' WHERE id='alpha'");
  assert.deepEqual(await read('alpha'),[]);
  assert.equal((await queue('alpha')).inserted,0);
  const race = await api('/race',{enabled:true,invitationId:'race',nowMs:expiry-D,reminderOffsetsDays:[1]});
  assert.deepEqual(race,{enabled:true,planned:1,inserted:0},'scope changed before atomic insert');
  assert.deepEqual(await read('race'),[]);

  // Grace notices require explicit configured kinds; pending prior reminders
  // disappear from read as soon as their eligible clock interval ends.
  const boundaryNotices = ['grace-entered','grace-expired'];
  assert.deepEqual(await read('beta',expiry,{boundaryNotices}),[]);
  assert.equal((await queue('beta',expiry,{boundaryNotices})).inserted,1);
  assert.deepEqual((await read('beta',expiry,{boundaryNotices})).map(r=>r.kind),['grace-entered']);
  assert.equal((await queue('beta',expiry+15*D-1,{boundaryNotices})).inserted,0);
  assert.deepEqual((await read('beta',expiry+15*D-1,{boundaryNotices})).map(r=>r.kind),['grace-entered']);
  assert.deepEqual(await read('beta',expiry+15*D,{boundaryNotices}),[]);
  assert.equal((await queue('beta',expiry+15*D,{boundaryNotices})).inserted,1);
  assert.deepEqual((await read('beta',expiry+15*D,{boundaryNotices})).map(r=>r.kind),['grace-expired']);

  // Pending newer job denies old intents until fresh authoritative observation.
  await run("INSERT INTO publication_jobs (invitation_id,generation,request_key,kind,next_attempt_at,created_at) VALUES ('beta',2,'beta-withdraw','tombstone',?,?)",expiry,expiry);
  assert.deepEqual(await read('beta',expiry+15*D,{boundaryNotices}),[]);
  assert.equal((await queue('beta',expiry+15*D,{boundaryNotices})).planned,0);
  await run("UPDATE publication_jobs SET work_state='done' WHERE invitation_id='beta' AND generation=2");
  await run("UPDATE publication_live SET generation=2,revision_id=NULL,kind='tombstone',expires_at=NULL,observed_at=? WHERE invitation_id='beta'",expiry);
  assert.deepEqual(await read('beta',expiry+15*D,{boundaryNotices}),[]);
  assert.equal((await queue('beta',expiry+15*D,{boundaryNotices})).planned,0);
  assert.equal(await count(),12,'history is retained, never mistaken for delivered messages');
  assert.equal(await db.prepare('SELECT COUNT(*) n FROM invitations').first('n'),17,'never deletes site data');
});
