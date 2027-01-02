import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Only the passive usage-status response expression is evaluated with inert
// synthetic values. No actual allowance, quota, route, read, storage or action.
const source=readFileSync(new URL('../desk.mjs',import.meta.url),'utf8');
const anchor="   if(studio!==$('studio').value)return;";
const start=source.indexOf(anchor),end=source.indexOf('\n  }catch{status.textContent=',start);
assert.ok(start>=0&&end>start,'existing proof storage display anchor');
const display=source.slice(start+anchor.length,end);
const unavailable='Proof storage allowance unavailable.';
function render(allowance){
 const status={textContent:'Fictional prior usage'};
 Function('status','allowance',display)(status,allowance);
 return status.textContent;
}
const ends=stamp=>' Ends '+new Date(stamp*1000).toLocaleString();
test('ordinary absent or malformed display inputs are unavailable rather than invented numbers or dates',()=>{
 for(const allowance of [undefined,null,{}, {storedBytes:0,limitBytes:0},
  {storedBytes:null,limitBytes:0,expiresAt:0},{storedBytes:'0',limitBytes:0,expiresAt:0},
  {storedBytes:-1,limitBytes:0,expiresAt:0},{storedBytes:1.5,limitBytes:0,expiresAt:0},
  {storedBytes:0,limitBytes:-1,expiresAt:0},{storedBytes:0,limitBytes:1.5,expiresAt:0},
  {storedBytes:Number.MAX_SAFE_INTEGER+1,limitBytes:0,expiresAt:0},
  {storedBytes:0,limitBytes:0,expiresAt:null},{storedBytes:0,limitBytes:0,expiresAt:'0'},
  {storedBytes:0,limitBytes:0,expiresAt:0.1},{storedBytes:0,limitBytes:0,expiresAt:9000000000000}]){
  assert.equal(render(allowance),unavailable,JSON.stringify(allowance));
 }
});
test('valid zero values and an already elapsed timestamp keep the existing truthful format',()=>{
 assert.equal(render({storedBytes:0,limitBytes:0,expiresAt:0}),'0 MB used of 0 MB'+ends(0));
 assert.equal(render({storedBytes:0,limitBytes:0,storedPhotos:0,limitPhotos:0,expiresAt:-1}),'0 MB used of 0 MB. 0 of 0 photos.'+ends(-1));
});
test('existing exact MB rounding and counts remain visible above the supplied limit without enforcement',()=>{
 assert.equal(render({storedBytes:1234567,limitBytes:1000000,storedPhotos:4,limitPhotos:2,expiresAt:1700000000}),'1.2 MB used of 1 MB. 4 of 2 photos.'+ends(1700000000));
});
test('optional malformed or incomplete photo counts omit only the optional photo line',()=>{
 for(const counts of [{},{storedPhotos:1},{limitPhotos:1},{storedPhotos:-1,limitPhotos:2},
  {storedPhotos:1.5,limitPhotos:2},{storedPhotos:1,limitPhotos:-1},{storedPhotos:1,limitPhotos:'2'}]){
  assert.equal(render({storedBytes:0,limitBytes:0,expiresAt:0,...counts}),'0 MB used of 0 MB'+ends(0));
 }
});
