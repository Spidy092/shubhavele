import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { createBrowserApplicationLocaleSession } from '../src/lib/application-localization.mjs';
import { handleBusinessSettings } from '../workers/operator-access/settings/index.mjs';
import { APPLICATION_MESSAGE_INVENTORY } from '../workers/shared/application-message-inventory.mjs';
import {
  APPLICATION_LOCALE_KEY, projectApplicationLocaleSettings, applicationLocaleChoices,
  createApplicationLocaleSession, getApplicationMessage, formatCalendarDate,
  formatWallTime, formatEventInstant,
} from '../workers/shared/application-localization.mjs';

const mandatory = ['en', 'kn', 'hi'];
const settings = additional => ({ launch: mandatory, additional });
function memoryStorage() {
  const values = new Map();
  return { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v), values };
}

test('D03 projection recovers malformed settings to required launch locales; additional metadata is not invented', () => {
  const defaults = projectApplicationLocaleSettings();
  assert.equal(defaults.status, 'defaults');
  assert.deepEqual(defaults.registry.supported, mandatory);
  for (const invalid of [
    [], false, { launch: ['en','kn'], additional: ['ta'] },
    settings(['pt-BR','pt-br']), settings(['en']), settings(['bad!']),
    settings(Array(21).fill('ta')), { launch: mandatory }, { settings: [{key:'languages.launch',value:mandatory}] },
  ]) {
    const recovered = projectApplicationLocaleSettings(invalid);
    assert.equal(recovered.status, 'recovered');
    assert.deepEqual(recovered.registry.supported, mandatory);
    assert.ok(recovered.issues.length);
  }
  const ok = projectApplicationLocaleSettings(settings(['ta','pt-BR','zz-ZZ']));
  assert.equal(ok.status, 'configured');
  assert.deepEqual(ok.registry.supported, [...mandatory,'ta','pt-BR','zz-ZZ']);
  assert.deepEqual(applicationLocaleChoices(ok).slice(0,3).map(x => [x.code,x.label,x.lang]), [
    ['en','English','en'],['kn','ಕನ್ನಡ','kn'],['hi','हिन्दी','hi'],
  ]);
  assert.deepEqual(applicationLocaleChoices(ok)[4], {
    code:'pt-BR', label:'pt-BR', lang:null, dir:'auto', metadataStatus:'unreviewed',
  });
});

test('D03 explicit device preference round trips without account data; invalid selection and removed configuration do not overwrite', () => {
  const storage = memoryStorage(), config = settings(['pt-BR','ta']);
  const first = createApplicationLocaleSession({ settings: config, storage });
  assert.equal(first.selection.locale,'en');
  assert.equal(first.selection.status,'not-set');
  assert.equal(first.select('KN').ok,true);
  assert.equal(first.selection.locale,'kn');
  assert.deepEqual(JSON.parse(storage.getItem(APPLICATION_LOCALE_KEY)), { version:1, locale:'kn' });
  const second = createApplicationLocaleSession({ settings: config, storage });
  assert.equal(second.selection.locale,'kn');
  assert.equal(second.selection.status,'stored');
  assert.equal(second.select('PT_br').ok,true);
  assert.equal(second.selection.locale,'pt-BR');
  const chosen = storage.getItem(APPLICATION_LOCALE_KEY);
  assert.equal(second.select('fr').ok,false);
  assert.equal(second.select('kn-IN').ok,false); // regional fallback is not a new explicit choice
  assert.equal(second.select({locale:'kn'}).ok,false);
  assert.equal(storage.getItem(APPLICATION_LOCALE_KEY), chosen);
  assert.equal(second.selection.locale,'pt-BR');
  assert.equal(second.configure(settings([])).locale,'en');
  assert.equal(second.selection.status,'stored-preference-unavailable');
  assert.equal(second.selection.usedFallback,true);
  assert.equal(second.message('customer.draft.create').usedFallback,true);
  assert.equal(storage.getItem(APPLICATION_LOCALE_KEY), chosen);
  assert.equal(second.configure(config).locale,'pt-BR');
  assert.equal(second.selection.status,'stored');
  assert.deepEqual([...storage.values.keys()], [APPLICATION_LOCALE_KEY]);
});

test('D03 unavailable storage, malformed preferences and invalid configuration remain honest and recoverable', () => {
  const storage = memoryStorage();
  storage.setItem(APPLICATION_LOCALE_KEY,'{"version":1,"locale":"kn","email":"fictional@example.test"}');
  const malformed = createApplicationLocaleSession({settings:settings([]),storage});
  assert.equal(malformed.selection.locale,'en');
  assert.equal(malformed.selection.status,'invalid-stored-preference');
  assert.ok(storage.getItem(APPLICATION_LOCALE_KEY).includes('fictional@example.test')); // does not read or rewrite unrelated values
  const absent = createApplicationLocaleSession({settings:settings(['ta'])});
  assert.equal(absent.selection.status,'storage-unavailable');
  assert.equal(absent.select('ta').persisted,false);
  assert.equal(absent.selection.status,'session-only');
  assert.equal(absent.configure(settings([])).status,'session-preference-unavailable');
  assert.equal(absent.configure(settings(['ta'])).locale,'ta');
  const propertyBlocked = createBrowserApplicationLocaleSession({window:{get localStorage(){throw Error('denied')}}});
  assert.equal(propertyBlocked.selection.status,'storage-unavailable');
  assert.equal(propertyBlocked.select('hi').persisted,false);
  const blocked = createApplicationLocaleSession({storage:{getItem(){return null},setItem(){throw Error('disabled')}}});
  assert.equal(blocked.select('hi').persisted,false);
  assert.equal(blocked.selection.locale,'hi');
  assert.equal(blocked.message('auth.sign_in').locale,'en');
  assert.equal(blocked.selection.status,'session-only');
});

test('D03 message inventory keeps original English and pending translations separate; missing keys retain host content', () => {
  const config = projectApplicationLocaleSettings(settings(['pt-BR']));
  for (const selected of ['kn','hi','pt-br']) {
    const source = getApplicationMessage('customer.draft.save',selected,config);
    assert.equal(source.text,'Save changes');
    assert.equal(source.lang,'en');
    assert.equal(source.usedFallback,true);
    assert.equal(source.reason,'translation-missing');
    assert.equal(source.reviewStatus,'existing-english-source');
    const approved = getApplicationMessage('auth.sign_in',selected,config);
    assert.equal(approved.text,'Sign in');
    assert.equal(approved.lang,'en');
    assert.equal(approved.reviewStatus,'baseline-approved');
    assert.equal(approved.reason,selected==='pt-br'?'translation-missing':'translation-unreviewed');
    assert.equal(approved.usedFallback,true);
  }
  assert.equal(getApplicationMessage('customer.draft.save','en',config).usedFallback,false);
  assert.equal(getApplicationMessage('customer.draft.save','fr',config).reason,'locale-fallback');
  for (const missing of ['not.present','toString','constructor','__proto__',null]) assert.equal(getApplicationMessage(missing,'kn',config),null);
  const email = getApplicationMessage('email.verify.action','hi',config);
  assert.equal(email.kind,'template-fragment');
  assert.equal(email.text,'Verify your email');
  assert.equal(email.locale,'en');
  assert.equal(email.usedFallback,true);
  for (const row of Object.values(APPLICATION_MESSAGE_INVENTORY)) {
    assert.equal(row.locale,'en');
    assert.equal(row.translationApproval,'not-translated');
    assert.ok(row.text && row.path && row.line > 0);
  }
});

test('D03 date-only, wall time and event instant use deliberate formatting without moving facts or assuming zones', () => {
  const config = projectApplicationLocaleSettings(settings(['pt-BR','zz-ZZ','kn-ZZ']));
  for (const locale of ['en','kn','hi','pt-BR']) {
    const day = formatCalendarDate('2028-02-29',locale,config);
    assert.equal(day.text,new Intl.DateTimeFormat(locale,{dateStyle:'long',calendar:'gregory',timeZone:'UTC'}).format(new Date('2028-02-29T12:00:00Z')));
    assert.equal(day.locale,locale);
    assert.equal(day.usedFallback,false);
    const time = formatWallTime('00:15',locale,config);
    assert.equal(time.text,new Intl.DateTimeFormat(locale,{hour:'numeric',minute:'2-digit',calendar:'gregory',timeZone:'UTC'}).format(new Date('2000-01-01T00:15:00Z')));
    const instant = '2027-12-31T20:00:00.123Z';
    for (const timeZone of ['Asia/Kolkata','America/Los_Angeles','UTC']) {
      const timed = formatEventInstant(instant,timeZone,locale,config);
      assert.equal(timed.text,new Intl.DateTimeFormat(locale,{dateStyle:'long',timeStyle:'short',calendar:'gregory',timeZone}).format(new Date(instant)));
      assert.equal(timed.timeZone,timeZone);
    }
  }
  assert.notEqual(formatEventInstant('2027-12-31T20:00:00Z','Asia/Kolkata','en',config).text,
    formatEventInstant('2027-12-31T20:00:00Z','America/Los_Angeles','en',config).text);
  const unsupported = formatCalendarDate('2028-02-29','zz-ZZ',config);
  assert.equal(unsupported.locale,'en');
  assert.equal(unsupported.usedFallback,true);
  const regional = formatCalendarDate('2028-02-29','kn-ZZ',config);
  assert.equal(regional.locale,regional.resolvedLocale);
  assert.equal(regional.lang,regional.resolvedLocale);
  assert.equal(regional.usedFallback,regional.resolvedLocale.toLowerCase()!=='kn-zz');
  for (const value of ['0000-01-01','2027-02-29','2028-00-01','2028-01-01T00:00:00Z']) assert.throws(()=>formatCalendarDate(value,'en',config), /invalid_calendar_date/);
  for (const value of ['24:00','12:60','0:00','12:00:00']) assert.throws(()=>formatWallTime(value,'en',config), /invalid_wall_time/);
  for (const value of ['0000-01-01T15:00:00Z','2027-02-29T15:00:00Z','2027-01-01T15:00:00+05:30','2027-01-01T15:00:00','2027-01-01T24:00:00Z']) assert.throws(()=>formatEventInstant(value,'UTC','hi',config), /invalid_event_instant/);
  for (const zone of [undefined,'','+05:30','Asia/NotReal']) assert.throws(()=>formatEventInstant('2027-01-01T15:00:00Z',zone,'hi',config), /invalid_event_time_zone/);
});

test('D03 current UI inventory records immutable source anchors separately from historical email fragments', () => {
  const rows = Object.entries(APPLICATION_MESSAGE_INVENTORY);
  const ui = rows.filter(([, row]) => row.kind === 'ui');
  const fragments = rows.filter(([, row]) => row.kind === 'template-fragment');
  assert.equal(ui.length, 47);
  assert.equal(fragments.length, 3);
  for (const [, row] of ui) assert.equal(row.sourceRef, '10d50d593dd35134fd64229730fd9ce922141d88');
  for (const [, row] of fragments) assert.equal(row.sourceRef, 'fbad1ae8f9d39c810159d0aec9f75a4334860bf4');
  const shifted = {
    "customer.draft.create": 210,
    "customer.draft.template": 209,
    "customer.draft.title": 253,
    "customer.draft.message": 255,
    "customer.draft.date": 257,
    "customer.draft.time": 257,
    "customer.draft.venue": 260,
    "customer.draft.address": 261,
    "customer.draft.save": 273,
    "customer.draft.retry": 223,
    "customer.preview.open": 111,
    "customer.draft.discard": 111,
    "customer.save_date.retry_list": 200,
    "studio.booking.search": 803,
    "studio.booking.loading": 996,
    "studio.booking.status": 802
  };
  for (const [key, line] of Object.entries(shifted)) {
    assert.equal(APPLICATION_MESSAGE_INVENTORY[key].line, line, key);
  }
  for (const [, row] of rows) {
    assert.equal(row.locale, 'en');
    assert.equal(row.translationApproval, 'not-translated');
  }
});

// Exact native settings adapter; the locale layer consumes only its existing
// projected response. No other setting, role or schema is changed.
async function migrate(db, path) {
  let buf = '', inTrigger = false;
  for (const line of (await fs.readFile(path,'utf8')).split(/\r?\n/)) {
    const trimmed=line.trim();
    if (!trimmed || trimmed.startsWith('--')) continue;
    buf += line+'\n';
    if (/\bBEGIN\b/i.test(trimmed)) inTrigger=true;
    if (trimmed.endsWith(';') && (!inTrigger || /\bEND\s*;$/i.test(trimmed))) {
      await db.prepare(buf).run(); buf=''; inTrigger=false;
    }
  }
  if (buf.trim()) await db.prepare(buf).run();
}
test('D03 actual native settings list/update → locale choices → persisted preference, invalid duplicates leave the existing revision intact', async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({workers:[{
    name:'locale-fixture', modules:true, compatibilityDate:'2026-12-01',
    script:'export default {fetch(){return new Response()}}', d1Databases:['DB'],
  }]}));
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB','locale-fixture');
  for (const file of (await fs.readdir('workers/operator-access/migrations')).filter(x=>x.endsWith('.sql')).sort()) {
    await migrate(db,'workers/operator-access/migrations/'+file);
  }
  const subject='fixture-owner', before=Date.now()-60000;
  await db.prepare("INSERT INTO operator_subjects(subject,role,active,mfa_enrolled_at,enrolled_by,created_at) VALUES(?,'super_admin',1,?,'fixture',?)").bind(subject,before,before).run();
  await db.prepare("INSERT INTO operator_settings_scopes(subject,action,granted_by,granted_at) VALUES(?,'settings.read','fixture',?),(?,'settings.edit','fixture',?)").bind(subject,before,subject,before).run();
  const env={DB:db,OPERATOR_BUSINESS_SETTINGS_ENABLED:'true',OPERATOR_NATIVE_OWNER_ID:subject};
  const call=body=>handleBusinessSettings(new Request('https://operator.internal/business-settings',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({subject,issuedAt:Date.now()-5000,expiresAt:Date.now()+60000,...body}),
  }),env);
  const settingsBefore=await (await call({action:'list'})).json();
  const storage=memoryStorage(), session=createApplicationLocaleSession({settings:settingsBefore,storage});
  assert.deepEqual(session.choices().map(x=>x.code),mandatory);
  const update=value=>call({action:'update',key:'languages.additional',expectedRevision:1,operation:crypto.randomUUID(),reason:'correction',value});
  assert.equal((await update(['pt-BR','pt-br'])).status,400);
  assert.equal((await update(['ta','pt-BR'])).status,201);
  const settingsAfter=await (await call({action:'list'})).json();
  session.configure(settingsAfter);
  assert.deepEqual(session.choices().map(x=>x.code),[...mandatory,'ta','pt-BR']);
  assert.equal(session.select('PT_br').persisted,true);
  assert.equal(createApplicationLocaleSession({settings:settingsAfter,storage}).selection.locale,'pt-BR');
  assert.equal(session.message('customer.draft.saved').locale,'en');
  const beforeOther=settingsBefore.settings.filter(x=>x.key!=='languages.additional');
  const afterOther=settingsAfter.settings.filter(x=>x.key!=='languages.additional');
  assert.deepEqual(afterOther,beforeOther);
  assert.equal(settingsAfter.settings.find(x=>x.key==='languages.additional').revision,2);
});
