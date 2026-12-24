import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {verifyRetainedPack,writeRetainedPack} from '../tools/save-date-retained-pack.mjs';
import {SAVE_DATE_ASSETS,digestHex} from '../workers/application/save-date/renderer-v1.mjs';
const dist=process.env.SAVE_DATE_SOURCE_DIST,licenseRoot=process.env.SAVE_DATE_LICENSE_ROOT;
test('exact deterministic pinned retained art and font pack, licence and no-overwrite',async t=>{
 assert.ok(dist&&licenseRoot,'Set exact reviewed source dist and installed font licence root');
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'shv-retained-pack-'));t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 const first=await verifyRetainedPack(dist,licenseRoot),second=await verifyRetainedPack(dist,licenseRoot);
 assert.deepEqual(first.manifest,second.manifest);assert.equal(first.manifest.assets.length,21);assert.equal(first.manifest.licenses.length,3);assert.equal(first.manifest.assets.filter(a=>a.mime==='image/webp').length,7);assert.equal(first.manifest.assets.reduce((n,a)=>n+a.bytes,0),1102830);
 const target=path.join(tmp,'pack'),manifest=await writeRetainedPack(dist,licenseRoot,target);assert.deepEqual(manifest,first.manifest);
 assert.deepEqual(JSON.parse(await fs.readFile(path.join(target,'manifest.json'),'utf8')),manifest);
 for(const a of manifest.assets){const bytes=await fs.readFile(path.join(target,a.key));assert.equal(bytes.length,a.bytes);assert.equal(await digestHex(bytes),a.sha256)}
 for(const l of manifest.licenses){assert.equal(l.licence,'OFL-1.1');assert.equal(await digestHex(await fs.readFile(path.join(target,'licenses',l.filename))),l.sha256)}
 await assert.rejects(writeRetainedPack(dist,licenseRoot,target),/EEXIST/);assert.deepEqual(JSON.parse(await fs.readFile(path.join(target,'manifest.json'),'utf8')),manifest);
});
test('one altered byte or missing pinned asset blocks complete local package before output exists',async t=>{
 assert.ok(dist&&licenseRoot);
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'shv-retained-pack-red-'));t.after(()=>fs.rm(tmp,{recursive:true,force:true}));
 const clone=path.join(tmp,'source');await fs.mkdir(clone);
 for(const info of Object.values(SAVE_DATE_ASSETS)){const src=path.join(dist,info.source),dest=path.join(clone,info.source);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(src,dest)}
 const info=Object.values(SAVE_DATE_ASSETS)[0],file=path.join(clone,info.source),orig=await fs.readFile(file);
 const altered=Buffer.from(orig);altered[altered.length-1]^=1;await fs.writeFile(file,altered);
 const out=path.join(tmp,'must-not-exist');await assert.rejects(writeRetainedPack(clone,licenseRoot,out),/Retained asset mismatch/);await assert.rejects(fs.stat(out),/ENOENT/);
 await fs.unlink(file);await assert.rejects(writeRetainedPack(clone,licenseRoot,out),/ENOENT/);await assert.rejects(fs.stat(out),/ENOENT/);
});


test('truncated or modified font licence fails even with exact metadata/version and OFL title',async t=>{
 assert.ok(dist&&licenseRoot);const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'shv-retained-licence-red-'));t.after(()=>fs.rm(tmp,{recursive:true,force:true}));const clone=path.join(tmp,'deps');await fs.mkdir(clone);
 const pack=await verifyRetainedPack(dist,licenseRoot);
 for(const l of pack.manifest.licenses){const dest=path.join(clone,l.package);await fs.mkdir(dest,{recursive:true});await fs.copyFile(path.join(licenseRoot,l.package,'package.json'),path.join(dest,'package.json'));await fs.copyFile(path.join(licenseRoot,l.package,'LICENSE'),path.join(dest,'LICENSE'))}
 const target=path.join(clone,'@fontsource/noto-sans-kannada/LICENSE'),original=await fs.readFile(target),out=path.join(tmp,'must-not-exist');
 await fs.writeFile(target,'SIL OPEN FONT LICENSE\n');await assert.rejects(writeRetainedPack(dist,clone,out),/Complete reviewed font licence hash mismatch/);await assert.rejects(fs.stat(out),/ENOENT/);
 const changed=Buffer.from(original);changed[changed.length-1]^=1;await fs.writeFile(target,changed);await assert.rejects(writeRetainedPack(dist,clone,out),/Complete reviewed font licence hash mismatch/);await assert.rejects(fs.stat(out),/ENOENT/);
});
