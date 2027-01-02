import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Real existing local worktable click/hash/leave callbacks with inert DOM and
// location history. No mounted child editor, real data, storage, auth or API.
const source=readFileSync(new URL('./app.js',import.meta.url),'utf8');
const index=readFileSync(new URL('./index.html',import.meta.url),'utf8');
function extract(a,b){const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
const skip=index.match(/<a class="sk-skip" href="#studio-main">Skip to workspace<\/a>/)?.[0];
assert.ok(skip);assert.match(index,/<main id="studio-main" tabindex="-1"/);
const callbacks=extract("document.addEventListener('click',event=>{","// Refresh the existing local queue");
const routeSource=extract('function openRoute(tab,scroll=true){','function choose(');
const mayLeave=source.match(/^const mayLeave=.*;$/m)?.[0];
assert.ok(mayLeave);
function fixture({initial='projects',guard=null}={}){
 const calls=[],draws=[],focused=[],scrolled=[],pushes=[],replacements=[];
 let clickHandler,hashHandler;
 const location={hash:'#'+initial};
 const history={state:{fixture:'unchanged'},pushState(state,title,hash){pushes.push({state,hash});location.hash=hash},replaceState(state,title,hash){replacements.push({state,hash});location.hash=hash}};
 const document={addEventListener(name,fn){assert.equal(name,'click');clickHandler=fn}};
 const window={addEventListener(name,fn){assert.equal(name,'hashchange');hashHandler=fn},scrollTo(...args){scrolled.push(args)}};
 const main={focus:o=>focused.push(o),scrollIntoView:o=>scrolled.push(o)};
 const labels={overview:'Overview',gallery:'Gallery',album:'Album',invites:'Invitations',projects:'Projects',clients:'Clients'};
 const cleanup=guard===null?null:{mayLeave:destination=>{calls.push(destination);return guard}};
 const setup=Function('document','window','location','history','main','labels','cleanup','initial','recordDraw',
  'let route=initial;const draw=()=>{const raw=location.hash.slice(1)||"overview";route=Object.hasOwn(labels,raw)?raw:"overview";recordDraw(route)};'+mayLeave+routeSource+callbacks+';return ()=>route');
 const current=setup(document,window,location,history,main,labels,cleanup,initial,r=>draws.push(r));
 const changeHash=hash=>{if(location.hash!==hash){location.hash=hash;hashHandler()}};
 function click(kind,{tab='overview',button=0,metaKey=false,ctrlKey=false,shiftKey=false,altKey=false,defaultPrevented=false}={}){
  const targetLink=kind==='skip'?{href:'#studio-main'}:kind==='nav'?{dataset:{nav:tab},href:'#'+tab}:null;
  const target={closest(selector){
   if(selector==='a.sk-skip[href="#studio-main"]'&&kind==='skip')return targetLink;
   if(selector==='a[data-nav]'&&kind==='nav')return targetLink;
   return null;
  }};
  const ev={target,button,metaKey,ctrlKey,shiftKey,altKey,defaultPrevented,preventDefault(){this.defaultPrevented=true}};
  clickHandler(ev);
  // Simulate the ordinary current-window fragment default only when it was
  // not prevented. Modified activation remains outside this local callback.
  if(targetLink&&!ev.defaultPrevented&&button===0&&!metaKey&&!ctrlKey&&!shiftKey&&!altKey)changeHash(targetLink.href);
  return ev;
 }
 return {click,changeHash,current,location,history,calls,draws,focused,scrolled,pushes,replacements};
}
const focusOnly=f=>{
 assert.deepEqual(f.focused,[{preventScroll:true}]);assert.deepEqual(f.scrolled,[{block:'start'}]);
 assert.deepEqual(f.calls,[]);assert.deepEqual(f.draws,[]);assert.deepEqual(f.pushes,[]);assert.deepEqual(f.replacements,[]);
 assert.deepEqual(f.history.state,{fixture:'unchanged'});
};
for(const initial of ['projects','clients','gallery','overview']){
 test('ordinary Skip to workspace preserves current '+initial+' route and moves focus only',()=>{
  const f=fixture({initial});assert.equal(f.click('skip').defaultPrevented,true);
  assert.equal(f.location.hash,'#'+initial);assert.equal(f.current(),initial);focusOnly(f);
 });
}
for(const guard of [true,false]){
 test('Skip to workspace never consults or triggers the mounted Album leave guard (guard '+guard+')',()=>{
  const f=fixture({initial:'album',guard});
  assert.equal(f.click('skip').defaultPrevented,true);
  assert.equal(f.location.hash,'#album');assert.equal(f.current(),'album');focusOnly(f);
 });
}
test('modified, nonprimary and already prevented skip activations retain existing behavior',()=>{
 for(const options of [{metaKey:true},{ctrlKey:true},{shiftKey:true},{altKey:true},{button:1},{defaultPrevented:true}]){
  const f=fixture({initial:'album',guard:false}),ev=f.click('skip',options);
  assert.equal(ev.defaultPrevented,!!options.defaultPrevented);assert.equal(f.location.hash,'#album');
  assert.deepEqual(f.calls,[]);assert.deepEqual(f.draws,[]);assert.deepEqual(f.focused,[]);assert.deepEqual(f.scrolled,[]);
 }
});
test('unrelated links remain untouched',()=>{
 const f=fixture({initial:'album',guard:false});assert.equal(f.click('other').defaultPrevented,false);
 assert.equal(f.location.hash,'#album');assert.deepEqual(f.calls,[]);assert.deepEqual(f.draws,[]);assert.deepEqual(f.focused,[]);
});
test('existing unguarded ordinary worktable link keeps native fragment navigation',()=>{
 const f=fixture({initial:'projects'}),ev=f.click('nav',{tab:'gallery'});
 assert.equal(ev.defaultPrevented,false);assert.equal(f.location.hash,'#gallery');assert.equal(f.current(),'gallery');
 assert.deepEqual(f.draws,['gallery']);assert.deepEqual(f.calls,[]);assert.deepEqual(f.focused,[{preventScroll:true}]);assert.deepEqual(f.scrolled,[[0,0]]);
});
test('existing guarded approved navigation performs one guarded route change and normal focus',()=>{
 const f=fixture({initial:'album',guard:true}),ev=f.click('nav',{tab:'gallery'});
 assert.equal(ev.defaultPrevented,true);assert.equal(f.location.hash,'#gallery');assert.equal(f.current(),'gallery');
 assert.deepEqual(f.calls,['the gallery desk']);assert.deepEqual(f.draws,['gallery']);assert.equal(f.pushes.length,1);
 assert.deepEqual(f.focused,[{preventScroll:true}]);assert.deepEqual(f.scrolled,[[0,0]]);
});
test('existing guarded refused ordinary route never redraws or changes hash',()=>{
 const f=fixture({initial:'album',guard:false}),ev=f.click('nav',{tab:'gallery'});
 assert.equal(ev.defaultPrevented,true);assert.equal(f.location.hash,'#album');assert.equal(f.current(),'album');
 assert.deepEqual(f.calls,['the gallery desk']);assert.deepEqual(f.draws,[]);assert.deepEqual(f.focused,[]);assert.deepEqual(f.scrolled,[]);assert.deepEqual(f.pushes,[]);
});
test('direct hash or Back/Forward still checks the existing guard and restores refused route',()=>{
 const f=fixture({initial:'album',guard:false});f.changeHash('#clients');
 assert.equal(f.location.hash,'#album');assert.equal(f.current(),'album');assert.deepEqual(f.calls,['the clients desk']);
 assert.deepEqual(f.replacements,[{state:f.history.state,hash:'#album'}]);assert.deepEqual(f.draws,[]);assert.deepEqual(f.focused,[]);
 const accepted=fixture({initial:'album',guard:true});accepted.changeHash('#clients');
 assert.equal(accepted.location.hash,'#clients');assert.equal(accepted.current(),'clients');assert.deepEqual(accepted.calls,['the clients desk']);assert.deepEqual(accepted.draws,['clients']);
});
test('unknown direct fragment retains existing Overview fallback, not a new worktable route',()=>{
 const f=fixture({initial:'clients'});f.changeHash('#unknown-existing-fallback');
 assert.equal(f.current(),'overview');assert.deepEqual(f.draws,['overview']);
});
