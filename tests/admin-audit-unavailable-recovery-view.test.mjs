import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Only evaluate the fixed HTML failure expression, not the audit read, router or DB.
const source=readFileSync(new URL('../workers/application/admin.mjs',import.meta.url),'utf8');
const piece=(start,end)=>{
  const i=source.indexOf(start),j=source.indexOf(end,i);
  assert.ok(i>=0&&j>i,start);
  return source.slice(i,j);
};
const failure=piece('const auditUnavailable =','function validAuditEvent')
  .match(/\?\s*(htmlPage\([\s\S]*?\))\s*:\s*json\(/);
assert.ok(failure,'existing audit HTML failure expression');
const render=new Function(
  piece('const escapeHtml','const escapeLike')+
  piece('const BASE_STYLE','export function superAdminEnabled')+
  '\nreturn '+failure[1]+';'
);
test('audit failure preserves its truthful 503 and existing local destinations',async()=>{
  const response=render();
  assert.equal(response.status,503);
  const markup=await response.text();
  assert.match(markup,/Audit history unavailable/);
  assert.doesNotMatch(markup,/No audit entries recorded/);
  assert.match(markup,/<a href="\/admin\/audit\/">Reload audit history<\/a>/);
  assert.match(markup,/<a href="\/admin\/">Back to Super Admin<\/a>/);
});
test('audit failure provides labeled navigation and existing 44px wrapping link styles',async()=>{
  const response=render();
  const markup=await response.text();
  assert.match(markup,/<nav aria-label="Audit history recovery"><a href="\/admin\/audit\/">Reload audit history<\/a><a href="\/admin\/">Back to Super Admin<\/a><\/nav>/);
  assert.match(markup,/nav\{display:flex;flex-wrap:wrap;/);
  assert.match(markup,/nav a\{[^}]*display:inline-flex;[^}]*min-height:44px/);
});
