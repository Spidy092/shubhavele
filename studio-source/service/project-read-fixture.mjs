// Opt-in, read-only Photo Studio review fixture. Never import into the hosted Worker.
// The adapter must obtain subject from an existing trusted, verified session.
// Do not look at client role/subject headers, request bodies or review pass claims.
const route=/^\/__review\/studios\/([A-Za-z0-9._:-]{1,128})\/projects(?:\/([A-Za-z0-9._:-]{1,128}))?$/u;
const validSubject=value=>typeof value==='string'&&value.length>0&&value.length<=300&&
 value.trim()===value&&!/[\u0000-\u001f\u007f]/u.test(value);
const headers={'cache-control':'private, no-store','content-type':'application/json; charset=utf-8',
 'x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow'};
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers});
const hidden=()=>json(404,{error:'Not found'});
const scoped=`
 SELECT p.id,p.name
 FROM photo_projects p
 INNER JOIN fixture_project_read_assignments a
  ON a.studio_id=p.studio_id AND a.project_id=p.id
 INNER JOIN photo_studio_memberships m
  ON m.studio_id=a.studio_id AND m.subject=a.subject AND m.active=1
 WHERE a.subject=? AND p.studio_id=? AND a.revoked_at IS NULL
  AND a.valid_from<=unixepoch() AND a.valid_until>unixepoch()`;

export function createProjectReadFixture({resolveIdentity}={}){
 return {async fetch(request,env){
  const path=route.exec(new URL(request.url).pathname);
  if(!path)return hidden();
  if(request.method!=='GET')return json(405,{error:'Method not allowed'});
  if(!env?.DB||typeof resolveIdentity!=='function')return json(503,{error:'Review unavailable'});
  try{
   const subject=(await resolveIdentity(request,env))?.subject;
   if(!validSubject(subject))return json(401,{error:'Sign in required'});
   const [, studioId, projectId]=path;
   if(projectId){
    const row=await env.DB.prepare(scoped+' AND p.id=?').bind(subject,studioId,projectId).first();
    return row?json(200,row):hidden();
   }
   // No workspace/client inventory, totals or page tokens; bounded preview of assigned rows.
   const rows=await env.DB.prepare(scoped+' ORDER BY p.name,p.id LIMIT 100').bind(subject,studioId).all();
   return json(200,{projects:rows.results});
  }catch{return json(503,{error:'Review unavailable'});}
 }};
}
