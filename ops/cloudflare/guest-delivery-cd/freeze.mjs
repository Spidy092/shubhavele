// Offline only. This program never makes a provider request or promotes traffic.
import { readFile, mkdir, writeFile, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve, relative, dirname, basename, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export const ENTRY = 'workers/delivery/index.mjs';
export const CONFIG = 'ops/cloudflare/apex-primary-locked/wrangler.delivery.json';
export const TARGET = 'shubhavele-live-delivery';
const ROUTES = ['https://live.shubhavele.life/i/*', 'https://shubhavele.life/i/*'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = () => { throw new Error('Guest delivery configuration escaped its recorded boundary'); };
const fields = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());

export function reviewConfig(config) {
  if (!fields(config,['name','main','compatibility_date','workers_dev','preview_urls','r2_buckets','account_id','routes']) ||
      config.name !== TARGET || config.main !== '../../../' + ENTRY ||
      config.compatibility_date !== '2026-12-01' || config.workers_dev !== false ||
      config.preview_urls !== false || !/^[a-f0-9]{32}$/.test(config.account_id) ||
      !Array.isArray(config.r2_buckets) || config.r2_buckets.length !== 1 ||
      !fields(config.r2_buckets[0],['binding','bucket_name']) ||
      config.r2_buckets[0].binding !== 'PUBLISHED_HTML' ||
      config.r2_buckets[0].bucket_name !== 'shubhavele-live-published-html' ||
      !Array.isArray(config.routes) || config.routes.length !== 2 ||
      JSON.stringify(config.routes.map(x=>x.pattern).sort()) !== JSON.stringify(ROUTES) ||
      config.routes.some(x=>!fields(x,['pattern','zone_id']) || !/^[a-f0-9]{32}$/.test(x.zone_id)) ||
      config.routes[0].zone_id !== config.routes[1].zone_id) fail();
  return {target:TARGET,routes:ROUTES,binding:'PUBLISHED_HTML'};
}

export function assertOutside(root,out) {
  const rel = relative(root,out);
  if (!(rel === '..' || rel.startsWith('..'+sep) || isAbsolute(rel)))
    throw new Error('Use a fresh runner-temporary path outside the checkout');
}

export async function freeze({root,out,revision}) {
  root = await realpath(root);
  out = resolve(await realpath(dirname(resolve(out))),basename(out));
  assertOutside(root,out);
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('Invalid source commit');
  const configBytes = await readFile(resolve(root,CONFIG));
  const scope = reviewConfig(JSON.parse(configBytes));
  const source = await readFile(resolve(root,ENTRY));
  const result = await build({absWorkingDir:root,entryPoints:[ENTRY],bundle:true,write:false,
    format:'esm',platform:'neutral',metafile:true,legalComments:'none'});
  if (Object.keys(result.metafile.inputs).length !== 1 || !result.metafile.inputs[ENTRY] ||
      Object.values(result.metafile.outputs).some(x=>x.imports.length) ||
      result.outputFiles.length !== 1) throw new Error('Guest delivery must remain standalone');
  const artifact = result.outputFiles[0].contents;
  const manifest = {schema:1,revision,scope,productionVerified:false,releaseEligible:false,
    sourceSha256:sha(source),configSha256:sha(configBytes),artifactSha256:sha(artifact)};
  await mkdir(out,{recursive:false});
  await writeFile(resolve(out,'index.mjs'),artifact,{flag:'wx'});
  await writeFile(resolve(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../../../',import.meta.url));
  const out = process.argv[2];
  if (!out) throw new Error('Provide a new local artifact directory');
  const git = (...args) => execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  const revision = git('rev-parse','HEAD');
  if (git('status','--porcelain','--untracked-files=no')) throw new Error('Tracked worktree is not clean');
  const path = resolve(out);
  await freeze({root,out:path,revision});
}
