// Private staging artifact only: this writes no Cloudflare object, manifest,
// identity or public Pages asset. Never put output under public/ or dist/.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {PRINTABLE_EDITOR_ASSETS_V1} from '../workers/application/printable/private-editor-assets-v1.mjs';
const root=path.resolve(import.meta.dirname,'..');
const require=createRequire(import.meta.url);
// Linux directory descriptors are retained across asynchronous builds and
// all writes. Never resolve an output file through a mutable pathname.
// A trusted, owner-controlled staging parent is mandatory; unsupported
// descriptor semantics fail closed instead of falling back to path writes.
const directoryFlags=constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW;
const sameDirectory=(a,b)=>Boolean(a?.isDirectory()&&b?.isDirectory()&&a.dev===b.dev&&a.ino===b.ino);
export async function buildPrintablePrivateEditor(out){
 const requested=path.resolve(out),realRoot=await fs.realpath(root),inside=value=>value===realRoot||value.startsWith(realRoot+path.sep);
 if(process.platform!=='linux'||typeof constants.O_DIRECTORY!=='number'||typeof constants.O_NOFOLLOW!=='number'||typeof process.getuid!=='function')throw Error('private_artifact_descriptor_staging_requires_linux');
 if(requested===root||requested.startsWith(root+path.sep))throw Error('private_artifact_output_must_be_outside_checkout');
 const parent=await fs.realpath(path.dirname(requested)),dir=path.join(parent,path.basename(requested));
 if(inside(dir))throw Error('private_artifact_output_must_be_outside_checkout');
 let parentHandle,outputHandle,outputRef;const written=[];
 try{
  parentHandle=await fs.open(parent,directoryFlags);const parentIdentity=await parentHandle.stat(),parentRef='/proc/self/fd/'+parentHandle.fd;
  if(!parentIdentity.isDirectory()||parentIdentity.uid!==process.getuid()||(parentIdentity.mode&0o022)!==0||await fs.realpath(parentRef)!==parent)throw Error('private_artifact_parent_must_be_owner_controlled');
  const alias=path.join(parentRef,path.basename(dir));
  const existing=await fs.lstat(alias).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(existing&&(existing.isSymbolicLink()||!existing.isDirectory()))throw Error('private_artifact_output_must_be_empty_directory');
  if(!existing)await fs.mkdir(alias,{mode:0o700});
  outputHandle=await fs.open(alias,directoryFlags);outputRef='/proc/self/fd/'+outputHandle.fd;
  const outputIdentity=await outputHandle.stat();
  if(existing&&!sameDirectory(existing,outputIdentity))throw Error('private_artifact_output_changed');
  if((await fs.readdir(outputRef)).length)throw Error('private_artifact_output_must_be_empty_directory');
  if(outputIdentity.uid!==process.getuid()||(outputIdentity.mode&0o077)!==0)throw Error('private_artifact_output_must_be_private_directory');
  async function verifyDestination(){
   try{
    const [parentPath,parentResolved,targetPath,targetResolved]=await Promise.all([fs.lstat(parent),fs.realpath(parentRef),fs.lstat(alias),fs.realpath(outputRef)]);
    if(parentResolved!==parent||targetResolved!==dir||inside(targetResolved)||!sameDirectory(parentIdentity,parentPath)||!sameDirectory(outputIdentity,targetPath)||targetPath.uid!==process.getuid()||(targetPath.mode&0o077)!==0||(parentPath.mode&0o022)!==0)throw Error('private_artifact_output_changed');
   }catch{throw Error('private_artifact_output_changed');}
  }
  async function writeExact(name,data){
   await verifyDestination();
   // The kernel follows this descriptor to the already-open directory,
   // not the output alias. O_EXCL also rejects a preexisting/symlink file.
   const file=await fs.open(path.join(outputRef,name),constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
   written.push(name);
   try{await file.writeFile(data);}finally{await file.close();}
   await verifyDestination();
  }
  await verifyDestination();
 const result=await build({entryPoints:[path.join(root,'src/printable/normal/protected-entry.mjs')],bundle:true,sourcemap:false,write:false,minify:true,format:'esm',platform:'browser',target:'es2022',legalComments:'eof'});
 const fontPaths={
  display:'@fontsource-variable/cormorant-garamond/files/cormorant-garamond-latin-wght-normal.woff2',
  ui:'@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2',
  kannada:'@fontsource/noto-sans-kannada/files/noto-sans-kannada-kannada-400-normal.woff2'
 };
 const font=async name=>{const [scope,pkg,...sub]=name.split('/');let at=require.resolve(scope+'/'+pkg);while(path.basename(at)!==pkg){const next=path.dirname(at);if(next===at)throw Error('font_package_unavailable');at=next;}return fs.readFile(path.join(at,...sub));};
 const css=Buffer.concat(await Promise.all(['src/styles/base.css','src/printable/atelier.css','src/printable/normal/protected-entry.css'].map(async p=>Buffer.concat([await fs.readFile(path.join(root,p)),Buffer.from('\n')]))));
 const contents={script:result.outputFiles[0].contents,style:css};
 for(const [key,name] of Object.entries(fontPaths))contents[key]=await font(name);
 const assets={};
 for(const [key,data]of Object.entries(contents)){const sha256=createHash('sha256').update(data).digest('hex');assets[key]={sha256,bytes:data.byteLength};}
 if(Object.keys(assets).some(k=>assets[k].sha256!==PRINTABLE_EDITOR_ASSETS_V1[k].sha256||assets[k].bytes!==PRINTABLE_EDITOR_ASSETS_V1[k].bytes))throw Error('private_editor_build_pin_changed; independent_review_required');
 for(const [key,data] of Object.entries(contents))await writeExact(assets[key].sha256,data);
 await writeExact('asset-manifest.json',JSON.stringify(assets,null,2)+'\n');
 await verifyDestination();return assets;
 }catch(e){
  // Clean only files created by this invocation, through the original
  // pinned handle, never through a replacement alias.
  if(outputRef)for(const name of written)await fs.unlink(path.join(outputRef,name)).catch(()=>{});
  throw e;
 }finally{await outputHandle?.close();await parentHandle?.close();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(import.meta.filename)){
 if(process.argv.length!==3)throw Error('usage: node scripts/build-printable-private-editor.mjs /private/output/path');
 console.log(await buildPrintablePrivateEditor(process.argv[2]));
}
