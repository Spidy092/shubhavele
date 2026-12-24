// Private staging artifact only: this writes no Cloudflare object, manifest,
// identity or public Pages asset. Never put output under public/ or dist/.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {PRINTABLE_EDITOR_ASSETS_V1} from '../workers/application/printable/private-editor-assets-v1.mjs';
const root=path.resolve(import.meta.dirname,'..');
const require=createRequire(import.meta.url);
export async function buildPrintablePrivateEditor(out){
 const requested=path.resolve(out),realRoot=await fs.realpath(root);
 const inside=value=>value===realRoot||value.startsWith(realRoot+path.sep);
 // Explicit private output with an existing parent; reject a symlink into
 // the checkout before mkdir and never overwrite prior artifact files.
 if(requested===root||requested.startsWith(root+path.sep))throw Error('private_artifact_output_must_be_outside_checkout');
 const parent=await fs.realpath(path.dirname(requested)),dir=path.join(parent,path.basename(requested));
 if(inside(dir))throw Error('private_artifact_output_must_be_outside_checkout');
 const existing=await fs.lstat(dir).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 if(existing&&(existing.isSymbolicLink()||!existing.isDirectory()||(await fs.readdir(dir)).length))throw Error('private_artifact_output_must_be_empty_directory');
 if(!existing)await fs.mkdir(dir);
 if(inside(await fs.realpath(dir)))throw Error('private_artifact_output_must_be_outside_checkout');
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
 for(const [key,data] of Object.entries(contents))await fs.writeFile(path.join(dir,assets[key].sha256),data,{flag:'wx'});
 await fs.writeFile(path.join(dir,'asset-manifest.json'),JSON.stringify(assets,null,2)+'\n',{flag:'wx'});
 return assets;
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(import.meta.filename)){
 if(process.argv.length!==3)throw Error('usage: node scripts/build-printable-private-editor.mjs /private/output/path');
 console.log(await buildPrintablePrivateEditor(process.argv[2]));
}
