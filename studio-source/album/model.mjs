// Album negative: editable working copy; immutable proofs only include visible boxes.
export const LAYOUTS = Object.freeze({hero: {label:'Full frame',n:1}, mat:{label:'Gallery mat',n:1}, diptych:{label:'Side by side',n:2}, stack:{label:'Two bands',n:2}, trio:{label:'Feature + two',n:3}, contact:{label:'Contact sheet',n:4}});
export const FORMATS = Object.freeze({square:{label:'Square pages',ratio:2},portrait:{label:'Portrait pages',ratio:1.5},landscape:{label:'Landscape pages',ratio:2.5}});
// The Studio file picker and standalone client form enforce the same byte bound.
export const MAX_OFFLINE_RESPONSE_BYTES = 256 * 1024;
export const clone = x => JSON.parse(JSON.stringify(x));
const key = () => globalThis.crypto.randomUUID();
const box = () => ({id:'',x:50,y:50});
export const page = layout => ({layout,boxes:Array.from({length:4},box)});
export const spread = () => ({id:key(),title:'',mode:'pages',left:page('mat'),right:page('hero'),panorama:page('hero')});
export function album(title='Wedding album') {return {version:1,title,format:'square',spreads:[spread()],proofs:[]};}
export function activePages(s) {return s.mode==='panorama'?['panorama']:['left','right'];}
export function activeBoxes(p) {return p.boxes.slice(0,LAYOUTS[p.layout]?.n||1);}
export function setLayout(s,side,layout){if(!Object.hasOwn(LAYOUTS,layout)||!['left','right','panorama'].includes(side))throw Error('Unknown layout');s[side].layout=layout;}
export function setFrame(p,i,id,x=50,y=50){if(!Number.isInteger(i)||i<0||i>=4)throw Error('Invalid frame');const clamp=n=>Math.min(100,Math.max(0,Number.isFinite(+n)?+n:50));p.boxes[i]={id:String(id),x:clamp(x),y:clamp(y)};}
export function draftSnapshot(a){return {title:a.title,format:a.format,spreads:a.spreads.map(s=>({id:s.id,title:s.title,mode:s.mode,...Object.fromEntries(activePages(s).map(side=>[side,{layout:s[side].layout,boxes:clone(activeBoxes(s[side]))}]))}))};}
// Compare JSON-safe visible snapshots without changing their stored bytes or array order.
const layoutSnapshotKey=value=>JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.keys(item).sort().map(k=>[k,item[k]])):item);
export function freezeProof(a,photos,{date=new Date().toISOString(),source='gallery',photoSelection=null,missingMediaOf=null}={}) {
 const snap=draftSnapshot(a), available=new Map(photos.map(p=>[p.id,p])),assets={};
 if(!snap.spreads.length)throw Error('Add a spread before making a proof.');
 for(const [si,s] of snap.spreads.entries())for(const side of activePages(s))for(const [i,f] of activeBoxes(s[side]).entries()) {
  const p=available.get(f.id);if(!p)throw Error('Spread '+(si+1)+': choose an available photo for '+side+' frame '+(i+1)+'.');
  assets[f.id]={id:p.id,name:p.name||'Photo',ceremony:p.ceremony||''};
 }
 if(!Object.hasOwn(FORMATS,snap.format))throw Error('Choose a page format.');
 const selection=source==='approved'&&Number.isSafeInteger(photoSelection?.revision)&&photoSelection.revision>0&&typeof photoSelection.approvedAt==='string'?
  {revision:photoSelection.revision,approvedAt:photoSelection.approvedAt}:null;
 const last=a.proofs.at(-1);
 // The caller may allow a new identical layout only after confirming that
 // the latest proof's own frozen media is missing. Never alter that proof.
 if(last&&layoutSnapshotKey(last.snapshot)===layoutSnapshotKey(snap)&&last.source===source&&
    last.photoSelection?.revision===selection?.revision&&last.photoSelection?.approvedAt===selection?.approvedAt&&missingMediaOf!==last.id)
  throw Object.assign(Error('This layout already has a proof. Open the existing revision.'),{code:'ALBUM_DUPLICATE_PROOF'});
 const v={id:key(),number:(last?.number||0)+1,created:date,source,...(selection?{photoSelection:selection}:{}),assets,snapshot:snap,reviews:{}};a.proofs.push(v);return v;
}
export function review(proof,spreadId,decision,note,reviewer=''){
 if(!proof.snapshot.spreads.some(s=>s.id===spreadId))throw Error('This spread is not in this proof.');
 if(!['approved','changes','note'].includes(decision))throw Error('Choose a review action.');
 note=String(note||'').trim().slice(0,1000);reviewer=String(reviewer||'').trim().slice(0,80);
 if(decision!=='approved'&&!note)throw Error('Add a note so the studio knows what to change.');
 if(!proof.reviews[spreadId])proof.reviews[spreadId]=[];
 proof.reviews[spreadId].push({id:key(),at:new Date().toISOString(),decision,note,reviewer});
}
export function status(proof,spreadId){return [...(proof.reviews[spreadId]||[])].reverse().find(x=>x.decision!=='note')?.decision||'pending';}
export function summary(proof){const states=proof.snapshot.spreads.map(s=>status(proof,s.id));return {approved:states.filter(s=>s==='approved').length,total:states.length,changes:states.includes('changes'),complete:states.length>0&&states.every(s=>s==='approved')};}
export function move(arr,from,to){if(from<0||from>=arr.length||to<0||to>=arr.length)return;const [v]=arr.splice(from,1);arr.splice(to,0,v);}
export function applyOfflineReview(proof,response){if(response?.kind!=='shubhavele.album.review.1'||response.revision!==proof.id||!Array.isArray(response.spreads)||typeof response.id!=='string'||response.id.length>100||!response.id)throw Error('This is not a response to this proof revision.');
 if((proof.imported||[]).includes(response.id))throw Error('This response was already imported.');
 const expected=new Set(proof.snapshot.spreads.map(s=>s.id));if(response.spreads.length!==expected.size)throw Error('The response is missing a spread.');
 const result=clone(proof);for(const row of response.spreads){if(!expected.delete(row.id)||!['approved','changes'].includes(row.decision))throw Error('Invalid spread in response.');review(result,row.id,row.decision,row.note,String(response.reviewer||'Reviewer').slice(0,55)+' (offline file)');}
 proof.reviews=result.reviews;(proof.imported??=[]).push(response.id);
}

// An exchange format for this application's built-in geometry, never an album or proof snapshot.
export const LAYOUT_CARD_MAX_BYTES=1024;
const kind='shubhavele.album.layout.1';
const own=(v,k)=>Object.hasOwn(v,k);
const invalid=()=>Error('Choose a Shubhavele layout-only file (version 1). No spread was added.');
const layout=v=>typeof v==='string'&&own(LAYOUTS,v);
function validate(c){
 if(!c||typeof c!=='object'||Array.isArray(c)||c.kind!==kind)throw invalid();
 const sides=c.mode==='pages'?['left','right']:c.mode==='panorama'?['panorama']:null;
 if(!sides||Object.keys(c).length!==2+sides.length||!['kind','mode',...sides].every(k=>own(c,k))||!sides.every(k=>layout(c[k])))throw invalid();
 return sides;
}
export function encodeLayoutCard(s){
 const c={kind,mode:s.mode};
 if(s.mode==='pages'){c.left=s.left?.layout;c.right=s.right?.layout;}
 else if(s.mode==='panorama')c.panorama=s.panorama?.layout;
 validate(c);
 return JSON.stringify(c,null,2)+'\n';
}
export function newSpreadFromLayout(text){
 if(typeof text!=='string'||text.length>LAYOUT_CARD_MAX_BYTES)throw invalid();
 let c;try{c=JSON.parse(text);}catch{throw invalid();}
 const sides=validate(c);
 // A valid v1 card is a flat string-only object. Count JSON string tokens
 // after parsing to reject otherwise discarded duplicate members.
 if((text.match(/"(?:[^"\\]|\\.)*"/g)||[]).length!==2*Object.keys(c).length)throw invalid();
 const s=spread();s.mode=c.mode;
 for(const side of sides)s[side].layout=c[side];
 return s;
}

// Omit defaults so a reopened legacy proof keeps its original snapshot identity.
export function frameAdjustment(frame) {
 const zoom=frame.zoom===undefined?100:frame.zoom;
 const rotation=frame.rotation===undefined?0:frame.rotation;
 if(!Number.isInteger(zoom)||zoom<100||zoom>300||![0,90,180,270].includes(rotation))
   throw Error('Invalid frame adjustment');
 return {zoom,rotation};
}
export function adjustFrame(frame,field,value){
 if(!['zoom','rotation'].includes(field))throw Error('Invalid frame adjustment');
 frameAdjustment({...frame,[field]:value});
 if(value===(field==='zoom'?100:0))delete frame[field];
 else frame[field]=value;
}

// Frozen proofs omit inactive pages and boxes. Rebuild those as empty placeholders.
export function restoreLayout(snapshot){
 const draft=clone(snapshot);
 draft.spreads=draft.spreads.map(saved=>{
  const fresh=spread();
  fresh.id=saved.id;fresh.title=saved.title;fresh.mode=saved.mode;
  for(const side of activePages(saved)){
   const source=saved[side];
   setLayout(fresh,side,source.layout);
   source.boxes.forEach((b,i)=>{
    frameAdjustment(b);
    fresh[side].boxes[i]=b;
   });
  }
  return fresh;
 });
 return {title:draft.title,format:draft.format,spreads:draft.spreads};
}
