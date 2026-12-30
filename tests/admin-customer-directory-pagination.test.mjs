import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

// Test the exact existing directory query and HTML renderer without mounting
// or widening the protected legacy customer.read route.
const source=readFileSync(new URL('../workers/application/admin.mjs',import.meta.url),'utf8');
const piece=(start,end)=>{
 const i=source.indexOf(start),j=source.indexOf(end,i);
 assert.ok(i>=0&&j>i,start);return source.slice(i,j);
};
const {queryCustomers,renderCustomersHtml}=new Function(
 piece('const escapeHtml','const json')+
 piece('const BASE_STYLE','export function superAdminEnabled')+
 piece('async function queryCustomers','function renderDashboardHtml')+
 piece('function renderCustomersHtml','function renderAuditHtml')+
 '\nreturn {queryCustomers,renderCustomersHtml};'
)();
const origin='https://fictional.invalid/admin/customers/';
const schema=['0001_auth.sql','0002_invitations.sql'].map(name=>readFileSync(new URL('../workers/application/migrations/'+name,import.meta.url),'utf8'));
async function ddl(db,text){for(const sql of text.replace(/--[^\n]*/g,'').split(';').filter(s=>s.trim()))await db.prepare(sql).run();}
const view=async(db,params={})=>{
 const u=new URL(origin);for(const [k,v] of Object.entries(params))u.searchParams.set(k,String(v));
 const data=await queryCustomers(db,u);assert.equal(data.limit,25);assert.ok(data.customers.length<=25);
 const response=renderCustomersHtml(data);assert.equal(response.status,200);
 return {data,html:await response.text()};
};
const next=html=>html.includes('>Next page</a>');
const prev=html=>html.includes('>Previous page</a>');
test('legacy scoped directory paging uses truthful matching lookahead without exposing an extra record',{timeout:90000},async t=>{
 const mf=new Miniflare(convertV4MiniflareOptions({cf:false,workers:[{name:'fictional-directory',modules:true,compatibilityDate:'2026-12-10',script:'export default {fetch(){return new Response()}}',d1Databases:['DB']}]}));
 t.after(()=>mf.dispose());const db=await mf.getD1Database('DB','fictional-directory');
 for(const sql of schema)await ddl(db,sql);
 const date=1700000000000;
 const seed=(id,email,at=date)=>db.prepare('INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,?,?)').bind(id,email,'Fictional',at,at);
 // Exactly 50 matches with two groups of 25; tied timestamps preserve ID tie break.
 await db.batch(Array.from({length:50},(_,i)=>seed('fictional-'+String(i).padStart(2,'0'),(i<25?'alpha-':'beta-')+i+'@example.invalid')));
 const first=await view(db);
 assert.equal(first.data.page,0);assert.equal(first.data.customers.length,25);
 assert.deepEqual(first.data.customers.map(x=>x.id),Array.from({length:25},(_,i)=>'fictional-'+String(i).padStart(2,'0')));
 assert.equal(next(first.html),true);assert.equal(prev(first.html),false);
 assert.match(first.html,/href="\/admin\/customers\/\?page=1">Next page/);
 assert.doesNotMatch(first.html,/fictional-25|beta-25@example.invalid/, 'lookahead never reaches HTML');
 const exactLast=await view(db,{page:1});
 assert.equal(exactLast.data.customers.length,25);
 assert.deepEqual(exactLast.data.customers.map(x=>x.id),Array.from({length:25},(_,i)=>'fictional-'+String(i+25).padStart(2,'0')));
 assert.equal(next(exactLast.html),false,'exact-size final page must not link to an empty next page');
 assert.equal(prev(exactLast.html),true);
 const filtered=await view(db,{q:'alpha-'});
 assert.equal(filtered.data.customers.length,25);assert.equal(next(filtered.html),false);
 assert.ok(filtered.data.customers.every(x=>x.email.startsWith('alpha-')));
 const empty=await view(db,{q:'no-fictional-match'});
 assert.equal(empty.data.customers.length,0);assert.equal(next(empty.html),false);assert.match(empty.html,/No matching customers found/);
 await seed('fictional-literal','literal%_@example.invalid',date+1).run();
 const literal=await view(db,{q:'%_'});
 assert.deepEqual(literal.data.customers.map(x=>x.id),['fictional-literal']);
 // Existing hard page bound is 1000. Even with one additional matching row,
 // its page must not create a link that normalizes the next request to page 0.
 await db.prepare(`WITH RECURSIVE seq(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM seq WHERE n<25025)
   INSERT INTO user(id,email,name,emailVerified,createdAt,updatedAt)
   SELECT 'cap-'||printf('%05d',n),'cap-'||n||'@example.invalid','Fictional',1,?,? FROM seq`).bind(date,date).run();
 const cap=await view(db,{q:'cap-',page:1000});
 assert.equal(cap.data.page,1000);assert.equal(cap.data.customers.length,25);
 assert.equal(next(cap.html),false,'existing hard bound must not wrap to first page');
 assert.match(cap.html,/page=999&amp;q=cap-/);
 assert.doesNotMatch(cap.html,/cap-25025(?:@|<\/)/,'lookahead record never exposed');
 const count=(await db.prepare('SELECT COUNT(*) n FROM user').first()).n;
 assert.equal(count,25077,'directory reads do not modify fictional rows');
 console.log('Native directory: 25+25 exact pages, filter boundary, empty, literal query, hard1000; max25 returned');
});
