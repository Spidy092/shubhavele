import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('./index.mjs',import.meta.url),'utf8');
const start=source.indexOf(' async function refresh(){'),end=source.indexOf(' function sync(',start);
assert.ok(start>=0&&end>start);
const refresh=source.slice(start,end);
function fixture(){
 const pending=[],draws=[],root={children:[],replaceChildren(...xs){this.children=xs}};
 const document={activeElement:{outside:true}},focusTarget={focus(){document.activeElement=this}};
 const find=(nodes,sel)=>{for(const n of nodes){if(n.attrs&&sel==='[data-gallery-load-retry]'&&Object.hasOwn(n.attrs,'data-gallery-load-retry'))return n;const nested=find(n.children||[],sel);if(nested)return nested}return null};
 root.querySelector=sel=>sel==='[aria-label="Filter by ceremony"]'?focusTarget:find(root.children,sel);
 const ctx={getAlbumSource:()=>new Promise((resolve,reject)=>pending.push({resolve,reject})),listPhotos:()=>assert.fail('No read fallback in inert fixture')};
 const E=(tag,attrs={},children=[])=>({tag,attrs,children,focus(){document.activeElement=this},getAttribute(k){return this.attrs[k]??null},setAttribute(k,v){this.attrs[k]=v}});
 const btn=(label,action,cls,attrs)=>({...E('button',{text:label,...attrs}),click:action,focus(){document.activeElement=this}});
 const draw=()=>{draws.push(true);root.replaceChildren({tag:'contact-sheet'})};
 const make=Function('ctx','root','document','E','btn','draw',
  'let active=true,renderTicket=0,photos=[],albumSource=null;'+refresh+';return {refresh,leave:()=>active=false};');
 return {...make(ctx,root,document,E,btn,draw),root,document,focusTarget,pending,draws,retry:()=>root.querySelector('[data-gallery-load-retry]')};
}
const reject=async(f,p)=>{f.pending.at(-1).reject(Error('Fictional metadata unavailable'));await p};
test('failed ordinary contact sheet has a retry; keyboard recovery restores focus and ignores repeated pending retry',async()=>{
 const f=fixture();await reject(f,f.refresh());const retry=f.retry();assert.ok(retry);retry.focus();const recovering=retry.click();retry.click();assert.equal(f.pending.length,2);assert.equal(retry.getAttribute('aria-disabled'),'true');assert.equal(retry.textContent,'Retrying contact sheet…');f.pending.at(-1).resolve({photos:[]});await recovering;
 assert.equal(f.draws.length,1);assert.equal(f.document.activeElement,f.focusTarget);
});
test('repeat failures keep retry focused and leave stale failure unable to replace newer contact sheet',async()=>{
 const f=fixture();await reject(f,f.refresh());const retry=f.retry();assert.ok(retry);retry.focus();await reject(f,retry.click());assert.ok(f.retry()!==retry);assert.equal(f.document.activeElement,f.retry());
 const older=f.refresh(),newer=f.refresh();f.pending.at(-1).resolve({photos:[]});await newer;f.pending.at(-2).reject(Error('Older fictional failure'));await older;
 assert.equal(f.draws.length,1);assert.equal(f.retry(),null);
});
test('ordinary current success and late completion after exit retain existing behavior',async()=>{
 const f=fixture();const run=f.refresh();f.pending[0].resolve({photos:[]});await run;assert.equal(f.draws.length,1);
 const late=f.refresh();f.leave();f.pending[1].reject(Error('Late fictional failure'));await late;assert.equal(f.retry(),null);assert.equal(f.draws.length,1);
});
test('recovery does not steal keyboard focus when the user has moved elsewhere',async()=>{
 const f=fixture();await reject(f,f.refresh());const retry=f.retry();assert.ok(retry);retry.focus();const run=retry.click();const outside={outside:true};f.document.activeElement=outside;
 f.pending.at(-1).resolve({photos:[]});await run;assert.equal(f.document.activeElement,outside);assert.equal(f.draws.length,1);
});
