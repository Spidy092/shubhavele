import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// The existing inert customer-directory HTML renderer only. No DB, router,
// authorization, query operation or real customer data.
const source=readFileSync(new URL('../workers/application/admin.mjs',import.meta.url),'utf8');
const piece=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)};
const render=Function(piece('const escapeHtml','const escapeLike')+piece('const fmtTime','const json')+piece('const BASE_STYLE','export function superAdminEnabled')+piece('function renderCustomersHtml','function renderCustomerDirectoryUnavailable')+';return renderCustomersHtml')();
async function html(data){const r=render(data);assert.equal(r.status,200);return r.text()}
test('an empty later page does not claim no matches and can return to first page with current query',async()=>{
 const q='fictional&<>"',markup=await html({page:17,q,customers:[],hasMore:false});
 assert.match(markup,/No customers on this page/);assert.doesNotMatch(markup,/No matching customers found/);
 const link=markup.match(/<a href="([^"]+)">First page<\/a>/);assert.ok(link);
 const u=new URL(link[1].replaceAll('&amp;','&'),'https://fictional.invalid');
 assert.equal(u.pathname,'/admin/customers/');assert.deepEqual([...u.searchParams],[['page','0'],['q',q]]);
 assert.match(markup,/Previous page/);assert.doesNotMatch(markup,/>Next page<\/a>/);
 assert.match(markup,/<nav aria-label="Customer directory pages">/);
});
test('an empty unfiltered later page returns to first page without an invented query',async()=>{
 const markup=await html({page:1000,q:'',customers:[],hasMore:false});
 assert.match(markup,/href="\/admin\/customers\/\?page=0">First page<\/a>/);
 assert.match(markup,/href="\/admin\/customers\/\?page=999">Previous page<\/a>/);
});
test('the first page empty wording and existing search behavior remain unchanged',async()=>{
 const markup=await html({page:0,q:'fictional',customers:[],hasMore:false});
 assert.match(markup,/No matching customers found/);assert.doesNotMatch(markup,/>First page<\/a>|>Previous page<\/a>/);
 assert.match(markup,/name="q" maxlength="80" value="fictional"/);
});
test('a populated later page keeps the existing next and previous links without changing rows',async()=>{
 const markup=await html({page:3,q:'fictional',customers:[{id:'fictional-id',email:'fictional@example.invalid',emailVerified:true,invitations:2,createdAt:1700000000000}],hasMore:true});
 assert.match(markup,/fictional@example.invalid/);assert.match(markup,/>Verified<\/td>/);
 assert.match(markup,/page=2&amp;q=fictional">Previous page/);assert.match(markup,/page=4&amp;q=fictional">Next page/);
 assert.doesNotMatch(markup,/>First page<\/a>|No customers on this page/);
});
