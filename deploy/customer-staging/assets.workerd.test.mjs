import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

test('staging routes retain noindex, deny private paths and return real 404s', async t => {
  const settings = JSON.parse(await readFile(new URL('wrangler.jsonc', import.meta.url), 'utf8'));
  const {outputFiles} = await build({
    entryPoints:[fileURLToPath(new URL(settings.main, import.meta.url))],
    bundle:true, platform:'node', format:'esm', write:false,
    external:['cloudflare:workers'],
  });
  const mf = new Miniflare({telemetry:{enabled:false}, workers:[{config:{
    name:settings.name,
    compatibilityDate:settings.compatibility_date,
    compatibilityFlags:settings.compatibility_flags,
    env:{...Object.fromEntries(Object.entries(settings.vars).map(([name,value]) => [name,{type:"text",value}])), ASSETS:{type:"assets"}},
    assets:{
      directory:fileURLToPath(new URL(settings.assets.directory + '/', import.meta.url)),
      hasUserWorker:true,
      runWorkerFirst:settings.assets.run_worker_first,
      notFoundHandling:settings.assets.not_found_handling,
    },
    manifest:{mainModule:'entry.js', modules:{'entry.js':{type:'esm', contents:outputFiles[0].text}}},
  }}]});
  t.after(() => mf.dispose());
  const request = (path,method) => mf.dispatchFetch(settings.vars.APP_ORIGIN + path, {method});
  const cases = [['/',200],['/robots.txt',200],['/research/competitors/',404],['/product-readiness/',404],
    ['/sitemap.xml',404],['/not-a-real-route/',404],['/api/templates',200],['/api/auth/capabilities',200]];
  for (const method of ['GET','HEAD']) {
    for (const [path, status] of cases) {
      const response = await request(path,method);
      assert.equal(response.status,status,path);
      assert.equal(response.headers.get('x-robots-tag'),'noindex, nofollow',path);
      assert.equal(response.headers.get('cache-control'),'no-store',path);
      const body = await response.text();
      if (method === 'HEAD') assert.equal(body,'');
      else if (path === '/robots.txt') assert.equal(body,'User-agent: *\nDisallow: /\n');
      else if (path === '/not-a-real-route/') assert.match(body,/Page not found/);
    }
  }
});
