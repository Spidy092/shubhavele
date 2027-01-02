import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Existing passive booking-history pagination callback only. Fictional rows
// and mocked read results, inert DOM, no worker/backend/authentication/action.
const source=readFileSync(new URL('../desk.mjs',import.meta.url),'utf8');
const start=source.indexOf('function append(items) {');
const end=source.indexOf('\n      append(history);',start);
assert.ok(start>=0&&end>start,'existing history presentation anchors');
const appendSource=source.slice(start,end);

function row(revision){return {revision,state:'confirmed',starts:0,ends:1000,recorded:0,
 actor:'fictional actor',details:{timeZone:'UTC'},crew:[]};}
async function fixture({count=1,fail=false,outside=false,stale=false,detach=false,inert=false}={}){
 const document={body:{tagName:'BODY'},documentElement:{tagName:'HTML'},activeElement:null};
 const root={inert:false},frames=[],reads=[];
 let editor;
 const node=(tag,text='')=>({
  tagName:tag.toUpperCase(),textContent:text,children:[],parent:null,
  get isConnected(){return this===editor||Boolean(this.parent?.isConnected);},
  append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}},
  remove(){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;if(document.activeElement===this)document.activeElement=document.body;},
  focus(){assert.ok(this.isConnected&&!root.inert,'focus only connected non-inert presentation');document.activeElement=this;},
  contains(n){return this===n||this.children.some(c=>c.contains(n));}
 });
 editor=node('div','');const list=node('section',''),historyHeading=node('h3','Booking history');editor.append(list);list.append(historyHeading);
 const button=(parent,label,run)=>{const b=node('button',label);b.run=run;parent.append(b);return b;};
 const next=Array.from({length:count},(_,i)=>row(100-i));
 const api=async url=>{reads.push(url);if(fail)throw Error('Fictional read failure');return next;};
 const make=new Function('list','node','wall','button','api','base','id','historyHeading','root','editor','document','requestAnimationFrame',
  `let epoch=1;${appendSource};return {append,advance:()=>epoch++};`);
 const controls=make(list,node,()=> '2031-01-01T12:00',button,api,'fixture/','record',historyHeading,root,editor,document,cb=>frames.push(cb));
 const initial=Array.from({length:100},(_,i)=>row(200-i));
 const before=JSON.stringify({initial,next});
 controls.append(initial);const older=list.children.at(-1);
 assert.equal(older.textContent,'Earlier changes');
 // Existing act wraps the callback with an inert office. On DOM replacement,
 // a browser's focus may fall back to the document; simulate that fallback.
 document.activeElement=older;root.inert=true;document.activeElement=document.body;
 let error=null;try{await older.run();}catch(e){error=e.message;}
 root.inert=inert;
 if(outside)document.activeElement={tagName:'A',textContent:'Outside fixture'};
 if(stale)controls.advance();if(detach)list.remove();
 for(const cb of frames)cb();
 const summaries=list.children.filter(n=>n.tagName==='DETAILS').map(n=>n.children[0].textContent);
 return {focus:document.activeElement,older,historyHeading,reads,error,summaries,before,after:JSON.stringify({initial,next}),remaining:list.children.filter(n=>n.tagName==='BUTTON').length};
}
for(const c of [
 {name:'partial page focuses first appended summary',count:2,target:'Recorded details for revision #100'},
 {name:'full page focuses first appended summary and retains pagination',count:100,target:'Recorded details for revision #100'},
 {name:'empty page focuses existing history heading',count:0,target:'Booking history'},
 {name:'failed read returns to existing Earlier changes',fail:true,target:'Earlier changes'},
 {name:'does not steal intentional outside focus',outside:true,target:'Outside fixture'},
 {name:'stale history epoch does not receive focus',stale:true,target:'BODY'},
 {name:'detached history does not receive focus',detach:true,target:'BODY'},
 {name:'still-inert office does not receive focus',inert:true,target:'BODY'}
])test(c.name,async()=>{
 const f=await fixture(c);
 assert.deepEqual(f.reads,['fixture/bookings/record?before=101']);
 assert.equal(f.before,f.after,'records unchanged');
 const count=c.fail?0:c.count??1;
 assert.equal(f.summaries.length,100+count);
 assert.equal(f.summaries[0],'Recorded details for revision #200');
 assert.equal(f.summaries[99],'Recorded details for revision #101');
 if(count)assert.equal(f.summaries[100],'Recorded details for revision #100');
 assert.equal(f.remaining,c.fail||count===100?1:0);
 assert.equal(f.error,c.fail?'Fictional read failure':null);
 assert.equal(f.focus.textContent??f.focus.tagName,c.target);
 if(c.count===0)assert.equal(f.historyHeading.tabIndex,-1);
 if(c.fail)assert.equal(f.focus,f.older);
});
