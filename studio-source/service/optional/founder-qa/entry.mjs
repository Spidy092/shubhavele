import {workspaceAPI,workspaceScript} from './workspace.mjs';
import {LAYOUTS,album,setLayout,activeBoxes} from '../../../album/model.mjs';

const origin='https://shubhavele.life', path='/desk/founder-qa/';
const baseHeaders={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow',
  'content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
const reply=(status,body='Not available',extra={})=>new Response(body,{status,headers:{...baseHeaders,'content-type':'text/plain; charset=utf-8',...extra}});
const stateSql=`SELECT a.id,a.max_edits,a.expires_at,a.max_workspace_actions,a.max_payload_bytes,(SELECT count(*) FROM founder_qa_workspace_log WHERE grant_id=a.id) AS actions,
 coalesce((SELECT max(revision) FROM founder_qa_layout_edits e WHERE e.grant_id=a.id),0) AS revision,
 coalesce((SELECT layout FROM founder_qa_layout_edits e WHERE e.grant_id=a.id ORDER BY revision DESC LIMIT 1),'mat') AS layout
 FROM founder_qa_active a WHERE a.owner_subject=?`;
const oversize=Symbol('oversize');
async function boundedForm(request,grantLimit) {
  const limit=Math.min(192,grantLimit);
  if((request.headers.get('content-type')||'').split(';')[0]!=='application/x-www-form-urlencoded')return null;
  if(Number(request.headers.get('content-length'))>limit)return oversize;
  if(!request.body)return null;
  const reader=request.body.getReader(), chunks=[];let size=0;
  try {for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();return oversize;}chunks.push(value);}}
  finally {reader.releaseLock();}
  const fields=new URLSearchParams(await new Blob(chunks).text());
  if(fields.size!==3||!/^[0-9a-f]{32}$/.test(fields.get('grant')||'')||!Object.hasOwn(LAYOUTS,fields.get('layout'))||!/^([0-9]|[1-9][0-9]{1,8})$/.test(fields.get('version')||''))return null;
  return {grant:fields.get('grant'),layout:fields.get('layout'),version:Number(fields.get('version'))};
}
function screen(row,message='') {
  // Same six model layouts as the Studio Album. No free text, real photos, upload, download or sharing.
  const a=album('Studio sample album');setLayout(a.spreads[0],'left',row.layout);
  const number=activeBoxes(a.spreads[0].left).length;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Founder QA · Studio album</title>
  <style>*{box-sizing:border-box}body{font:1rem/1.6 system-ui;margin:0;background:#faf8f4;color:#201e23}main{max-width:44rem;padding:clamp(1rem,5vw,3rem);margin:auto}h1{font:clamp(2rem,7vw,3.25rem)/1.1 Georgia,serif}.spread{display:grid;gap:.5rem;margin:1rem 0}.hero,.mat{grid-template-columns:1fr}.mat{padding:1.5rem;background:white}.diptych,.trio,.contact{grid-template-columns:1fr 1fr}.trio span:first-child{grid-row:span 2}.frame{display:grid;place-items:center;min-height:5rem;border:1px solid #89828c;background:#e4dfe5}.frame:nth-child(even){background:#dedfd2}form{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}button,select{min-height:44px;font:inherit}button{padding:.35rem .8rem}small{display:block}</style>
  <main><small>Shubhavele / Studio / Private QA</small><h1>Try an album layout</h1><p>Preview the same layouts used by the Studio album editor using sample frames. No real photos, sharing or payments.</p>
  ${message?'<p role="status">'+message+'</p>':''}<p>Current layout: <b>${LAYOUTS[row.layout].label}</b>. Saved edits: ${row.revision} of ${row.max_edits}.</p>
  <div class="spread ${row.layout}" aria-label="Sample album page">${Array.from({length:number},(_,i)=>'<span class="frame">Sample frame '+(i+1)+'</span>').join('')}</div>
  ${row.revision<row.max_edits?`<form method="post" action="${path}"><input type="hidden" name="grant" value="${row.id}"><input type="hidden" name="version" value="${row.revision}"><label for="layout">Page layout</label><select id="layout" name="layout">${Object.entries(LAYOUTS).map(([k,v])=>`<option value="${k}"${k===row.layout?' selected':''}>${v.label}</option>`).join('')}</select><button type="submit">Save layout</button></form>`:'<p>The edit allowance has been used. You can still view this page while access is active.</p>'}
  <section id="workspace" data-grant="${row.id}"><h2>Studio workspace</h2>
  <p>Use fictional names and files. These are your private Studio clients, projects, galleries and staff approvals. No guest links, real uploads or payments.</p>
  <div id="actions"></div><p id="workspace-status" role="status" aria-live="polite">Loading workspace…</p>
  <noscript>Turn on JavaScript to use the workspace. Album layout changes above do not need it.</noscript></section>
  <script src="${path}workspace.js" defer></script></main></html>`;
}
export async function founderRequest(req,env,sessionFromBinding) {
  const u=new URL(req.url);
  if(u.origin!==origin||!u.pathname.startsWith(path)||u.search||env.STUDIO_ENV!=='production'||env.AUTH_ORIGIN!==origin||env.STUDIO_FOUNDER_QA!=='enabled'||typeof env.STUDIO_FOUNDER_SUBJECT!=='string'||!env.STUDIO_FOUNDER_SUBJECT.trim())return reply(404);
  if(req.method!=='GET'&&req.method!=='POST')return reply(405,'Method not allowed',{'allow':'GET, POST'});
  if(req.method==='POST'&&(req.headers.get('origin')!==origin||req.headers.get('sec-fetch-site')==='cross-site'))return reply(403);
  try {
    const ident=await sessionFromBinding(req,env);
    if(!ident)return reply(401,'Sign in at shubhavele.life/app/ with your verified account, then return here.');
    if(ident.subject!==env.STUDIO_FOUNDER_SUBJECT)return reply(404);
    const db=env.FOUNDER_STUDIO_DB;if(!db)return reply(503,'Founder QA storage is not configured.');
    const marker=await db.prepare("SELECT COUNT(*) AS n FROM sqlite_schema WHERE (type='view' AND name='photo_studio_memberships') OR name='photo_verified_purchases'").first();
    const mode=await db.prepare("SELECT type FROM sqlite_schema WHERE name='photo_studios'").first();
    if(marker?.n!==1||mode?.type!=='view')return reply(503,'Founder QA storage is not isolated.');
    const row=await db.prepare(stateSql).bind(ident.subject).first();if(!row)return reply(404);
    if(u.pathname===path+'workspace.js'&&req.method==='GET')return reply(200,workspaceScript,{'content-type':'text/javascript; charset=utf-8'});
    if(u.pathname.startsWith(path+'workspace/'))return await workspaceAPI(req,db,row,ident,reply);
    if(u.pathname!==path)return reply(404);
    if(req.method==='GET')return reply(200,screen(row),{'content-type':'text/html; charset=utf-8','referrer-policy':'same-origin'});
    const form=await boundedForm(req,row.max_payload_bytes);if(form===oversize)return reply(413,'Layout request exceeds the grant limit.');if(!form)return reply(400,'Invalid layout or page version.');
    if(form.grant!==row.id)return reply(409,'This testing grant changed. Open the page again.');
    const r=await db.prepare(`INSERT INTO founder_qa_layout_edits(grant_id,revision,actor,layout)
    SELECT a.id,?,a.owner_subject,? FROM founder_qa_active a WHERE a.id=? AND a.owner_subject=? AND ? < a.max_edits
    AND ? = coalesce((SELECT max(revision) FROM founder_qa_layout_edits e WHERE e.grant_id=a.id),0)`).bind(form.version+1,form.layout,row.id,ident.subject,form.version,form.version).run();
    if(!r.meta.changes){const now=await db.prepare(stateSql).bind(ident.subject).first();if(!now||now.id!==row.id)return reply(404);
      return reply(409,screen(now,'The page changed or its edit allowance has been used. Review the saved layout.'),{'content-type':'text/html; charset=utf-8','referrer-policy':'same-origin'});}
    return reply(303,'Layout saved.',{'location':path});
  }catch{return reply(503,'Studio QA is unavailable. Reopen the page to see the last saved layout.');}
}
