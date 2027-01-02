import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {filterPhotos} from './model.mjs';
const source=readFileSync(new URL('./index.mjs',import.meta.url),'utf8');
const prefix=source.split(' function draw(){')[1].split('  const shell=')[0];
function drawState({photos=[],group='',filter='',page=1}){
 const state=()=>({family:[],couple:[],approvals:[]}),clearId=ids=>ids.filter(id=>photos.some(p=>p.id===id));
 let active=true,compare=[];
 const render=Function('active','state','photos','group','filter','page','compare','clearId','filterPhotos',prefix+'\nreturn {group,filter,page,ids:filtered.map(p=>p.id)};');
 return render(active,state,photos,group,filter,page,compare,clearId,filterPhotos);
}
const p=(id,ceremony)=>({id,ceremony});
test('a disappeared ceremony resets to All and exposes remaining contact sheet metadata',()=>{
 assert.deepEqual(drawState({photos:[p('b','Reception')],group:'Mehendi',page:2}),{group:'',filter:'',page:1,ids:['b']});
});
test('a still-present ceremony retains its filter',()=>{
 assert.deepEqual(drawState({photos:[p('a','Mehendi'),p('b','Reception')],group:'Mehendi'}),{group:'Mehendi',filter:'',page:1,ids:['a']});
});
test('automatic ceremony reset preserves other explicitly selected filters',()=>{
 assert.deepEqual(drawState({photos:[p('b','Reception')],group:'Mehendi',filter:'unpicked'}),{group:'',filter:'unpicked',page:1,ids:['b']});
});
test('an emptied contact sheet does not retain stale ceremony',()=>{
 assert.deepEqual(drawState({group:'Mehendi'}),{group:'',filter:'',page:1,ids:[]});
});
test('all-ceremony view stays unchanged',()=>{
 assert.deepEqual(drawState({photos:[p('a','Mehendi'),p('b','Reception')]}),{group:'',filter:'',page:1,ids:['a','b']});
});
