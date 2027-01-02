import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';

// Adjacent source-unit contract only. The native compiled Naadu viewer
// is independently verified by the separate local browser regression.
const source=readFileSync(new URL('../src/templates/shared/invitation-client.ts',import.meta.url),'utf8');
function exactSlice(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a&&source.indexOf(start,a+start.length)===-1,'exact source anchor required');
 return source.slice(a,b);
}
const format=exactSlice('let dayInISTFormatter: Intl.DateTimeFormat | undefined;','\nfunction wireScratchCards');
const banner=exactSlice("  const countdown = root.querySelector<HTMLElement>('[data-countdown]');",'\n  if (isWedding)');
const timing=exactSlice("  if (countdown || root.querySelector('[data-cd-days]')) {","\n  const editor = root.querySelector<HTMLFormElement>('[data-edit]');");
const executable=stripTypeScriptTypes(format+'\n'+banner+'\n'+timing+'\nglobalThis.applyDate=value=>{date=value;refreshDayOfBanner(date)};');
const event='2027-01-23T10:30:00+05:30',midnight=Date.parse('2027-01-23T00:00:00+05:30'),today="Today is the day — we can't wait to celebrate with you.";
function fixture({enabledBanner=true,prose=false,tiles=false,seconds=false}={}){
 let now=midnight-1000,ticks=0,text='',writes=0;
 const callbacks=[],attrs=new Set();
 const banner={dataset:{},setAttribute:(key)=>attrs.add(key),removeAttribute:key=>attrs.delete(key)};
 const paragraph={get textContent(){return text},set textContent(value){text=value;writes++}};
 const root={dataset:{date:event},querySelector:key=>({
  '[data-countdown]':prose?{}:null,'[data-dayof-banner]':enabledBanner?banner:null,'[data-dayof-text]':enabledBanner?paragraph:null,
  '[data-cd-days]':tiles?{}:null,'[data-cd-secs]':seconds?{}:null
 }[key]??null)};
 class FixtureDate extends Date{constructor(...args){super(...(args.length?args:[now]))}static now(){return now}}
 const globals={root,Date:FixtureDate,Intl,window:{setInterval:(callback,delay)=>{callbacks.push({callback,delay});return 1}},refreshCountdown:()=>ticks++};
 runInNewContext(executable,globals);
 return {callbacks,state:()=>({text,writes,ticks,today:attrs.has('data-today'),day:banner.dataset.eventDay}),moveTo:value=>{now=value;for(const {callback} of callbacks)callback()},applyDate:value=>globals.applyDate(value)};
}
test('banner-only updates venue day without ever registering or invoking a countdown',()=>{
 const f=fixture();assert.deepEqual(f.callbacks.map(x=>x.delay),[15000]);const before=f.state();
 assert.equal(before.today,false);assert.equal(before.day,'2027-01-23');assert.match(before.text,/^Save the date — /);assert.equal(before.ticks,0);
 f.moveTo(midnight-1);assert.deepEqual(f.state(),before);
 f.moveTo(midnight);const crossed=f.state();assert.equal(crossed.today,true);assert.equal(crossed.text,today);assert.equal(crossed.writes,before.writes+1);assert.equal(crossed.ticks,0);
 f.moveTo(midnight+15000);assert.deepEqual(f.state(),crossed);
 // Preserve prior explicitly applied date behavior on the same venue day.
 f.applyDate('2027-01-24T10:30:00+05:30');const changed=f.state();
 assert.equal(changed.today,false);assert.equal(changed.day,'2027-01-24');assert.match(changed.text,/^Save the date — /);
 f.applyDate(event);assert.equal(f.state().today,true);assert.equal(f.state().text,today);
 // The existing next-day/past banner wording is deliberately unchanged.
 f.moveTo(midnight+24*3600000);const past=f.state();assert.equal(past.today,false);assert.equal(past.day,before.day);assert.equal(past.text,before.text);assert.equal(past.ticks,0);
 f.applyDate('invalid-date');assert.deepEqual(f.state(),past);
});
test('countdown-only preserves old cadence; completely absent optional UI schedules nothing',()=>{
 for(const args of [{enabledBanner:false,prose:true},{enabledBanner:false,tiles:true,seconds:true}]){
  const f=fixture(args);assert.deepEqual(f.callbacks.map(x=>x.delay),[args.seconds?1000:15000]);assert.equal(f.state().ticks,1);
  f.moveTo(midnight);assert.equal(f.state().ticks,2);assert.equal(f.state().writes,0);
 }
 const absent=fixture({enabledBanner:false});assert.equal(absent.callbacks.length,0);assert.equal(absent.state().ticks,0);assert.equal(absent.state().writes,0);
});