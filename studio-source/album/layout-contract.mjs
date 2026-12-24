import {frameAdjustment,FORMATS,LAYOUTS,activePages} from './model.mjs';
const fail=code=>Object.assign(new Error(code),{code});
const id=(v,max=128)=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v&&!/[\u0000-\u001f\u007f]/u.test(v);
const text=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f]/u.test(v);
const digest=/^[a-f0-9]{64}$/u;
const keys=(v,required)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===required.length&&required.every(k=>Object.hasOwn(v,k));
const valid=(ok,code='ALBUM_LAYOUT_INVALID')=>{if(!ok)throw fail(code)};
// Input is the existing album editor's visible draftSnapshot(), not its full
// local draft (which can contain hidden pages, storage URLs or old proofs).
export function validateAlbumLayoutSnapshot(layout,picks){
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
export async function albumLayoutDigest(pin,json){
  const bytes=new TextEncoder().encode(JSON.stringify(['shubhavele.album-layout.v1',pin,json]));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    b=>b.toString(16).padStart(2,'0')).join('');
}

