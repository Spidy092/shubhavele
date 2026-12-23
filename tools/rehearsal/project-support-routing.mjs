// Private dependency: intentionally no network, product route, contact or notification.
import {DatabaseSync} from 'node:sqlite';
const n=x=>Number.isSafeInteger(x)&&x>0;
const fields=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const topics=['creative','hosting','billing','privacy','access','wrong-match','removal'];
const targets=new Set(['studio','platform']);
const unavailable=()=>({status:'unavailable'});

export class ProjectSupportRouter {
  #db; #auth; #policy; #clock;
  constructor({file,authorize,resolvePolicy,clock=Date.now}){
    this.#db=new DatabaseSync(file);this.#auth=authorize;this.#policy=resolvePolicy;this.#clock=clock;
    this.#db.exec(`PRAGMA busy_timeout=1500; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS support_fixture_assigned(id INTEGER PRIMARY KEY,tenant INTEGER NOT NULL,project INTEGER NOT NULL,
        case_ref TEXT NOT NULL, UNIQUE(tenant,project,case_ref)) STRICT;
      CREATE TABLE IF NOT EXISTS support_fixture_route(id INTEGER PRIMARY KEY, assignment INTEGER NOT NULL REFERENCES support_fixture_assigned(id),
        actor INTEGER NOT NULL, grant_id INTEGER NOT NULL, command INTEGER NOT NULL, policy_version INTEGER NOT NULL,
        topic TEXT NOT NULL, destination TEXT NOT NULL CHECK(destination IN ('studio','platform')), created_at INTEGER NOT NULL,
        UNIQUE(assignment,actor,command)) STRICT;`);
  }
  close(){this.#db.close();}
  #run(session,request,action,fn){
    if(!n(request?.tenant)||!n(request.project)||typeof this.#auth!=='function'||typeof this.#policy!=='function')return unavailable();
    const db=this.#db;let begun=false;
    try{
      db.exec('BEGIN IMMEDIATE');begun=true;
      const no=()=>{db.exec('ROLLBACK');begun=false;return unavailable()};
      const now=this.#clock();
      if(!n(now))return no();
      const ctx={tenant:request.tenant,project:request.project,action,now};
      if(action==='route'){ctx.reference=request.reference;ctx.topic=request.topic;}
      const grant=this.#auth(session,ctx);
      if(!grant||!n(grant.actor)||!n(grant.id)||grant.tenant!==ctx.tenant||grant.project!==ctx.project||
         grant.action!==action||!n(grant.until)||grant.until<=now||!Array.isArray(grant.topics)||
         grant.topics.some(t=>!topics.includes(t))||!grant.topics.length ||
         (action==='route'&&(grant.reference!==ctx.reference||!grant.topics.includes(ctx.topic))))return no();
      const p=this.#policy(ctx.tenant,ctx.project);
      if(!p||p.tenant!==ctx.tenant||p.project!==ctx.project||!n(p.version)||!Array.isArray(p.routes)||
         p.routes.length>topics.length||new Set(p.routes.map(r=>r?.topic)).size!==p.routes.length||
         !p.routes.every(r=>fields(r,['topic','destination'])&&topics.includes(r.topic)&&targets.has(r.destination)))return no();
      const rows=p.routes.filter(r=>grant.topics.includes(r.topic));
      const out=fn(db,grant,p.version,rows,now);
      if(!out||out.status==='unavailable')return no();
      db.exec('COMMIT');begun=false;return out;
    }catch(e){if(begun){try{db.exec('ROLLBACK');}catch{}}return e?.errcode===5?{status:'retry'}:unavailable();}
  }
  options(session,request){
    if(!fields(request,['tenant','project']))return unavailable();
    return this.#run(session,request,'options',(_db,_g,version,rows)=>rows.length?{
      status:'available',version,options:rows.map(({topic,destination})=>({topic,destination})),
    }:unavailable());
  }
  route(session,request) {
    if(!fields(request,['tenant','project','reference','topic','expectedPolicy','command'])||!n(request.command)||
       !n(request.expectedPolicy)||typeof request.reference!=='string'||!/^CASE-[A-Z0-9]{6,10}$/.test(request.reference)||
       !topics.includes(request.topic))return unavailable();
    return this.#run(session,request,'route',(db,g,version,rows,now)=>{
      const mapping=rows.find(r=>r.topic===request.topic);
      if(!mapping)return unavailable();
      const link=db.prepare('SELECT id FROM support_fixture_assigned WHERE tenant=? AND project=? AND case_ref=?').get(request.tenant,request.project,request.reference);
      if(!link)return unavailable();
      if(request.expectedPolicy!==version)return {status:'policy-changed'};
      const prior=db.prepare('SELECT topic,destination,policy_version FROM support_fixture_route WHERE assignment=? AND actor=? AND command=?').get(link.id,g.actor,request.command);
      if(prior){
        if(prior.topic!==request.topic||prior.policy_version!==version||prior.destination!==mapping.destination)return {status:'conflict'};
      }else{
        db.prepare('INSERT INTO support_fixture_route(assignment,actor,grant_id,command,policy_version,topic,destination,created_at) VALUES(?,?,?,?,?,?,?,?)')
          .run(link.id,g.actor,g.id,request.command,version,request.topic,mapping.destination,now);
      }
      return {status:'recorded',topic:request.topic,destination:mapping.destination,version};
    });
  }
}
