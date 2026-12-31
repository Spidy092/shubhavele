import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

// Use only existing directory SELECT and post-authorized render expressions.
// Never mount or change actual operator authorization.
const source=readFileSync(new URL('../workers/application/admin.mjs',import.meta.url),'utf8');
const piece=(start,end)=>{
 const i=source.indexOf(start),j=source.indexOf(end,i);
 assert.ok(i>=0&&j>i,start);return source.slice(i,j);
};
const htmlRoute=piece("  if (path === '/admin/customers'", "  if (path === '/admin/audit'");
const apiRoute=piece("  if (path === '/api/super-admin/customers')", "  if (path === '/api/super-admin/audit')");
const afterDenial=route=>{const lines=route.split('\n');const i=lines.findIndex(x=>x.trim().startsWith('if (denial)'));assert.ok(i>=0);return lines.slice(i+1).join('\n').trim().replace(/}\s*$/,'');};
const {htmlRead,apiRead}=new Function(
 piece('const escapeHtml','export function superAdminEnabled')+
 piece('async function queryCustomers','function renderDashboardHtml')+
 piece('function renderCustomersHtml','function renderAuditHtml')+
 '\nasync function htmlRead(env,url){'+afterDenial(htmlRoute)+'}\n'+
 'async function apiRead(env,url){'+afterDenial(apiRoute)+'}\nreturn {htmlRead,apiRead};'
)();
const schema=['0001_auth.sql','0002_invitations.sql'].map(name=>readFileSync(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8'));
const url=new URL('https://fictional.invalid/admin/customers/');
async function ddl(db,text){for(const sql of text.replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await db.prepare(sql).run();}
test('successful directory results remain correctly populated/empty, storage errors are explicitly unavailable',{timeout:90000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[{name:'fictional-directory',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const DB=await mf.getD1Database('DB','fictional-directory');
 for(const sql of schema)await ddl(DB,sql);
 async function reads(db,path=url){return Promise.all([htmlRead({DB:db},path),apiRead({DB:db},path)]);}
 await t.test('genuine empty success remains empty, not unavailable',async()=>{
  const [html,api]=await reads(DB);assert.equal(html.status,200);assert.match(await html.text(),/No matching customers found/);
  assert.equal(api.status,200);assert.deepEqual(await api.json(),{page:0,limit:25,customers:[]});
 });
 await DB.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,?,?)').bind('fictional-id','fictional@example.invalid','Fictional',1,1700000000000,1700000000000).run();
 await t.test('actual populated native D1 result preserves shape, filtered empty remains real',async()=>{
  const [html,api]=await reads(DB);assert.equal(html.status,200);assert.match(await html.text(),/fictional@example.invalid/);
  assert.equal(api.status,200);assert.deepEqual(await api.json(),{page:0,limit:25,customers:[{id:'fictional-id',email:'fictional@example.invalid',emailVerified:1,createdAt:1700000000000,invitations:0}]});
  const [fh,fa]=await reads(DB,new URL(url+'?q=not-a-match'));assert.equal(fh.status,200);assert.match(await fh.text(),/No matching customers found/);
  assert.equal(fa.status,200);assert.deepEqual((await fa.json()).customers,[]);
 });
 const cases=[
  ['reported failure with empty result',()=>({success:false,results:[]})],
  ['reported failure with partial result',()=>({success:false,results:[{email:'must-not-render@example.invalid'}]})],
  ['missing success flag',()=>({results:[]})],
  ['missing result',()=>({success:true})],
  ['non-array result',()=>({success:true,results:{}})],
  ['over-limit receipt',()=>({success:true,results:Array.from({length:27},()=>({email:'must-not-render@example.invalid'}))})],
  ['null result',()=>null],
  ['storage exception',()=>{throw Error('fictional storage failure');}],
 ];
 for(const [name,fault] of cases)await t.test(name+' yields private 503 on HTML and API',async()=>{
  let seen=0;
  // Forward only the actual fictional read, then inject a selected receipt fault.
  const db={prepare(sql){const stmt=DB.prepare(sql);return{bind(...args){const bound=stmt.bind(...args);return{async all(){const real=await bound.all();assert.equal(real.success,true);seen++;return fault(real);}}}};}};
  const [html,api]=await reads(db);
  assert.equal(seen,2);assert.equal(html.status,503);assert.equal(api.status,503);
  for(const r of [html,api])assert.equal(r.headers.get('cache-control'),'private, no-store');
  const markup=await html.text();assert.match(markup,/Customer directory unavailable/);assert.doesNotMatch(markup,/No matching customers found|must-not-render|fictional@example.invalid/);
  assert.deepEqual(await api.json(),{error:'operator_service_unavailable'});
 });
 // Genuine 0 is the D1 INTEGER boolean representation, never a truthy string.
 await DB.prepare('UPDATE user SET emailVerified=0 WHERE id=?').bind('fictional-id').run();
 await t.test('actual native zero verification renders Unverified and preserves numeric API value',async()=>{
  const [html,api]=await reads(DB);assert.equal(html.status,200);assert.match(await html.text(),/<td>Unverified<\/td>/);
  assert.equal(api.status,200);const row=(await api.json()).customers[0];
  assert.equal(row.emailVerified,0);assert.equal(row.invitations,0);
 });
 await t.test('malformed row fields do not become confirmed verification or invitation count',async()=>{
  const faults=[
   ['string verification zero',row=>({...row,emailVerified:'0'})],
   ['invalid verification integer',row=>({...row,emailVerified:2})],
   ['missing verification',row=>{const copy={...row};delete copy.emailVerified;return copy;}],
   ['negative count',row=>({...row,invitations:-1})],
   ['string count',row=>({...row,invitations:'0'})],
   ['fractional count',row=>({...row,invitations:0.5})],
  ];
  const results=[];
  for(const [label,mutate] of faults){
   let seen=0;
   const db={prepare(sql){const stmt=DB.prepare(sql);return{bind(...args){const bound=stmt.bind(...args);return{async all(){const real=await bound.all();assert.equal(real.success,true);assert.equal(real.results.length,1);assert.equal(real.results[0].emailVerified,0);seen++;return {...real,results:[mutate(real.results[0])]};}}}};}};
   const [html,api]=await reads(db);const markup=await html.text(),data=await api.json();
   assert.equal(seen,2);
   results.push({label,html:html.status,api:api.status,unavailable:markup.includes('Customer directory unavailable'),confirmed:markup.includes('<td>Verified</td>'),apiError:data.error});
  }
  console.log('Native row receipt observations '+JSON.stringify(results));
  assert.ok(results.every(x=>x.html===503&&x.api===503&&x.unavailable&&!x.confirmed&&x.apiError==='operator_service_unavailable'),JSON.stringify(results));
 });
 assert.equal((await DB.prepare('SELECT COUNT(*) n FROM user').first()).n,1,'fictional records unchanged');
});
