import { boundedBody } from './media.mjs';
import { privateWoodlandSnapshot } from './woodland-study-preview.mjs';
import { chapterSettings, defaultChapterSettings, woodlandChapterManifest } from '../../src/studio/woodland-chapter-manifest.mjs';
import { freezeWoodlandChapterDraft, renderWoodlandChapterStudy } from '../../src/studio/woodland-storybook-study.mjs';

const M=woodlandChapterManifest, kind='private-woodland-chapter-controls-v3';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const baseHeaders={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const html=(req,body,status=200,form=false)=>new Response(req.method==='HEAD'?null:body,{status,headers:{...baseHeaders,...(form?{'Referrer-Policy':'same-origin'}:{}),
  'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'self'; form-action "+(form?"'self'":"'none'")}});
const issue=(status,code)=>Object.assign(new Error(code),{status,code});
const key=r=>'private-studies/woodland/1-3-3/settings/'+encodeURIComponent(r.owner_id)+'/'+encodeURIComponent(r.id)+'.json';
const screen=(heading,body)=>'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(heading)+'</title>'+
  '<style>:root{color:#273e30;background:#fbf4e4;font:1rem/1.55 system-ui}body{max-width:38rem;margin:auto;padding:clamp(1rem,4vw,3rem)}h1{font:700 clamp(1.8rem,6vw,3rem)/1.12 Georgia,serif}a{color:inherit;text-underline-offset:.18em}form,fieldset{display:grid;gap:1rem}fieldset{margin:0;padding:1rem;border:1px solid #a68c58;min-width:0}label,select{display:block}select,button{font:inherit;min-height:44px;max-width:100%;padding:.35rem .65rem}button{justify-self:start}button:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid #9a442b;outline-offset:3px}.kicker{font-size:.83rem}</style>'+
  '<main><p class="kicker">Woodland Birthday · private design study</p><h1>'+esc(heading)+'</h1>'+body+'</main></html>';

async function readSettings(bucket,row) {
  const stored=await bucket.get(key(row));
  if (!stored) return {etag:'new', settings:defaultChapterSettings};
  try {
    const o=await stored.json();
    if (o.kind!==kind || o.owner!==row.owner_id || o.invitation!==row.id ||
        typeof stored.etag!=='string' || stored.etag.length<1 || stored.etag.length>128 || !/^[!#-~]+$/.test(stored.etag) || stored.etag==='new') throw new TypeError();
    return {etag:stored.etag,settings:chapterSettings(o.settings)};
  } catch { throw issue(503,'chapter_settings_unavailable'); }
}
const errorScreen=(req,status,title,message,href)=>html(req,screen(title,'<p>'+esc(message)+'</p><a href="'+esc(href)+'">Return to chapter settings</a>'),status);

// Called only after the local-feature gate, verified identity, and owned Woodland row checks.
export async function handleWoodlandChapters(request,bucket,row,settingsPage) {
  const path='/preview/'+encodeURIComponent(row.id)+'/woodland-storybook/chapters/';
  const settingsPath=path+'settings/';
  const canonical=settingsPage?settingsPath:path;
  if (request.method!=='POST' && new URL(request.url).pathname!==canonical) return new Response(null,{status:307,headers:{...baseHeaders,Location:canonical}});
  let draft;
  try { draft=privateWoodlandSnapshot(row); }
  catch(e) {if(e.code!=='woodland_study_unsupported_draft')throw e;
    return html(request,screen('This study needs a text-only invitation','<p>Your invitation has not changed. This version supports party details and optional text chapters. It does not support photos or other section types.</p><a href="/app/?invitation='+encodeURIComponent(row.id)+'">Return to your invitation</a>'),409);}
  const current=await readSettings(bucket,row);
  if (!settingsPage) return html(request,renderWoodlandChapterStudy(freezeWoodlandChapterDraft(draft,current.settings)));
  if (request.method==='POST') {
    if (request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')return errorScreen(request,415,'Unsupported form','Open the settings and submit the form again.',settingsPath);
    const body=await boundedBody(request,2048);
    if (!body)return errorScreen(request,413,'Settings too large','Nothing was saved.',settingsPath);
    const fields=new URLSearchParams(new TextDecoder().decode(body)), allowed=['etag',...M.controls.map(c=>c.key)];
    if ([...fields.keys()].length!==allowed.length || allowed.some(k=>fields.getAll(k).length!==1))return errorScreen(request,400,'Invalid settings','Nothing was saved.',settingsPath);
    if (current.etag!==fields.get('etag'))return errorScreen(request,409,'Settings changed in another tab','Nothing was overwritten. Reopen the latest settings before trying again.',settingsPath);
    let settings;
    try {settings=chapterSettings(Object.fromEntries(M.controls.map(c=>[c.key,fields.get(c.key)])));}
    catch {return errorScreen(request,400,'Unsupported choice','Nothing was saved. Choose one of the listed options.',settingsPath);}
    const stored=await bucket.put(key(row),JSON.stringify({kind,owner:row.owner_id,invitation:row.id,settings}),{
      onlyIf:new Headers(current.etag==='new'?{'If-None-Match':'*'}:{'If-Match':'"'+current.etag+'"'}),
      httpMetadata:{contentType:'application/json'},
    });
    if (!stored)return errorScreen(request,409,'Settings changed in another tab','Nothing was overwritten. Reopen the latest settings before trying again.',settingsPath);
    return new Response(null,{status:303,headers:{...baseHeaders,Location:path}});
  }
  const options=M.controls.map(c=>'<label>'+esc(c.label)+'<select name="'+esc(c.key)+'">'+c.options.map(o=>'<option value="'+esc(o.value)+'"'+(current.settings[c.key]===o.value?' selected':'')+'>'+esc(o.label)+(c.initial===o.value?' (theme default)':'')+'</option>').join('')+'</select></label>').join('');
  const body='<p>Try the storybook with your own saved text chapters. These settings belong only to this invitation and never change its shared or published page.</p>'+
    '<p>Supported: '+M.sections.map(s=>esc(s.label)+' ('+s.fields.map(esc).join(' and ')+', up to '+s.max+')').join('; ')+'. Blank and hidden chapters stay out of the contents.</p>'+
    '<form method="post" action="'+settingsPath+'"><input type="hidden" name="etag" value="'+esc(current.etag)+'"><fieldset><legend>Reading options</legend>'+options+'</fieldset>'+
    '<button type="submit">Save private settings</button></form><p><a href="'+path+'">View the saved chapter preview</a></p><p><a href="/app/?invitation='+encodeURIComponent(row.id)+'">Back to invitation editor</a></p>';
  return html(request,screen('Chapter settings',body),200,true);
}
