// Fictional authorizers stand in for independently provisioned D10 approvals, deliberately not network transports.
import {openFixtureEventEntry} from '../../fixture-event-entry.mjs';
import {pathToFileURL} from 'node:url';
export const id=n=>'00000000-0000-4000-b000-'+String(n).padStart(12,'0');
export const scopes=[{tenant:id(1),project:id(2),event:id(3)},{tenant:id(1),project:id(4),event:id(3)}];
export const devices={a:id(40),b:id(41)};
export function fixtures(file){
 const entries=scopes.map((s,i)=>({...s,id:id(10+i),epoch:1,until:1800,active:true})),state={at:1000,until:1200};
 const grants=scopes.map(s=>({...s,id:id(20),guest:id(21),epoch:1,until:1600,active:true}));
 const passes=new Map();
 const add=(key,i=0,opts={})=>passes.set(key,{...scopes[i],kind:'independent-guest-pass',clientBinding:devices.a,id:id(30+passes.size),
   guest:id(21),grantId:id(20),grantEpoch:grants[i].epoch,active:true,until:1080,...opts});
 add('fixture-pass');add('fixture-second',1);add('fixture-approved',0,{kind:'studio-approval'});
 const rt={file,lookupPrint:code=>({'fixture-print':entries[0],'fixture-second-print':entries[1]})[code],
  currentPrint:(s,k)=>entries.find(p=>p.id===k&&p.project===s.project),
  browserBinding:peer=>devices[peer],currentGrant:(s,who,k)=>grants.find(g=>g.project===s.project&&g.guest===who&&g.id===k),
  readAdmission:(_peer,p)=>passes.get(p),sessionDeadline:()=>state.until,now:()=>state.at};
 return {rt,entries,grants,passes,state,add};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const x=openFixtureEventEntry(fixtures(process.argv[2]).rt);try{process.stdout.write(x.admit('a','fixture-print','fixture-pass').state)}finally{x.close()}
}
