import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Exercise only the actual HTML failure expression and ordinary presentation helpers.
// Never load the router, operator authorization, request entry point, or DB.
const source=readFileSync(new URL('../workers/application/admin.mjs',import.meta.url),'utf8');
const piece=(start,end)=>{
  const i=source.indexOf(start),j=source.indexOf(end,i);
  assert.ok(i>=0&&j>i,start);
  return source.slice(i,j);
};
const failure=piece('async function renderCustomerDirectoryRead','function renderAuditHtml')
  .match(/return asHtml\s*\?\s*(.*?)\s*:\s*json\(/s);
assert.ok(failure,'existing HTML failure expression');
const helper=source.includes('function renderCustomerDirectoryUnavailable(')
  ? piece('function renderCustomerDirectoryUnavailable','// Preserve a genuine empty result')
  : '';
const render=new Function('url',
  piece('const escapeHtml','const escapeLike')+
  piece('const BASE_STYLE','export function superAdminEnabled')+
  helper+
  '\nreturn '+failure[1]+';'
);
const origin='https://fictional.invalid';
const directory='/admin/customers/';
async function recovery(query){
  const response=render(new URL(directory+query,origin));
  assert.equal(response.status,503);
  const markup=await response.text();
  assert.match(markup,/Customer directory unavailable/);
  assert.doesNotMatch(markup,/No matching customers found/);
  assert.match(markup,/<a href="\/admin\/">Back to Super Admin<\/a>/);
  const link=markup.match(/<a href="([^"]+)">Reload customer directory<\/a>/);
  assert.ok(link,'retry link exists');
  assert.ok(link[1].startsWith(directory),'retry link is local to the directory');
  return new URL(link[1].replaceAll('&amp;','&'),origin);
}

test('unfiltered directory recovery keeps its existing local link',async()=>{
  const url=await recovery('');
  assert.equal(url.pathname,directory);
  assert.equal(url.search,'');
});

test('recovery retains same search and page after a failed read',async()=>{
  const q='fictional&<>"';
  const query='?'+new URLSearchParams({page:'3',q:' '+q+' ',unrelated:'ignore'});
  const url=await recovery(query);
  assert.equal(url.pathname,directory);
  assert.deepEqual([...url.searchParams],[['page','3'],['q',q]]);
});

test('recovery preserves existing bounds and first-value semantics',async()=>{
  const long='x'.repeat(100);
  const query='?'+new URLSearchParams([
    ['page','1000'],['page','2'],['q',' '+long+' '],['q','other'],['unknown','drop']
  ]);
  const url=await recovery(query);
  assert.deepEqual([...url.searchParams],[['page','1000'],['q','x'.repeat(80)]]);
});

test('out-of-range page and empty search retry the unfiltered directory',async()=>{
  const url=await recovery('?page=1001&q=%20%20&irrelevant=drop');
  assert.equal(url.search,'');
});

test('malformed page still preserves the valid search alone',async()=>{
  const url=await recovery('?page=invalid&q=fictional');
  assert.deepEqual([...url.searchParams],[['q','fictional']]);
});

test('directory failure provides labeled navigation and existing 44px wrapping link styles',async()=>{
  const response=render(new URL(directory+'?page=3&q=fictional',origin));
  assert.equal(response.status,503);
  const markup=await response.text();
  assert.match(markup,/<nav aria-label="Customer directory recovery"><a href="\/admin\/customers\/\?page=3&amp;q=fictional">Reload customer directory<\/a><a href="\/admin\/">Back to Super Admin<\/a><\/nav>/);
  assert.match(markup,/nav\{display:flex;flex-wrap:wrap;/);
  assert.match(markup,/nav a\{[^}]*display:inline-flex;[^}]*min-height:44px/);
});
