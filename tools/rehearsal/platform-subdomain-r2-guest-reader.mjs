// Local Phase-2 rehearsal only. No production import, route, DNS, publisher or D1.
// A reserved label is NOT guest authorization. This reader accepts only a
// separately materialized, public, generation- and access-revision-pinned record.
const LABEL=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ID=/^[A-Za-z0-9_-]{16,96}$/;
const BINDING=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const RESERVED=new Set(['www','api','admin','app','desk','preview','media','studio','operator','assets','auth','mail','status','support','delivery']);
const POLICY="default-src 'none'; style-src 'self' https: 'unsafe-inline'; img-src 'self' https: data:; font-src 'self' https: data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'";
const NO_STORE='no-store, max-age=0';
const positive=v=>Number.isSafeInteger(v)&&v>0;
const instant=v=>positive(v)&&v<=8640000000000000;
const validLabel=v=>typeof v==='string'&&LABEL.exec(v)?.[0]===v&&!v.startsWith('xn--');
const validId=v=>typeof v==='string'&&ID.exec(v)?.[0]===v;
const validBinding=v=>typeof v==='string'&&BINDING.exec(v)?.[0]===v;
const gate=env=>env?.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.TEST_PLATFORM_SUBDOMAIN_R2_GUEST_READER==='enabled';
const validBase=host=>typeof host==='string'&&host.length<=253&&host.endsWith('.test')&&host.split('.').every(validLabel);
const headers={'Cache-Control':NO_STORE,'Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
function fail(request,status=404){
 const message=status===503?'Invitation temporarily unavailable.':status===405?'Method not allowed.':'Invitation not found.';
 return new Response(request.method==='HEAD'?null:message,{status,headers:{...headers,...(status===503?{'Retry-After':'30'}:status===405?{Allow:'GET, HEAD'}:{})}});
}
function guestHost(request,base){
 if(!validBase(base))return null;
 const u=new URL(request.url);
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.pathname!=='/'||!u.hostname.endsWith('.'+base)||u.hostname.length>253)return null;
 const label=u.hostname.slice(0,-base.length-1);
 if(!validLabel(label)||RESERVED.has(label))return null;
 const suppliedHost=request.headers.get('host');
 if(suppliedHost!==null&&suppliedHost!==u.hostname)return null;
 return u.hostname; // Query never participates in lookup or forwarding.
}
async function discard(obj){try{await obj?.body?.cancel();}catch{}}
const tag=obj=>typeof obj?.etag==='string'&&obj.etag.length>0&&obj.etag.length<=128?obj.etag:null;
const rootKey=host=>'subdomain-routes/'+host+'/';
async function readJson(bucket,key){
 const o=await bucket.get(key);
 if(!o?.body||!positive(o.size)||o.size>2048||!tag(o)||o.httpMetadata?.contentType!=='application/json'){
   await discard(o);return null;
 }
 let text;
 try{text=await o.text()}finally{await discard(o)}
 if(new TextEncoder().encode(text).length!==o.size)return null;
 try{return {text,etag:tag(o),record:JSON.parse(text)}}catch{return null}
}
function shapeAnchor(record,hostname){
 if(!record||typeof record!=='object'||Array.isArray(record)||
    record.schema!==1||record.hostname!==hostname||!validBinding(record.bindingId)||!validId(record.publicId))return null;
 return {schema:1,hostname,bindingId:record.bindingId,publicId:record.publicId};
}
function parseAnchor(snapshot,hostname){
 const v=shapeAnchor(snapshot?.record,hostname);
 return v&&snapshot.text===JSON.stringify(v)?v:null;
}
function parseActive(snapshot,anchor,now){
 const v=snapshot?.record;
 if(!anchor||!v||typeof v!=='object'||Array.isArray(v)||v.schema!==1||
    v.hostname!==anchor.hostname||v.bindingId!==anchor.bindingId||v.publicId!==anchor.publicId||
    !positive(v.mappingVersion)||v.state!=='active'||!positive(v.publicationGeneration)||
    v.accessMode!=='public'||!positive(v.accessRevision)||!instant(v.expiresAt)||v.expiresAt<=now)return null;
 const canonical={...anchor,mappingVersion:v.mappingVersion,state:'active',publicationGeneration:v.publicationGeneration,
  accessMode:'public',accessRevision:v.accessRevision,expiresAt:v.expiresAt};
 // A fixed canonical shape rejects extras, duplicate keys, missing fields,
 // alternate encodings and accidental raw reservation/other authority records.
 return snapshot.text===JSON.stringify(canonical)?canonical:null;
}
const unchanged=(a,b)=>a&&b&&a.etag===b.etag&&a.text===b.text;
function validLive(o,v,now){
 const m=o?.customMetadata;
 return !!(tag(o)&&positive(o.size)&&o.httpMetadata?.contentType==='text/html; charset=utf-8'&&
  m?.kind==='live'&&m.publicId===v.publicId&&m.generation===String(v.publicationGeneration)&&
  m.accessMode==='public'&&m.accessRevision===String(v.accessRevision)&&m.expiresAt===String(v.expiresAt)&&v.expiresAt>now);
}

/**
 * Read exact synthetic guest mapping, never create or change it. The future
 * producer must write immutable anchor and revision objects, then conditionally
 * materialize the current record from reviewed, still-public authority.
 * Separate bucket reads are observations, not a cross-store transaction.
 * No fallback, cached old revision, guessed entitlement, or automatic reuse.
 */
export async function serveLocalPlatformSubdomainGuest(env,request,clock=Date.now){
 let live;
 try{
   if(!gate(env)||!env.SUBDOMAIN_MAPPINGS?.get||!env.PUBLISHED_HTML?.get||!env.PUBLISHED_HTML?.head)return fail(request);
   const host=guestHost(request,env.TEST_PLATFORM_SUBDOMAIN_BASE);
   if(!host)return fail(request);
   if(request.method!=='GET'&&request.method!=='HEAD')return fail(request,405);
   const now=clock();if(!instant(now))return fail(request);
   const maps=env.SUBDOMAIN_MAPPINGS,key=rootKey(host);
   const anchorSnapshot=await readJson(maps,key+'binding.json');
   const anchor=parseAnchor(anchorSnapshot,host);
   if(!anchor)return fail(request);
   const activeSnapshot=await readJson(maps,key+'current.json');
   const active=parseActive(activeSnapshot,anchor,now);
   if(!active)return fail(request);
   const versionKey=key+'versions/'+active.mappingVersion+'.json';
   const versionSnapshot=await readJson(maps,versionKey);
   if(!versionSnapshot||versionSnapshot.text!==activeSnapshot.text)return fail(request);
   const liveKey='live/'+active.publicId+'/index.html';
   live=await env.PUBLISHED_HTML.get(liveKey);
   if(!live?.body||!validLive(live,active,now)){await discard(live);return fail(request)}
   // Refuse observed changes to immutable anchor/revision, current selection,
   // live generation or access/expiry. No successful conditional 304 or stale
   // cache response can bypass this fence. Stream only the observed object.
   const anchorAgain=await readJson(maps,key+'binding.json');
   const versionAgain=await readJson(maps,versionKey);
   const currentAgain=await readJson(maps,key+'current.json');
   const liveAgain=await env.PUBLISHED_HTML.head(liveKey);
   const finalCurrent=await readJson(maps,key+'current.json');
   const finalNow=clock();
   if(!instant(finalNow)||finalNow<now||!unchanged(anchorSnapshot,anchorAgain)||
      !unchanged(versionSnapshot,versionAgain)||!unchanged(activeSnapshot,currentAgain)||
      !unchanged(activeSnapshot,finalCurrent)||!validLive(liveAgain,active,finalNow)||
      tag(liveAgain)!==tag(live)||liveAgain.size!==live.size){
      await discard(live);return fail(request);
   }
   const resultHeaders={'Cache-Control':NO_STORE,'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':POLICY,'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
   if(request.method==='HEAD'){await discard(live);return new Response(null,{status:200,headers:resultHeaders})}
   return new Response(live.body,{status:200,headers:resultHeaders});
 }catch{await discard(live);return fail(request,503)}
}
