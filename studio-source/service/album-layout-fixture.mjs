// Disposable Phase 5 implementation against the opt-in review schema.
// No role defaults, live Worker route, external inputs, original bytes or media URLs.
import {frameAdjustment,FORMATS,LAYOUTS,activePages} from '../album/model.mjs';

const fail=code=>Object.assign(new Error(code),{code});
const id=(v,max=128)=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v&&!/[\u0000-\u001f\u007f]/u.test(v);
const text=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f]/u.test(v);
const digest=/^[a-f0-9]{64}$/u;
const keys=(v,required)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===required.length&&required.every(k=>Object.hasOwn(v,k));
const valid=(ok,code='ALBUM_LAYOUT_INVALID')=>{if(!ok)throw fail(code)};
const authorize=({actor,album})=>{valid(id(actor,300)&&[album?.studioId,album?.projectId,album?.id].every(x=>id(x)),
  'ALBUM_LAYOUT_UNAVAILABLE');return [actor,album.studioId,album.projectId,album.id]};

// Input is the existing album editor's visible draftSnapshot(), not its full
// local draft (which can contain hidden pages, storage URLs or old proofs).
function snapshot(layout,picks){
  valid(keys(layout,['title','format','spreads'])&&text(layout.title,160)&&typeof layout.format==='string'&&Object.hasOwn(FORMATS,layout.format)&&
    Array.isArray(layout.spreads)&&layout.spreads.length>0&&layout.spreads.length<=120);
  const spreadIds=new Set(),selected=new Set(picks);
  // Array.from visits holes; JSON fixtures cannot silently omit a frame.
  const spreads=Array.from(layout.spreads,s=>{
    valid(s&&(s.mode==='pages'||s.mode==='panorama'));
    const sides=activePages(s);
    valid(keys(s,['id','title','mode',...sides])&&id(s.id)&&text(s.title,160)&&!spreadIds.has(s.id));
    spreadIds.add(s.id);
    const pages=sides.map(side=>{
      const p=s[side];valid(keys(p,['layout','boxes'])&&typeof p.layout==='string'&&Object.hasOwn(LAYOUTS,p.layout)&&
        Array.isArray(p.boxes)&&p.boxes.length===LAYOUTS[p.layout].n);
      return [side,{layout:p.layout,boxes:Array.from(p.boxes,b=>{
        const extra=['rotation','zoom'].filter(k=>b&&Object.hasOwn(b,k));
        valid(keys(b,['id','x','y',...extra])&&typeof b.id==='string'&&
          [b.x,b.y].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100));
        valid(b.id===''||selected.has(b.id),'ALBUM_LAYOUT_ASSET_OUTSIDE_PIN');
        try{frameAdjustment(b)}catch{valid(false)}
        return {id:b.id,x:b.x,y:b.y,...Object.fromEntries(extra.map(k=>[k,b[k]]))};
      })}];
    });
    return {id:s.id,title:s.title,mode:s.mode,...Object.fromEntries(pages)};
  });
  return {title:layout.title,format:layout.format,spreads};
}
async function layoutDigest(pin,json){
  const bytes=new TextEncoder().encode(JSON.stringify(['shubhavele.album-layout.v1',pin,json]));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    b=>b.toString(16).padStart(2,'0')).join('');
}

const CONTEXT=`
 FROM photo_album_selection_pins p
 JOIN fixture_album_layout_authority a ON a.studio_id=p.studio_id AND a.project_id=p.project_id
 JOIN photo_studio_memberships m ON m.studio_id=a.studio_id AND m.subject=a.subject AND m.active=1
 JOIN photo_galleries g ON g.studio_id=p.studio_id AND g.project_id=p.project_id AND g.id=p.gallery_id
 JOIN photo_couple_final f ON f.studio_id=p.studio_id AND f.gallery_id=p.gallery_id AND f.version=p.version
     AND f.grant_id=p.approval_id AND f.approved_at=p.approved_at`;
const SCOPE='a.subject=? AND p.studio_id=? AND p.project_id=? AND p.album_id=?';
const SAME='r.studio_id=p.studio_id AND r.project_id=p.project_id AND r.album_id=p.album_id AND r.selection_sha256=p.selection_sha256';
const HEAD=`(SELECT COALESCE(MAX(r.revision),0) FROM fixture_album_layout_revisions r WHERE ${SAME})`;
const SAVE=`
 INSERT INTO fixture_album_layout_revisions
   (studio_id,project_id,album_id,revision,selection_sha256,layout_sha256,layout_json,saved_by,saved_at)
 SELECT p.studio_id,p.project_id,p.album_id,?,p.selection_sha256,?,?,a.subject,?
 ${CONTEXT} WHERE ${SCOPE} AND a.may_edit=1 AND p.selection_sha256=?
   AND json(f.picks_json)=json(?) AND ${HEAD}=?
 ON CONFLICT(studio_id,project_id,album_id,revision) DO NOTHING`;
const GET=`
 SELECT r.revision,r.layout_sha256 AS layoutSha256,r.layout_json AS layoutJson,p.selection_sha256 AS selectionSha256,
     d.approved_at AS approvedAt, r.revision=${HEAD} AS isCurrent
 ${CONTEXT}
 JOIN fixture_album_layout_revisions r ON ${SAME}
 LEFT JOIN fixture_album_layout_approvals d ON d.studio_id=r.studio_id AND d.project_id=r.project_id
   AND d.album_id=r.album_id AND d.revision=r.revision AND d.layout_sha256=r.layout_sha256
 WHERE ${SCOPE} AND (a.may_edit=1 OR a.may_approve=1) AND r.revision=COALESCE(?,${HEAD})`;
const APPROVE=`
 INSERT INTO fixture_album_layout_approvals (studio_id,project_id,album_id,revision,layout_sha256,approved_by,approved_at)
 SELECT r.studio_id,r.project_id,r.album_id,r.revision,r.layout_sha256,a.subject,?
 ${CONTEXT}
 JOIN fixture_album_layout_revisions r ON ${SAME}
 WHERE ${SCOPE} AND a.may_approve=1 AND r.revision=? AND r.layout_sha256=? AND r.revision=${HEAD}
   AND NOT EXISTS(SELECT 1 FROM json_tree(r.layout_json) WHERE key='id' AND value='')
 ON CONFLICT(studio_id,project_id,album_id,revision) DO NOTHING`;

const authority=async(db,args,right)=>db.prepare(`SELECT p.selection_sha256 AS pin, f.picks_json AS picks
 ${CONTEXT} WHERE ${SCOPE} AND a.${right}=1`).bind(...args).first();

export async function readFixtureAlbumLayout(input={}){
  const args=authorize(input),{db,revision=null}=input;
  valid(revision===null||(Number.isSafeInteger(revision)&&revision>0));
  const row=await db.prepare(GET).bind(...args,revision).first();
  if(!row)return null;
  const {layoutJson,isCurrent,...metadata}=row;
  return {...metadata,isCurrent:!!isCurrent,layout:JSON.parse(layoutJson)};
}

export async function saveFixtureAlbumLayout(input={}){
  const args=authorize(input),{db,expectedRevision,layout}=input;
  valid(Number.isSafeInteger(expectedRevision)&&expectedRevision>=0&&expectedRevision<Number.MAX_SAFE_INTEGER);
  const source=await authority(db,args,'may_edit');
  if(!source)throw fail('ALBUM_LAYOUT_UNAVAILABLE');
  const json=JSON.stringify(snapshot(layout,JSON.parse(source.picks)));
  const hash=await layoutDigest(source.pin,json),revision=expectedRevision+1;
  await db.prepare(SAVE).bind(revision,hash,json,new Date().toISOString(),...args,source.pin,source.picks,expectedRevision).run();
  // Recheck edit authority to distinguish a blocked write from an exact replay.
  // A prior successful revision is a valid retry response, not the current head.
  if(!(await authority(db,args,'may_edit')))throw fail('ALBUM_LAYOUT_UNAVAILABLE');
  const row=await readFixtureAlbumLayout({...input,revision});
  if(!row||row.layoutSha256!==hash)throw fail('ALBUM_LAYOUT_CONFLICT');
  return row;
}

export async function approveFixtureAlbumLayout(input={}){
  const args=authorize(input),{db,revision,layoutSha256}=input;
  valid(Number.isSafeInteger(revision)&&revision>0&&typeof layoutSha256==='string'&&digest.test(layoutSha256));
  if(!(await authority(db,args,'may_approve')))throw fail('ALBUM_LAYOUT_UNAVAILABLE');
  const result=await db.prepare(APPROVE).bind(new Date().toISOString(),...args,revision,layoutSha256).run();
  if(!(await authority(db,args,'may_approve')))throw fail('ALBUM_LAYOUT_UNAVAILABLE');
  const row=await readFixtureAlbumLayout(input);
  const wrote=Number(result.meta?.changes??result.changes)===1;
  if(!row||row.layoutSha256!==layoutSha256||(!wrote&&!row.isCurrent))throw fail('ALBUM_LAYOUT_STALE');
  if(!row.approvedAt)throw fail('ALBUM_LAYOUT_INCOMPLETE');
  return row;
}
