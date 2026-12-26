// Offline projection only. The future server must authenticate the owner and
// obtain immutable row bytes and authoritative schedule observation independently.
// Matching supplied data is not itself permission or current publication proof.
import { createHash } from 'node:crypto';
import { compileStatusProof } from './ceremony-lifecycle-proof.mjs';

const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&
 [Object.prototype,null].includes(Object.getPrototypeOf(v))&&Reflect.ownKeys(v).length===keys.length&&
 keys.every(k=>Object.hasOwn(v,k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const sha=v=>createHash('sha256').update(v,'utf8').digest('hex');
const instant=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v)&&
 Number.isFinite(Date.parse(v))&&new Date(v).toISOString().replace('.000Z','Z')===v;
const unavailable=()=>Object.freeze({state:'unavailable'});
const rowKeys=['invitationId','ownerId','revisionId','draftVersion','snapshotJson'];
const authorityKeys=['contract','invitationId','ownerId','revisionId','draftVersion','snapshotSha256','scheduleSha256','observedAt'];
export function projectPrivateFrozenOwnerCalendar(input){
 try{
  if(!exact(input,['frozen','authority','scheduleJson']))return unavailable();
  const {frozen,authority,scheduleJson}=input;
  if(!exact(frozen,rowKeys)||!exact(authority,authorityKeys)||
    authority.contract!=='private-frozen-owner-calendar/v1'||
    !['invitationId','ownerId','revisionId'].every(k=>uuid(frozen[k])&&frozen[k]===authority[k])||
    !positive(frozen.draftVersion)||authority.draftVersion!==frozen.draftVersion||
    typeof frozen.snapshotJson!=='string'||frozen.snapshotJson.length>1000000||
    typeof scheduleJson!=='string'||scheduleJson.length>100000||
    authority.snapshotSha256!==sha(frozen.snapshotJson)||authority.scheduleSha256!==sha(scheduleJson)||
    !instant(authority.observedAt))return unavailable();
  const invitation=JSON.parse(frozen.snapshotJson),sheet=JSON.parse(scheduleJson);
  if(invitation?.templateId!=='naadu'||!exact(invitation._versions,['schema','template','renderer'])||
    invitation._versions.schema!==1||invitation._versions.template!==1||invitation._versions.renderer!==1||
    Object.hasOwn(invitation,'formalBindings')||Object.hasOwn(invitation,'_formalReview'))return unavailable();
  const result=compileStatusProof({scope:{projectRef:frozen.invitationId,revision:frozen.draftVersion},invitation,sheet,asOf:authority.observedAt});
  const timestamp=authority.observedAt.replace(/[-:]/g,'');
  const entries=[];
  for(const row of result.functions){
   if(!row.ics)continue;
   // Replace only one complete formatter-owned DTSTAMP property. Escaped or
   // folded title/location cannot create a new independent property.
   const matches=row.ics.match(/^DTSTAMP:\d{8}T\d{6}Z\r$/gm);
   if(matches?.length!==1)return unavailable();
   const ics=row.ics.replace(/^DTSTAMP:\d{8}T\d{6}Z\r$/m,'DTSTAMP:'+timestamp+'\r');
   entries.push(Object.freeze({functionId:row.id,ics}));
  }
  return Object.freeze({state:'ready',entries:Object.freeze(entries)});
 }catch{return unavailable();}
}
