export const LIMIT=2500;
export const EMPTY=()=>({version:1,family:[],couple:[],approvals:[],sources:{},notes:{},target:null});
export const unique=xs=>[...new Set(xs)];
export function validName(s){return typeof s==='string'&&s.trim()&&s.length<=255&&!/[\\/\x00-\x1f\x7f]/.test(s)&&s!=='.'&&s!=='..'}
export function validGroup(s){return typeof s==='string'&&s.trim()&&s.trim().length<=90&&!/[\x00-\x1f\x7f]/.test(s)}
export function record(value){const r=value&&typeof value==='object'?value:{};return {version:1,family:unique((Array.isArray(r.family)?r.family:[]).filter(x=>typeof x==='string')),couple:unique((Array.isArray(r.couple)?r.couple:[]).filter(x=>typeof x==='string')),approvals:Array.isArray(r.approvals)?r.approvals:[],sources:{...(r.sources||{})},notes:{...(r.notes||{})},target:Number.isInteger(r.target)&&r.target>0&&r.target<=LIMIT?r.target:null}}
export function toggle(state,role,id,photos){if(!['family','couple'].includes(role)||!photos.some(p=>p.id===id))throw Error('This proof cannot be selected in this view.');const s=record(state);s[role]=s[role].includes(id)?s[role].filter(x=>x!==id):[...s[role],id];return s}
export function makeApproval(state,photos,time=new Date().toISOString()){
 const s=record(state);if(!s.couple.length)throw Error('Choose at least one photo before approving.');
 if(s.target!==null&&s.couple.length!==s.target)throw Error('The studio requested exactly '+s.target+' proofs; you currently have '+s.couple.length+'.');
 const ids=new Set(s.couple), found=photos.filter(p=>ids.has(p.id));
 if(found.length!==ids.size||new Set(found.map(p=>p.id)).size!==ids.size)throw Error('A chosen proof has changed. Refresh the contact sheet before approving.');
 const rows=found.map(p=>({id:p.id,name:p.name,ceremony:p.ceremony||'',sha256:s.sources[p.id]?.sha256||'',path:s.sources[p.id]?.path||'',note:s.notes[p.id]||''})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const last=s.approvals.at(-1);if(last&&JSON.stringify(last.rows)===JSON.stringify(rows))return {state:s,snapshot:last,created:false};
 const snapshot={revision:(last?.revision||0)+1,approvedAt:time,rows};return {state:{...s,approvals:[...s.approvals,snapshot]},snapshot,created:true}
}
export function csvCell(v){let x=String(v??'');if(/^[\s\uFEFF]*[=+@-]/u.test(x)||/^[\t\r\n]/.test(x))x="'"+x;return '"'+x.replaceAll('"','""')+'"'}
export function exportCSV(snap){if(!snap||!snap.rows.length)throw Error('No approved revision.');return [['revision','approved_at','ceremony','original_filename','source_relative_path','source_sha256','proof_id','couple_note'],...snap.rows.map(r=>[snap.revision,snap.approvedAt,r.ceremony,r.name,r.path,r.sha256,r.id,r.note])].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n'}
// The CSV deliberately quotes spreadsheet-sensitive text. For machine matching,
// serialize the same frozen rows without changing any approved field.
export function exportManifest(snap){
 if(!snap||!snap.rows.length)throw Error('No approved revision.');
 const rows=snap.rows.map(r=>({proof_id:r.id,ceremony:r.ceremony,original_filename:r.name,source_relative_path:r.path,source_sha256:r.sha256,couple_note:r.note}));
 return JSON.stringify({schema:'shubhavele.approved-gallery-selection.v1',revision:snap.revision,approved_at:snap.approvedAt,rows},null,2)+'\n';
}
export function filterPhotos(items,group,filter,state){const f=new Set(state.family),c=new Set(state.couple);return items.filter(p=>(!group||p.ceremony===group)&&(!filter||filter==='family'&&f.has(p.id)||filter==='couple'&&c.has(p.id)||filter==='unpicked'&&!c.has(p.id)))}
