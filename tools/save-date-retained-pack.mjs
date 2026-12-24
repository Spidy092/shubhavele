import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {SAVE_DATE_ASSETS,assetKey,digestHex} from '../workers/application/save-date/renderer-v1.mjs';
import {SAVE_DATE_V1_PINS} from '../src/lib/save-date-draft-contract.mjs';
const fontLicenses=Object.freeze({
 '@fontsource-variable/cormorant-garamond':'732f37009943e7f4378cf37113c9bcc4716af002a8583511aa91ed5d37683e73',
 '@fontsource-variable/dm-sans':'6fbd040a29c2037a765dfb9f2561e9965b5c95c6dcb5dce516089d63d5f17af7',
 '@fontsource/noto-sans-kannada':'9c599f3447330d7339871ffeb177d9f4c87a5bf4ead932b8705ae055990adf96'
});
const fontPackages=Object.keys(fontLicenses);
function inside(root,relative){const target=path.resolve(root,relative);if(!target.startsWith(root+path.sep))throw new Error('Asset path escapes reviewed source');return target}
export async function verifyRetainedPack(dist,licenseRoot){
 const directory=await fs.realpath(dist),licensesDir=await fs.realpath(licenseRoot),assets=[],licenses=[];
 for(const [sha,info] of Object.entries(SAVE_DATE_ASSETS).sort(([a],[b])=>a.localeCompare(b))){
  const file=await fs.realpath(inside(directory,'.'+info.source));if(!file.startsWith(directory+path.sep))throw new Error('Reviewed asset symlink escapes source dist');
  const bytes=await fs.readFile(file);if(bytes.byteLength!==info.bytes||await digestHex(bytes)!==sha||sha!==info.sha256)throw new Error('Retained asset mismatch: '+info.source);
  assets.push({key:assetKey(sha),sha256:sha,mime:info.mime,bytes:bytes.byteLength,sourcePath:info.source,data:bytes})
 }
 for(const name of fontPackages){const metadata=JSON.parse(await fs.readFile(inside(licensesDir,name+'/package.json'),'utf8'));if(metadata.name!==name||metadata.license!=='OFL-1.1'||metadata.version!=='5.3.0')throw new Error('Font licence/version requires re-review: '+name);const data=await fs.readFile(inside(licensesDir,name+'/LICENSE'));const sha=await digestHex(data);if(sha!==fontLicenses[name])throw new Error('Complete reviewed font licence hash mismatch: '+name);licenses.push({package:name,version:metadata.version,licence:metadata.license,filename:name.replace(/^@/,'').replace('/','-')+'-OFL.txt',sha256:sha,data})}
 const manifest={kind:'shubhavele-save-date-retained-assets',pins:SAVE_DATE_V1_PINS,assets:assets.map(({data,...a})=>a),licenses:licenses.map(({data,...l})=>l)};
 return {manifest,assets,licenses}
}
/** Writes a NEW local pack only after checking every original byte and font licence;
 * no network, upload, provider credentials, storage plan or deployment. */
export async function writeRetainedPack(dist,licenseRoot,destination){
 const pack=await verifyRetainedPack(dist,licenseRoot),out=path.resolve(destination);
 await fs.mkdir(out,{recursive:false}); // refuses even an existing empty directory
 try{await fs.mkdir(path.join(out,'save-date-assets','v1'),{recursive:true});await fs.mkdir(path.join(out,'licenses'));for(const a of pack.assets)await fs.writeFile(inside(out,a.key),a.data,{flag:'wx'});for(const l of pack.licenses)await fs.writeFile(inside(out,'licenses/'+l.filename),l.data,{flag:'wx'});await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify(pack.manifest,null,2)+'\n',{flag:'wx'})}catch(error){ // only our newly-created directory, never a prior pack
  await fs.rm(out,{recursive:true,force:true});throw error
 }
 return pack.manifest
}
async function cli(args){
 if(args.length!==4&&args.length!==6)throw new Error('Use --dist <reviewed-dist> --license-root <installed-node_modules> [--out <new-local-directory>]');
 const values={};for(let i=0;i<args.length;i+=2){const key=args[i];if(!['--dist','--license-root','--out'].includes(key)||Object.hasOwn(values,key))throw new Error('Unknown or duplicate option');values[key]=args[i+1]}
 if(!values['--dist']||!values['--license-root'])throw new Error('Reviewed dist and font dependency licence roots required');
 const manifest=values['--out']?await writeRetainedPack(values['--dist'],values['--license-root'],values['--out']):(await verifyRetainedPack(values['--dist'],values['--license-root'])).manifest;
 console.log(JSON.stringify(manifest,null,2));
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url)cli(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});

