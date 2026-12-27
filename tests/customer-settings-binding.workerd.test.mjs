import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

test('workerd dispatches Customer policy requests and never follows a redirect',async t=>{
  const paths=[
    'workers/application/customer-settings-binding.mjs',
    'workers/application/customer-settings-local.mjs',
    'workers/application/customer-policy-readers.mjs',
    'workers/application/customer-planning.mjs',
    'src/studio/assisted-suggestion-review.mjs'
  ];
  const modules=await Promise.all(paths.map(async path=>({
    type:'ESModule',path,contents:await readFile(new URL('../'+path,import.meta.url),'utf8')
  })));
  const compatibilityDate='2026-12-10';
  const mf=new Miniflare(convertV4MiniflareOptions({workers:[
    {name:'customer',compatibilityDate,serviceBindings:{CUSTOMER_POLICY_SERVICE:'publication'},
      bindings:{APP_ENV:'development',AUTH_LOCAL_DEV:'true',CUSTOMER_POLICY_PUBLICATION:'enabled'},
      modules:[{type:'ESModule',path:'fixture.mjs',contents:`
        import {boundCustomerSettings} from './workers/application/customer-settings-binding.mjs';
        export default {async fetch(request,env){
          const {reviewSuggestion}=boundCustomerSettings(env);
          const result=await reviewSuggestion({purpose:'wording'});
          return Response.json(result);
        }};
      `},...modules]},
    {name:'publication',compatibilityDate,modules:true,script:`
      let calls=0;
      export default {fetch(request){
        if(request.url!=='https://publication.internal/suggestions'||request.method!=='GET')
          return new Response(null,{status:404});
        if(++calls===2)return Response.redirect(request.url,302);
        return Response.json({observedAt:Date.now(),rows:['wording','translation','design'].map(
          name=>({key:'ai.'+name+'_enabled',value:false,revision:1,recordedAt:1}))});
      }};
    `}
  ]}));
  t.after(()=>mf.dispose());
  const read=async()=> (await mf.dispatchFetch('https://localhost/')).json();
  assert.deepEqual(await read(),{available:false,reason:'disabled'});
  assert.deepEqual(await read(),{available:false,reason:'settings-unavailable'});
  assert.deepEqual(await read(),{available:false,reason:'disabled'});
});
