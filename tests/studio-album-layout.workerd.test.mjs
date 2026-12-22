import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

test('local Workerd D1 keeps an approved layout immutable across guest-free fixture requests',async()=>{
 const studio='fixture-studio',project='fixture-project',gallery='fixture-gallery',grant='fixture-grant';
 const actor='fixture-editor',reviewer='fixture-reviewer',stamp='2026-12-22T01:00:00Z',photo='sha256:'+('b'.repeat(64));
 const item={assetId:photo,fileName:'fixture.jpg',ceremony:'Fictional event'};
 const album={id:'fixture-album',studioId:studio,projectId:project};
 const pin={actor,album,galleryId:gallery,version:1,
   manifest:{studio,project,gallery,revision:1,approvedAt:stamp,records:[{...item,sourceSHA256:photo.slice(7)}]},
   originals:[{studioId:studio,projectId:project,assetId:photo,versionId:photo,kind:'verified-original',
     sourceRef:'synthetic:original',sha256:photo.slice(7)}]};
 const entry={type:'ESModule',path:'harness.mjs',contents:`
  import {persistApprovedAlbumSelection} from './service/album-selection-pin.mjs';
  import {album, draftSnapshot, setFrame} from './album/model.mjs';
  import {approveFixtureAlbumLayout,readFixtureAlbumLayout,saveFixtureAlbumLayout} from './service/album-layout-fixture.mjs';
  const selection=${JSON.stringify(pin)};
  export default {async fetch(req,env){
    try{
      const state=album('Fictional test album');
      state.spreads[0].id='fixture-spread';
      for(const side of ['left','right'])setFrame(state.spreads[0][side],0,selection.originals[0].assetId);
      const path=new URL(req.url).pathname, input={db:env.DB,album:selection.album,actor:selection.actor};
      let out;
      if(path==='/pin')out=await persistApprovedAlbumSelection({...selection,db:env.DB});
      else if(path==='/save'){const data=await req.json();out=await saveFixtureAlbumLayout({...input,
        expectedRevision:data.base,layout:{...draftSnapshot(state),title:data.title}})}
      else if(path==='/approve'){const {revision,layoutSha256}=await req.json();out=await approveFixtureAlbumLayout({...input,
        revision,layoutSha256,actor:${JSON.stringify(reviewer)}})}
      else out=await readFixtureAlbumLayout({...input,revision:path==='/history'?1:null});
      return Response.json(out);
    }catch(error){return Response.json({code:error.code??'FIXTURE_ERROR',message:error.message},{status:409})}
  }};`};
 const modules=[entry,...await Promise.all(['album/model.mjs','service/album-selection-pin.mjs','service/album-source.mjs',
   'service/approved-album-intake.mjs','service/album-layout-fixture.mjs'].map(async path=>({type:'ESModule',path,
   contents:await readFile(new URL('../studio-source/'+path,import.meta.url),'utf8')})))];
 const outbound=[];
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
   name:'synthetic-album',compatibilityDate:'2026-12-01',modules,d1Databases:{DB:'layout-fixture'},outboundService:'layout-no-egress'
 },{name:'layout-no-egress',compatibilityDate:'2026-12-01',modules:true,script:
   'export default {fetch(req,env){return env.CAPTURE.fetch(req)}}',
   serviceBindings:{CAPTURE(req){outbound.push(req.url);return new Response('Blocked',{status:502})}}}]}));
 try{
   const db=await mf.getD1Database('DB','synthetic-album');
   for(const file of ['migrations/0001_photo_studio.sql','migrations/0002_private_review.sql',
     'review-schema/album-selection-pins.sql','review-schema/album-layout-fixture.sql']){
      const source=await readFile(new URL('../studio-source/service/'+file,import.meta.url),'utf8');
      const statements=source.replace(/^\s*--.*$/gm,'').split(/;[ \t]*(?:\r?\n|$)/).map(s=>s.trim()).filter(Boolean);
      await db.batch(statements.map(s=>db.prepare(s)));
   }
   const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
   await run('INSERT INTO photo_studios VALUES(?,?,?,?,?,?)',studio,'fixture','test purchase',actor,'staff',stamp);
   for(const who of [actor,reviewer])await run('INSERT INTO photo_studio_memberships VALUES(?,?,1,?,?)',studio,who,'staff',stamp);
   await run('INSERT INTO photo_clients VALUES(?,?,?,?)','fixture-client',studio,'fictional client',stamp);
   await run('INSERT INTO photo_projects VALUES(?,?,?,?,?)',project,studio,'fixture-client','fixture job',stamp);
   await run('INSERT INTO photo_galleries VALUES(?,?,?,?,?)',gallery,studio,project,'fixture selection',stamp);
   await run('INSERT INTO photo_gallery_revisions VALUES(?,?,?,?,?,?)',studio,gallery,1,JSON.stringify([item]),actor,stamp);
   const picks=JSON.stringify([photo]);
   await run("INSERT INTO photo_review_grants(id,token_digest,studio_id,gallery_id,version,role,created_by,expires_at,picks_json) VALUES(?,?,?,?,1,'couple',?,1,?)",
     grant,'test digest',studio,gallery,actor,picks);
   await run('INSERT INTO photo_couple_final VALUES(?,?,1,?,?,?)',studio,gallery,grant,picks,stamp);
   await run('INSERT INTO fixture_album_layout_authority VALUES(?,?,?,1,0)',studio,project,actor);
   await run('INSERT INTO fixture_album_layout_authority VALUES(?,?,?,0,1)',studio,project,reviewer);
   const req=async(path,body,expected=200)=>{
     const response=await mf.dispatchFetch('https://layout.fixture.invalid'+path,body?{method:'POST',
       headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
     const data=await response.json();assert.equal(response.status,expected,JSON.stringify(data));return data;
   };
   await req('/pin');assert.equal(await req('/current'),null);
   const one=await req('/save',{base:0,title:'Original album'});
   assert.equal((await req('/approve',one)).revision,one.revision);
   const two=await req('/save',{base:1,title:'Adjusted album'});
   assert.equal(two.approvedAt,null);
   assert.equal((await req('/approve',one,409)).code,'ALBUM_LAYOUT_STALE');
   assert.equal((await req('/save',{base:1,title:'Dropped edit'},409)).code,'ALBUM_LAYOUT_CONFLICT');
   assert.equal((await req('/current')).layout.title,'Adjusted album');
   assert.ok((await req('/history')).approvedAt);
   assert.equal((await req('/history')).layout.title,'Original album');
   assert.deepEqual(outbound,[]);
 }finally{await mf.dispose()}
});
