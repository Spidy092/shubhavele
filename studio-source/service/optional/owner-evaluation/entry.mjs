// Real Studio production routes, separate private trial DB and R2 bindings.
// This routes to the *same* Studio worker. No sample UI, simulated purchase or
// browser-selected DB, user or entitlement. Public customers remain unchanged.
import {evaluationEventPath,evaluationEventReady,evaluationEventRecords} from './event-records.mjs';
const ORIGIN='https://shubhavele.life';
const error=(status)=>new Response(JSON.stringify({error:'Studio evaluation unavailable'}),{status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-robots-tag':'noindex, nofollow'}});
export async function routeOwnerEvaluation(request,env,studio,identityResolver) {
 const url=new URL(request.url);
 if(env.STUDIO_OWNER_EVALUATION!=='enabled'||env.STUDIO_ENV!=='production'||url.origin!==ORIGIN||env.AUTH_ORIGIN!==ORIGIN)return null;
 const owner=env.STUDIO_EVALUATION_SUBJECT;
 if(typeof owner!=='string'||!owner.trim()||!request.headers.get('cookie'))return null;
 if(!/^\/(?:desk(?:\/|$)|api\/(?:session(?:\/|$)|team(?:\/|$)|studio-requests(?:\/|$)|studio-activation(?:\/|$)|studios(?:\/|$)|review(?:\/|$)|assignments(?:\/|$)|costing(?:\/|$)|directory(?:\/|$)|albums(?:\/|$)|events(?:\/|$))|review(?:\/|$)|albums(?:\/|$))/.test(url.pathname))return null;
 const reviewEnabled=env.STUDIO_EVALUATION_REVIEW_ONLY==='enabled', apiReview=/^\/api\/review(?:\/|$)/.test(url.pathname);
 const reviewPage=url.pathname==='/review/'||url.pathname==='/review';
 const reviewAsset=['/review/client.js','/review/style.css'].includes(url.pathname);
 if((apiReview||reviewPage)&&(!reviewEnabled||url.search!=='?evaluation=1'))return null;
 if(apiReview&&url.pathname==='/api/review')return null; // canonical evaluation base is /api/review/
 if(reviewAsset&&(!reviewEnabled||url.search))return null;

 try {
   const actor=await identityResolver(request,env);
   if(actor?.subject!==owner)return null;
   const db=env.EVALUATION_STUDIO_DB,proofs=env.EVALUATION_STUDIO_PROOFS;
   if(!db||!proofs?.head||!proofs?.put||!proofs?.get||!proofs?.delete)return error(503);
   // Tenant switch is session-bound; no mixing already-paid workspaces.
   const paid=await env.DB.prepare('SELECT 1 FROM photo_studio_memberships WHERE subject=? AND active=1').bind(owner).first();
   if(paid)return null;
   const marker=await db.prepare("SELECT type FROM sqlite_schema WHERE name='photo_studio_memberships'").first();
   if(marker?.type!=='view')return error(503);
   const bound=await db.prepare("SELECT (SELECT count(*) FROM photo_evaluation_grants) AS grants,(SELECT count(*) FROM photo_studios) AS studios").first();
   if(bound?.grants!==1||bound?.studios!==1)return error(503);
   const active=()=>db.prepare("SELECT g.studio_id,g.max_bytes,g.max_photos,g.expires_at FROM photo_evaluation_grants g JOIN photo_studio_memberships m ON m.studio_id=g.studio_id AND m.subject=g.owner_subject WHERE g.owner_subject=?").bind(owner).first();
   const grant=await active();
   if(!grant)return null;
   if(request.method!=='GET'&&request.method!=='HEAD'&&(request.headers.get('origin')!==ORIGIN||request.headers.get('sec-fetch-site')==='cross-site'))return error(403);
   if(apiReview){
     const token=/^Bearer (ps1_[a-f0-9]{64})$/.exec(request.headers.get('authorization')||'');
     if(!token)return error(401);
     const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token[1]))),x=>x.toString(16).padStart(2,'0')).join('');
     const scoped=await db.prepare('SELECT 1 FROM photo_review_grants WHERE studio_id=? AND created_by=? AND token_digest=?').bind(grant.studio_id,owner,digest).first();
     if(!scoped)return error(404);
   }
   // No self-service purchase, team or public event publishing in owner pilot.
   if(/^\/api\/(?:team|studio-requests|studio-activation|assignments|costing)(?:\/|$)/.test(url.pathname))return error(404);
   const eventRecordsEnabled=env.STUDIO_EVALUATION_EVENT_RECORDS_ONLY==='enabled';
   const eventRecords=eventRecordsEnabled&&await evaluationEventReady(db);
   const eventPath=evaluationEventPath(url.pathname);
   if(eventPath&&!eventRecords)return error(eventRecordsEnabled?503:404);
   if(eventPath&&url.pathname.startsWith('/api/')&&request.headers.get('x-studio-context')!==encodeURIComponent(owner))return error(403);
   const createReview=request.method==='POST'&&/^\/api\/studios\/[^/]+\/galleries\/[^/]+\/grants$/.test(url.pathname);
   if(createReview&&!reviewEnabled)return error(404);
   // Opt-in normal owner-only operations. Keep the existing gallery/album
   // workspace available if an optional migration is not ready.
   const directoryEnabled=env.STUDIO_EVALUATION_DIRECTORY_ONLY==='enabled';
   const bookingsEnabled=env.STUDIO_EVALUATION_BOOKINGS==='enabled';
   const directoryPath=/^\/(?:desk\/directory|api\/directory)(?:\/|$)/.test(url.pathname);
   const bookingsPath=/^\/desk\/operations(?:\.|\/|$)/.test(url.pathname)||/^\/api\/studios\/[^/]+\/bookings(?:\/|$)/.test(url.pathname);
   const renamePath=request.method==='PUT'&&/^\/api\/studios\/[^/]+\/clients\/[^/]+$/.test(url.pathname);
   const bookingSchema={photo_booking_history:'table',photo_current_bookings:'view',photo_calendar:'index',photo_booking_keep:'trigger',photo_booking_frozen:'trigger'};
   const directorySchema={photo_directory_cards:'table',photo_card_target:'trigger',photo_card_scope_fixed:'trigger'};
   const expectedSchema={...(directoryEnabled?directorySchema:{}),...(bookingsEnabled?bookingSchema:{})},keys=Object.keys(expectedSchema);
   const records=keys.length?(await db.prepare("SELECT name,type,sql FROM sqlite_schema WHERE name IN ("+keys.map(()=>'?').join(',')+")").bind(...keys).all()).results:[];
   const ready=expected=>Array.isArray(records)&&Object.entries(expected).every(([name,type])=>records.some(r=>r.name===name&&r.type===type))&&
     (!expected.photo_current_bookings||/FROM photo_booking_history/.test(records.find(r=>r.name==='photo_current_bookings')?.sql||''));
   const directory=directoryEnabled&&ready(directorySchema),bookings=bookingsEnabled&&ready(bookingSchema);
   if(directoryPath&&!directory)return error(directoryEnabled?503:404);
   if((bookingsPath||renamePath)&&!bookings)return error(bookingsEnabled?503:404);
   if((directoryPath||bookingsPath||renamePath)&&url.pathname.startsWith('/api/')&&request.headers.get('x-studio-context')!==encodeURIComponent(owner))return error(403);
   if(url.pathname==='/desk/health'&&((directoryEnabled&&!directory)||(bookingsEnabled&&!bookings)||(eventRecordsEnabled&&!eventRecords)))return error(503);
   const shared=env.STUDIO_EVALUATION_SHARED_ALBUM_QUOTA==='enabled';
   if(shared){
     // This is an evaluation-only feature switch. Verify its own migration
     // prerequisites before touching normal APIs; never require the paid DB
     // to install the new shared quota schema to use an owner trial.
     const expected={photo_studio_shared_storage:'view',photo_album_reservations:'table',photo_album_usage:'table',
       photo_shared_album_reserve:'trigger',photo_shared_gallery_reserve:'trigger',photo_shared_gallery_commit:'trigger',
       photo_shared_album_commit:'trigger',photo_shared_album_settle:'trigger',photo_album_history:'view',photo_album_current:'view'};
     const result=await db.prepare("SELECT name,type,sql FROM sqlite_schema WHERE name IN ("+Object.keys(expected).map(()=>'?').join(',')+")").bind(...Object.keys(expected)).all();
     if(!Array.isArray(result?.results)||result.results.length!==Object.keys(expected).length||result.results.some(r=>expected[r.name]!==r.type))return error(503);
     const history=result.results.find(r=>r.name==='photo_album_history')?.sql??'';
     if(!/JOIN photo_studio_memberships\b/.test(history)||/photo_evaluation_membership_records/.test(history))return error(503);
   }
   const hostedLayout=env.STUDIO_EVALUATION_HOSTED_ALBUM_LAYOUT==='enabled';
   if(hostedLayout){
     // Layout metadata belongs to this same active evaluation tenant only;
     // global paid DB may deliberately lack optional migration 0017.
     if(!shared)return error(503);
     const expected={photo_hosted_album_layouts:'table',photo_hosted_album_offer_links:'table',photo_hosted_album_review_events:'table',
       photo_hosted_album_final_fresh:'trigger',photo_hosted_album_delivery_fresh:'trigger',photo_hosted_album_link_fresh:'trigger'};
     const metadata=await db.prepare("SELECT name,type FROM sqlite_schema WHERE name IN ("+Object.keys(expected).map(()=>'?').join(',')+")").bind(...Object.keys(expected)).all();
     if(!Array.isArray(metadata?.results)||metadata.results.length!==Object.keys(expected).length||metadata.results.some(r=>expected[r.name]!==r.type))return error(503);
   }
   // A named hosted album recipient must differ from this owner. Keep the
   // real Studio album editor, but never inherit the paid delivery bucket or
   // create inaccessible hosted review links in an owner-only grant.
   // Normalize only the authenticated, marked root GET after scope checks.
   // All paid/unmarked and nested paths keep the existing worker contract.
   if(eventPath){
     const response=await evaluationEventRecords(request,db,grant,owner);
     if(!await active())return error(403);
     return response;
   }
   let downstream=request;
   if(apiReview&&url.pathname==='/api/review/'){
     if(request.method!=='GET')return error(405);
     const internal=new URL(url);internal.pathname='/api/review';
     downstream=new Request(internal,{method:'GET',headers:request.headers,redirect:'manual'});
   }
   // Canonical slash route is required on Cloudflare for the newly attached
   // directory route; the ordinary paid no-slash API contract is unchanged.
   if(directoryPath&&url.pathname==='/api/directory/'){
     if(request.method!=='GET'||url.search)return error(404);
     const internal=new URL(url);internal.pathname='/api/directory';
     downstream=new Request(internal,{method:'GET',headers:request.headers,redirect:'manual'});
   }
   if(directoryPath&&url.pathname==='/api/directory')return error(404);
   const result=await studio.fetch(downstream,{...env,DB:db,PROOFS:proofs,ALBUM_FILES:undefined,
     STUDIO_DIRECTORY:directory?'enabled':'disabled',STUDIO_EVALUATION_DIRECTORY_SCOPE:directory?'enabled':'disabled',
     STUDIO_BOOKINGS:bookings?'enabled':'disabled',STUDIO_EVALUATION_BOOKINGS_SCOPE:bookings?'enabled':'disabled',
     STUDIO_OPERATIONS:'disabled',STUDIO_REQUESTS:'disabled',STUDIO_COSTING:'disabled',STUDIO_EVALUATION_EVENT_RECORDS_SCOPE:eventRecords?'enabled':'disabled',
     STUDIO_ALBUM_PILOT:'disabled',STUDIO_SHARED_ALBUM_QUOTA:shared?'enabled':'disabled',STUDIO_HOSTED_ALBUM_LAYOUT:hostedLayout?'enabled':'disabled',STUDIO_PROOF_ALLOWANCE:'enabled',STUDIO_GUEST_PILOT:'disabled'});
   if(!await active())return error(403);
   if(request.method==='GET'&&result.ok&&url.pathname==='/api/session'){
     const data=await result.json();
     if(data.subject!==owner||data.teamAdmin!==false||!Array.isArray(data.studios)||data.studios.length!==1||data.studios[0].id!==grant.studio_id)return error(503);
     return Response.json({...data,evaluation:{offerVersion:'owner-evaluation-v1',maxBytes:grant.max_bytes,maxPhotos:grant.max_photos,expiresAt:grant.expires_at,guestAccess:false,publicEvents:false,privateReview:reviewEnabled,...(directory?{directory:true}:{}),...(bookings?{bookings:true}:{}),...(eventRecords?{eventRecords:true}:{})}}, {status:200,headers:result.headers});
   }
   if(request.method==='GET'&&result.ok&&url.pathname==='/api/studios/'+grant.studio_id+'/galleries'&&url.searchParams.has('usage')){
     const data=await result.json();
     const counts=await db.prepare("SELECT (SELECT count(*) FROM photo_proofs WHERE studio_id=m.studio_id) AS storedPhotos,(SELECT count(*) FROM photo_proof_reservations WHERE studio_id=m.studio_id) AS reservedPhotos FROM photo_studio_memberships m WHERE m.studio_id=? AND m.subject=?").bind(grant.studio_id,owner).first();
     if(!data.allowance||!counts)return error(403);
     return Response.json({allowance:{...data.allowance,limitPhotos:grant.max_photos,...counts}}, {status:200,headers:result.headers});
   }
   if(createReview&&result.ok){
     const data=await result.json();
     if(!/^ps1_[a-f0-9]{64}$/.test(data.token||''))return error(503);
     return Response.json({...data,reviewPath:'/review/?evaluation=1#review='+data.token},{status:result.status,headers:result.headers});
   }
   return result;
 } catch { return error(503); }
}
