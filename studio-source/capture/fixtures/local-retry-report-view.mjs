// Test-only model of a future explicitly authorized operator view. This has
// no file, process, Web API, network or caller authorization capabilities.
const keys=['workspace','project','event'];
const statuses=new Set(['ready-local','missing-local','shorter-local','changed-local',
  'changing-local','unreadable-local','not-checked']);
const text=x=>typeof x==='string'&&x.length>0&&x.trim()===x&&!x.includes('\0');
const count=x=>Number.isSafeInteger(x)&&x>=0;
const sameScope=(a,b)=>keys.every(key=>a?.[key]===b[key]);

export function makeLocalRetryView(){
  let scope=null,request=null,visible=null;
  return {
    select(next){
      scope=request=visible=null;
      if(next==null)return;
      if(!keys.every(k=>text(next[k])))throw new TypeError('Select an explicit capture scope');
      scope=Object.freeze(Object.fromEntries(keys.map(k=>[k,next[k]])));
    },
    begin(){
      visible=null;
      request=scope?Object.freeze({scope}):null;
      return request;
    },
    accept(ticket,report){
      if(!ticket||ticket!==request||!sameScope(report?.scope,ticket.scope)||
         report.kind!=='local-retry-only'||!Array.isArray(report.entries)||report.entries.length>500)return false;
      let last=0;
      const entries=[];
      for(const row of report.entries){
        if(!sameScope(row,ticket.scope)||!count(row.sequence)||row.sequence<=last||
           ![row.device,row.function,row.source,row.message,row.nextAction].every(text)||
           !statuses.has(row.status)||!count(row.expectedBytes)||row.expectedBytes<1||
           (row.observedBytes!==null&&!count(row.observedBytes)))return false;
        entries.push(Object.freeze({
          device:row.device,function:row.function,source:row.source,sequence:row.sequence,status:row.status,
          expectedBytes:row.expectedBytes,observedBytes:row.observedBytes,message:row.message,nextAction:row.nextAction,
        }));
        last=row.sequence;
      }
      if(report.cursor!==(last||null))return false;
      visible=Object.freeze({scope:ticket.scope,caption:'Local retry checks (this page only)',
        countOnPage:entries.length,cursor:report.cursor,entries:Object.freeze(entries)});
      request=null;
      return true;
    },
    current(){return visible;},
  };
}
