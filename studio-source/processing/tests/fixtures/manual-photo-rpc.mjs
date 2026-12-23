// Only fictional clients. Never mount this bridge in a Worker or over HTTP.
import {openManualPhotoDesk} from '../../manual-photo-desk.mjs';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
export const actors={guest:{tenant:id(1),event:id(2),subject:id(3),grantId:id(4)},guest2:{tenant:id(1),event:id(2),subject:id(5),grantId:id(6)},staff:{tenant:id(1),event:id(2),subject:id(10)},otherStaff:{tenant:id(1),event:id(12),subject:id(13)},otherTenant:{tenant:id(11),event:id(2),subject:id(13)}};
export const fixtureAuthority=(revoked=new Set())=>({
 authorize(token,action){const a=actors[token];return a&&action.startsWith(a.grantId?'guest:':'studio:')?{...a,action}:null},
 guestGrantActive:({tenant,event,guest,grantId})=>Object.values(actors).some(a=>a.tenant===tenant&&a.event===event&&a.subject===guest&&a.grantId===grantId&&!revoked.has(grantId))
});
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const {action}=JSON.parse(readFileSync(0,'utf8')),desk=openManualPhotoDesk(process.argv[2],fixtureAuthority());
 try{const result=action==='read'?desk.status('guest'):action==='request'?desk.request('guest'):action==='ack'?desk.acknowledge('staff',desk.next('staff').receipt):null;process.stdout.write(JSON.stringify(result))}
 finally{desk.close()}
}
