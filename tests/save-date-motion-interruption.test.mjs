import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';

// Exercise the actual public motion client with explicitly controlled frame and
// timer queues. This is not a browser, rendering, route or accessibility test.
const source=await readFile(new URL('../src/lib/save-date-client.ts',import.meta.url),'utf8');
const compiled=stripTypeScriptTypes(source).replace('export function','function');
function fixture(reduced=false){
  const frames=new Map(),timers=new Map(),classes=new Set();
  let next=0,focused='',scrolled=false;
  function element(id){
    const handlers=new Map();
    return {
      hidden:true,textContent:'',dataset:{opening:'Open invitation'},
      addEventListener(type,fn){handlers.set(type,fn)},
      fire(type){handlers.get(type)?.({preventDefault(){}})},
      focus(){focused=id},
      scrollIntoView(){scrolled=true}
    };
  }
  const play=element('play'),skip=element('skip'),date=element('date'),status=element('status');
  const selectors={'[data-svt-play]':play,'[data-svt-skip]':skip,'#wedding-date':date,'[data-svt-status]':status};
  const scene={
    dataset:{duration:'1800'},
    querySelector:selector=>selectors[selector],
    classList:{
      add:(...items)=>items.forEach(item=>classes.add(item)),
      remove:(...items)=>items.forEach(item=>classes.delete(item)),
      contains:item=>classes.has(item)
    }
  };
  const reduce=element('reduce');
  reduce.matches=reduced;
  const window={
    matchMedia:()=>reduce,
    requestAnimationFrame(fn){frames.set(++next,fn);return next},
    cancelAnimationFrame:id=>frames.delete(id),
    setTimeout(fn){timers.set(++next,fn);return next},
    clearTimeout:id=>timers.delete(id)
  };
  new Function('window','document',compiled+'\nwireSaveDate()')(window,{querySelector:()=>scene});
  function runQueue(queue){
    const callbacks=[...queue.values()];queue.clear();
    for(const callback of callbacks)callback();
  }
  return {play,skip,status,classes,frames,timers,
    focus:()=>focused,scrolled:()=>scrolled,
    flush:()=>runQueue(frames),tick:()=>runQueue(timers),
    setReduce(value){reduce.matches=value;reduce.fire('change')}
  };
}
function settled(x){
  assert(x.classes.has('revealed'));
  assert(x.classes.has('instant'));
  assert.equal(x.frames.size,0);
  assert.equal(x.timers.size,0);
  assert.equal(x.status.textContent,'Date revealed.');
  assert.equal(x.skip.textContent,'Skip to date');
}
test('same-turn open then skip cancels queued opening and focuses date',()=>{
  const x=fixture();
  x.play.fire('click');x.skip.fire('click');x.flush();x.flush();x.tick();
  settled(x);assert.equal(x.focus(),'date');assert(x.scrolled());
});
test('skip between the two animation frames cancels the queued callback',()=>{
  const x=fixture();
  x.play.fire('click');x.flush();assert.equal(x.frames.size,1);
  x.skip.fire('click');x.flush();settled(x);assert.equal(x.focus(),'date');
});
test('replay during opening cancels the old settlement timer',()=>{
  const x=fixture();
  x.play.fire('click');x.flush();x.flush();assert.equal(x.timers.size,1);
  x.play.fire('click');assert.equal(x.timers.size,0);
  x.flush();x.flush();assert.equal(x.timers.size,1);
  x.tick();settled(x);assert.equal(x.focus(),'');
});
test('reduced-motion preference during queued opening settles without replay',()=>{
  const x=fixture();
  x.play.fire('click');x.flush();x.setReduce(true);x.flush();
  settled(x);assert.equal(x.play.textContent,'Show still');
  x.setReduce(false);settled(x);assert.equal(x.play.textContent,'Replay animation');
});
test('reduced-motion preference during active opening settles and explicit replay remains available',()=>{
  const x=fixture();
  x.play.fire('click');x.flush();x.flush();assert.equal(x.timers.size,1);
  x.setReduce(true);settled(x);
  x.setReduce(false);x.play.fire('click');x.flush();x.flush();
  assert(!x.classes.has('instant'));x.tick();settled(x);
});
test('initial reduced motion shows a still only after explicit action',()=>{
  const x=fixture(true);
  assert(!x.classes.has('revealed'));assert.equal(x.play.textContent,'Show still');
  x.play.fire('click');settled(x);
});
