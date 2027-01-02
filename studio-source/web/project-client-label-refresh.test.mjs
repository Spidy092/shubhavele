import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing local search/row refresh and storage notification callbacks only.
// Fictional lists and inert focus/dialog objects; no actual storage or data.
const app=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const store=readFileSync(new URL('./store.js',import.meta.url),'utf8');
const extract=(start,end)=>{const a=app.indexOf(start),b=app.indexOf(end,a);assert.ok(a>=0&&b>a,start);return app.slice(a,b);};
const filters=extract(' function applyFilters(){','\n refreshProjectQueue=()=>');
const refresh=extract(' refreshProjectQueue=()=>{','\n filters.onsubmit=');
const storage=extract("window.addEventListener('storage',ev=>{","\ntry{await init();draw()}");
const close=extract("dialog.addEventListener('close',()=>{","\nfunction getDialog");
const root=store.match(/^const ROOT='([^']+)';$/m)?.[1];
assert.ok(root);
const PROJECTS_STORAGE_KEY=root+'projects',CLIENTS_STORAGE_KEY=root+'clients';
function fixture({initialQuery='old fictional',initialRoute='projects',empty=false}={}){
 let projectRows=empty?[]:[{id:'fictional-project',title:'Fictional wedding',clientId:'fictional-client',venue:'Fictional garden',stage:'Planning'}];
 let clientRows=[{id:'fictional-client',name:'Old fictional name'}];
 const document={activeElement:null},outside={id:'outside'};
 const query={value:initialQuery,selectionStart:2,selectionEnd:5,isConnected:true,focus(){document.activeElement=this;}};
 const stage={value:'Planning'},count={textContent:''},projectFilters={};
 const grid={children:[],contains(el){return this.children.some(row=>Object.values(row.buttons).includes(el));}};
 const dialog={open:false,typed:'Fictional unsaved local form',clears:0,replaceChildren(){this.clears++;this.typed='';},addEventListener(name,fn){assert.equal(name,'close');this.closed=fn;}};
 let rendered=[],renderCalls=0,draws=0,handler;
 const render=(items,names)=>{
  if(grid.contains(document.activeElement))document.activeElement=null;
  renderCalls++;rendered=items.map(p=>[p.id,names.get(p.clientId)]);
  grid.children=items.map(p=>{
   const row={dataset:{project:p.id},buttons:{},querySelector(sel){return this.buttons[sel.slice(6,-1)]??null;}};
   for(const action of ['open','edit','delete'])row.buttons[action]={action,closest:()=>row,hasAttribute:name=>name==='data-'+action,focus(options){this.focusOptions=options;document.activeElement=this;}};
   return row;
  });
 };
 const draw=()=>{draws++;};
 const searchText=x=>String(x??'').normalize('NFC').toLocaleLowerCase(),stageOf=p=>p.stage||'Planning';
 const window={addEventListener(name,fn){assert.equal(name,'storage');handler=fn;}};
 const run=new Function('projects','clients','query','stage','count','projectFilters','searchText','stageOf','render','draw','grid','dialog','document','window','PROJECTS_STORAGE_KEY','CLIENTS_STORAGE_KEY','initialRoute',`
 let route=initialRoute,tabProject='fictional-project',projectQueuePending=false,refreshProjectQueue=null,clientQueuePending=false;
 ${filters}${refresh}${storage}${close}
 return {applyFilters,pending:()=>projectQueuePending,routeTo:r=>route=r};
 `);
 const actual=run(()=>projectRows,()=>clientRows,query,stage,count,projectFilters,searchText,stageOf,render,draw,grid,dialog,document,window,PROJECTS_STORAGE_KEY,CLIENTS_STORAGE_KEY,initialRoute);
 if(!empty)actual.applyFilters();
 return {actual,document,outside,query,stage,count,grid,dialog,
  rename:name=>{clientRows=[{id:'fictional-client',name}];},
  removeProject:()=>{projectRows=[];},
  event:key=>handler({key}),clientsEvent:()=>handler({key:CLIENTS_STORAGE_KEY}),projectsEvent:()=>handler({key:PROJECTS_STORAGE_KEY}),
  closeDialog:()=>{dialog.open=false;dialog.closed();},
  view:()=>({rendered,renderCalls,draws,count:count.textContent,pending:actual.pending()}),
 };
}
test('uses the exact existing client projection key without adding storage behavior',()=>{
 assert.match(store,/export const CLIENTS_STORAGE_KEY=ROOT\+'clients';/);
 assert.match(app,/import \{[^\n]*PROJECTS_STORAGE_KEY,CLIENTS_STORAGE_KEY\} from '\.\/store\.js';/);
});
test('client-only rename refreshes linked search results and preserves filter and search selection',()=>{
 const f=fixture();f.query.focus();
 assert.deepEqual(f.view().rendered,[['fictional-project','Old fictional name']]);
 assert.equal(f.view().count,'1 of 1 project');
 f.rename('New fictional name');f.clientsEvent();
 assert.deepEqual(f.view().rendered,[]);assert.equal(f.view().count,'0 of 1 project');
 assert.equal(f.query.value,'old fictional');assert.equal(f.stage.value,'Planning');
 assert.equal(f.document.activeElement,f.query);assert.deepEqual([f.query.selectionStart,f.query.selectionEnd],[2,5]);
 f.query.value='new fictional';f.actual.applyFilters();
 assert.deepEqual(f.view().rendered,[['fictional-project','New fictional name']]);assert.equal(f.view().count,'1 of 1 project');
 assert.equal(f.view().draws,0);
});
test('same visible project keeps its focused action while the linked label changes',()=>{
 const f=fixture({initialQuery:'wedding'}),old=f.grid.children[0].buttons.open;old.focus();
 f.rename('New fictional name');f.clientsEvent();
 const current=f.grid.children[0].buttons.open;
 assert.notEqual(old,current);assert.equal(f.document.activeElement,current);
 assert.deepEqual(current.focusOptions,{preventScroll:true});
 assert.deepEqual(f.view().rendered,[['fictional-project','New fictional name']]);
});
test('project disappearing from current client search returns its focused action to Search',()=>{
 const f=fixture(),action=f.grid.children[0].buttons.edit;action.focus();
 f.rename('New fictional name');f.clientsEvent();
 assert.deepEqual(f.view().rendered,[]);assert.equal(f.document.activeElement,f.query);
});
test('client label refresh defers while a dialog is open, then applies once after close',()=>{
 const f=fixture({initialQuery:'wedding'});f.dialog.open=true;
 f.rename('Intermediate fictional name');f.clientsEvent();
 f.rename('Final fictional name');f.clientsEvent();
 assert.equal(f.view().pending,true);assert.equal(f.view().renderCalls,1);
 assert.deepEqual(f.view().rendered,[['fictional-project','Old fictional name']]);
 assert.equal(f.dialog.clears,0);assert.equal(f.dialog.typed,'Fictional unsaved local form');
 f.closeDialog();assert.equal(f.dialog.clears,1);assert.equal(f.view().pending,false);assert.equal(f.view().renderCalls,2);
 assert.deepEqual(f.view().rendered,[['fictional-project','Final fictional name']]);
});
test('client events do not refresh unrelated routes or an empty project queue',()=>{
 for(const initialRoute of ['overview','clients','gallery','album','invites']){
  const f=fixture({initialRoute});f.rename('New fictional name');f.clientsEvent();
  assert.equal(f.view().renderCalls,1);assert.equal(f.view().draws,0);assert.equal(f.view().pending,false);
 }
 const f=fixture({empty:true});f.clientsEvent();assert.equal(f.view().renderCalls,0);assert.equal(f.view().draws,0);
});
test('project storage refresh and existing removed-project handling remain unchanged',()=>{
 const f=fixture({initialQuery:'wedding'});f.rename('New fictional name');f.projectsEvent();
 assert.deepEqual(f.view().rendered,[['fictional-project','New fictional name']]);
 f.removeProject();f.projectsEvent();assert.equal(f.view().draws,1);
});
