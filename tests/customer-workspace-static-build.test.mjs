import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {packageCustomerWorkspaceArtifact,verifyCustomerWorkspaceArtifact,customerWorkspaceStaticBuild} from '../src/lib/customer-workspace-static-build.mjs';

const source=fileURLToPath(new URL('../public/app/studio.js',import.meta.url));
const digest=b=>createHash('sha256').update(b).digest('hex');

test('exact raw Customer public file packages deterministically, with other output untouched and drift denied',{timeout:60000},async t=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'customer-static-build-'));
 t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 const original=await fs.readFile(source);
 const create=async(label,content=original)=>{
  const dir=path.join(tmp,label),app=path.join(dir,'app');
  await fs.mkdir(app,{recursive:true});await fs.writeFile(path.join(app,'studio.js'),content);
  // Fictional adjacent artifacts are only non-target controls.
  await fs.writeFile(path.join(app,'index.html'),'<p>Fixture untouched</p>');
  await fs.writeFile(path.join(app,'design-copy.js'),'export const fixture = true;\n');
  return {dir,url:pathToFileURL(dir),target:path.join(app,'studio.js')};
 };
 const A=await create('default'),B=await create('alternate-output');
 assert.equal(customerWorkspaceStaticBuild().name,'shubhavele-customer-static-module');
 assert.equal(typeof customerWorkspaceStaticBuild().hooks['astro:build:done'],'function');
 console.log('CUSTOMER_STATIC_UNIT raw artifact rejection');
 await assert.rejects(verifyCustomerWorkspaceArtifact(A.url),/not the deterministic configured transform/);
 console.log('CUSTOMER_STATIC_UNIT raw rejected; package two destinations');
 const a=await packageCustomerWorkspaceArtifact(A.url),b=await packageCustomerWorkspaceArtifact(B.url);
 console.log('CUSTOMER_STATIC_UNIT two destinations packaged');
 assert.deepEqual(a,b);assert.equal(a.version,'0.28.2');assert.equal(a.sourceBytes,original.length);
 const bytes=await fs.readFile(A.target);
 assert.ok(bytes.equals(await fs.readFile(B.target)),'Packaged destinations have different bytes');assert.ok(bytes.length<original.length);
 assert.equal(a.sourceSha256,digest(original));assert.equal(a.servedSha256,digest(bytes));
 assert.equal(a.servedBytes,bytes.length);assert.deepEqual(await verifyCustomerWorkspaceArtifact(A.url),a);
 console.log('CUSTOMER_STATIC_UNIT read-only deterministic verification complete');
 // Retain exact historic native #1196 output parity for its source while
 // allowing future reviewed Customer source revisions under the same contract.
 if(a.sourceSha256==='70415cf1fff3f23f4b9316fb17d96351ad1bb685926e6b5f1548509090876ff3'){
  assert.equal(a.sourceBytes,277597);assert.equal(a.servedBytes,172782);
  assert.equal(a.servedSha256,'46f0f571ef9b9b38a125b8001d2a082e835b6c091926a2bc0de4260141b8c1bf');
 }
 for(const dir of [A,B]){
  assert.equal(await fs.readFile(path.join(dir.dir,'app','index.html'),'utf8'),'<p>Fixture untouched</p>');
  assert.equal(await fs.readFile(path.join(dir.dir,'app','design-copy.js'),'utf8'),'export const fixture = true;\n');
  assert.deepEqual((await fs.readdir(path.join(dir.dir,'app'))).sort(),['design-copy.js','index.html','studio.js']);
 }
 console.log('CUSTOMER_STATIC_UNIT reject already packaged output, drift and symlink');
 await assert.rejects(packageCustomerWorkspaceArtifact(A.url),/Expected Astro raw Customer public file/);
 assert.ok((await fs.readFile(A.target)).equals(bytes),'Rejected repeat changed the output');
 const drift=await create('drift',Buffer.from('export const fixture = false;\n'));
 await assert.rejects(packageCustomerWorkspaceArtifact(drift.url),/Expected Astro raw Customer public file/);
 assert.ok((await fs.readFile(drift.target)).equals(Buffer.from('export const fixture = false;\n')),'Rejected drift changed the output');
 const link=await create('unsafe-symlink');await fs.unlink(link.target);await fs.symlink(source,link.target);
 await assert.rejects(packageCustomerWorkspaceArtifact(link.url),/must stay in the actual output directory/);
 assert.ok((await fs.readFile(source)).equals(original),'Customer source bytes were changed');
 console.log('CUSTOMER_STATIC_UNIT all protection checks complete');
});
