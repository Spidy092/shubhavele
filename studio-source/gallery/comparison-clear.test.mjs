import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {filterPhotos} from './model.mjs';
const source=readFileSync(new URL('./index.mjs',import.meta.url),'utf8');
const line=part=>{const rows=source.split('\n').filter(l=>l.includes(part));assert.equal(rows.length,1,part);return rows[0]};
const between=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return source.slice(i,j)};
const controls=line("shell.append(E('div',{class:'pg-filters'}");
const drawPrefix=between(' function draw(){','  const shell='),focusHelper=between(' function redrawKeepingFocus',' function turnPage');
const clearId=line('function clearId(a)'),groups=line('const groups=[...new Set(photos.map');
function fixture(compareInitial){
 const photos=[{id:'a',ceremony:'Earlier'},{id:'b',ceremony:'Earlier'},...Array.from({length:30},(_,i)=>({id:'later-'+i,ceremony:'Current'}))];
 const document={activeElement:{outside:true}},outside=document.activeElement;
 const element=(attrs={})=>({attrs,disabled:Object.hasOwn(attrs,'disabled'),focus(){assert.equal(this.disabled,false);document.activeElement=this}});
 let nodes=[],shown=[],messages=[];
 const E=(tag,attrs={},children=[])=>({tag,attrs,children});
 const btn=(label,action,cls,attrs)=>Object.assign(element(attrs),{label,click(){action({currentTarget:this})}});
 const sel=(value,options,cb,label)=>Object.assign(element({'aria-label':label}),{value,options});
 const wrapLabel=(_label,control)=>control;
 const shell={append(container){nodes=container.children}};
 const root={querySelector(selector){const m=selector.match(/^\[([^=\]]+)(?:="([^"]+)")?\]$/);assert.ok(m,selector);return nodes.find(n=>Object.hasOwn(n.attrs,m[1])&&(m[2]===undefined||n.attrs[m[1]]===m[2]))??null}};
 const state=()=>({family:[],couple:[],approvals:[]}),notice=s=>messages.push(s);
 const openProof=()=>assert.fail('No actual proof/media in this inert fixture');
 const make=Function('photos','compareInitial','document','root','E','btn','sel','wrapLabel','shell','state','notice','openProof','filterPhotos','show',
  "let active=true,group='Current',filter='unpicked',page=2,compare=[...compareInitial];"+clearId+'\n'+focusHelper+'\n'+drawPrefix+'\nconst status=null;'+groups+'\n'+controls+"\nshow(filtered.slice((page-1)*24,page*24).map(p=>p.id));}\ndraw();return {view:()=>({group,filter,page,compare:[...compare]})};");
 const f=make(photos,compareInitial,document,root,E,btn,sel,wrapLabel,shell,state,notice,openProof,filterPhotos,ids=>{shown=ids});
 return {...f,root,document,outside,messages,shown:()=>shown};
}
test('comparison basket containing off-view rows can be cleared without changing view or other filters',()=>{
 const f=fixture(['a','b']),clear=f.root.querySelector('[data-gallery-clear-compare]');assert.ok(clear&&!clear.disabled);
 assert.deepEqual(f.shown(),Array.from({length:6},(_,i)=>'later-'+(24+i)));
 assert.equal(f.root.querySelector('[data-gallery-open-compare]').label,'Compare (2/2)');
 clear.focus();clear.click();
 assert.deepEqual(f.view(),{group:'Current',filter:'unpicked',page:2,compare:[]});
 assert.deepEqual(f.shown(),Array.from({length:6},(_,i)=>'later-'+(24+i)));
 assert.equal(f.root.querySelector('[data-gallery-open-compare]').disabled,true);
 assert.equal(f.root.querySelector('[data-gallery-clear-compare]').disabled,true);
 assert.equal(f.document.activeElement,f.root.querySelector('[aria-label="Filter by selection"]'));
 assert.deepEqual(f.messages,['Comparison cleared.']);
});
test('single off-view selection can also be cleared without stealing unrelated focus',()=>{
 const f=fixture(['a']),clear=f.root.querySelector('[data-gallery-clear-compare]');assert.ok(clear&&!clear.disabled);
 clear.click();assert.deepEqual(f.view().compare,[]);assert.equal(f.document.activeElement,f.outside);
});
test('no cross-ceremony comparison is discarded before deliberate action',()=>{
 const f=fixture(['a','later-0']);assert.deepEqual(f.view().compare,['a','later-0']);
 assert.equal(f.root.querySelector('[data-gallery-open-compare]').disabled,false);
});
