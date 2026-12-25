import test from 'node:test';
import assert from 'node:assert/strict';
import {eventOwnerPage} from '../event-owner-page.mjs';

// Test the exact serialized UI functions with a fictional in-memory DOM.
// No service, browser geometry, network, account or permission behavior involved.
const source=await eventOwnerPage('/desk/events/app.js').text();
const slice=(start,end)=>{
 const a=source.indexOf(start), b=source.indexOf(end,a);
 assert.ok(a>=0&&b>a,'serialized UI anchors');
 return source.slice(a,b);
};
const snippets=[
 slice(' function node(', ' function say('),
 slice(' function deferFocus(', ' function validEvent('),
 slice(' function renderHistory(', ' async function readList('),
 slice(' $("event-more").onclick=', ' $("event-new-jump").onclick=')
].join('\n');

function fixture({added=[],nextPage=false,moveAway=false,fail=false}={}){
 const make=(tag)=>({tag,children:[],dataset:{},hidden:false,isConnected:true,
  append(child){this.children.push(child);},
  replaceChildren(){for(const child of this.children)child.isConnected=false;this.children=[];},
  querySelectorAll(selector){return this.children.filter(c=>selector==='.event-card'&&c.className==='event-card');},
  querySelector(selector){if(this.tag===selector)return this;for(const child of this.children){const hit=child.querySelector(selector);if(hit)return hit;}return null;},
  setAttribute(){}, matches(){return false;},closest(){return null;},getClientRects(){return [1];},
  focus(){document.activeElement=this;}
 });
 const ids=Object.fromEntries(['event-more','event-list-heading','event-count'].map(id=>[id,make('button')]));
 const body=make('body'), elsewhere=make('nav'), history=make('div');
 const document={body,documentElement:make('html'),visibilityState:'visible',activeElement:ids['event-more'],createElement:make};
 const runFixture = new Function('document','ids','history','elsewhere','added','nextPage','moveAway','fail',`
  const $=id=>ids[id], internal=false, galleries=[], pendingCreate=null;
  const row=code=>({code,state:'closed',gallery:code,studio:'Studio',project:'Project',version:1,until:100,downloadGrants:0});
  let rows=[row('old')],next=true,epoch=1,busy=false,focusAfter=null,refreshWhenIdle=false,actor='fictional',listTimer;
  const content={inert:false},refresh={disabled:false},say=()=>{},denied=()=>false;
  const badge=()=>{},metrics=()=>{},time=String,localTime=String,clearTimeout=()=>{};
  async function readList(id,opts){if(!opts.append)throw Error('expected append');if(moveAway)elsewhere.focus();if(fail)throw Error('fictional error');
   rows.push(...added.filter(code=>!rows.some(r=>r.code===code)).map(row));next=nextPage;renderHistory(101);return true;}
  ${snippets}
  renderHistory(101);return async()=>{await $('event-more').onclick();return {active:document.activeElement,cards:history.children,more:$('event-more'),list:$('event-list-heading'),elsewhere};};
 `);
 return runFixture(document,ids,history,elsewhere,added,nextPage,moveAway,fail)();
}
for(const nextPage of [true,false])test('append focuses first newly loaded heading, next='+nextPage,async()=>{
 const f=await fixture({added:['new1','new2'],nextPage});
 const heading=f.cards[1].querySelector('h3');assert.equal(f.active===heading,true,'focus reaches first appended record');assert.equal(heading.tabIndex,-1);
});
test('duplicate-only results keep available pagination focus',async()=>{const f=await fixture({added:['old'],nextPage:true});assert.equal(f.active,f.more);});
test('empty final page returns to list heading',async()=>{const f=await fixture({added:[],nextPage:false});assert.equal(f.active,f.list);});
test('unrelated navigation focus remains',async()=>{const f=await fixture({added:['new1'],moveAway:true});assert.equal(f.active,f.elsewhere);});
test('failed load restores retry button',async()=>{const f=await fixture({fail:true});assert.equal(f.active,f.more);});
