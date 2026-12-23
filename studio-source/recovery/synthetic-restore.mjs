// Non-shipping restore rehearsal. Only exact fictional aliases and known classes
// are accepted. Never opens backups, image files, provider SDKs, real accounts or URLs.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {existsSync,statSync} from 'node:fs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const EMPTY_SUPPRESSION_DIGEST=hash([]);
const alias=x=>typeof x==='string'&&/^fixture-[a-z0-9-]{1,80}$/.test(x);
const clock=x=>Number.isSafeInteger(x)&&x>=0;
const scope=s=>s&&[s.workspace,s.project,s.event].every(alias)?JSON.stringify([s.workspace,s.project,s.event]):null;
const classes=new Set(['original','thumbnail','alternate','cached-preview','private-link','guest-grant','query','index']);
const derived=new Set(['original','thumbnail','alternate','cached-preview','private-link']);
const kinds=new Set(['asset','subject']);
const exact=(o,fields)=>!!o&&typeof o==='object'&&Object.keys(o).length===fields.length&&fields.every(x=>Object.hasOwn(o,x));
const copyOK=o=>exact(o,['id','class','asset','subject'])&&alias(o.id)&&classes.has(o.class)&&alias(o.asset)&&
  (alias(o.subject)||o.subject===null&&['original','thumbnail','alternate'].includes(o.class));
const policyRules=x=>{
 if(!Array.isArray(x)||x.length>classes.size)return null;
 const rules=Array.from(x);
 if(!rules.every(r=>exact(r,['class','notBefore'])&&classes.has(r.class)&&clock(r.notBefore))||
  new Set(rules.map(r=>r.class)).size!==rules.length)return null;
 return rules.map(({class:kind,notBefore})=>({class:kind,notBefore})).sort((a,b)=>a.class.localeCompare(b.class));
};
const blocked=status=>({status});
export function initializeSyntheticAuthority(path,lineage) {
 if(!alias(lineage))throw TypeError('fixture lineage required');
 const db=new DatabaseSync(path);
 try {
   // No IF NOT EXISTS: never reset an existing journal or create one implicitly on restore.
   db.exec(`BEGIN IMMEDIATE;CREATE TABLE lineage(id TEXT PRIMARY KEY);CREATE TABLE revisions(scope TEXT PRIMARY KEY,head INTEGER NOT NULL);
     CREATE TABLE tombstone(scope TEXT NOT NULL,kind TEXT NOT NULL,target TEXT NOT NULL,rules TEXT NOT NULL,
       PRIMARY KEY(scope,kind,target));`);
   db.prepare('INSERT INTO lineage VALUES(?)').run(lineage);db.exec('COMMIT');
 }finally{db.close();}
}
export function openSyntheticRestore({authority,vault,currentAnchor,authorize,allowRelease,allowErase,approvedSuppression,currentTime}) {
 if(authority===vault||![currentAnchor,authorize,allowRelease,allowErase,approvedSuppression,currentTime].every(f=>typeof f==='function'))throw TypeError('missing authority');
 const authFile=statSync(authority);
 if(!authFile.isFile())throw Error('authority-unavailable');
 if(existsSync(vault)){const v=statSync(vault);if(authFile.dev===v.dev && authFile.ino===v.ino)throw Error('separate control vault required');}
 const db=new DatabaseSync(authority); // hold if authority is missing instead of bootstrapping it
 try{
   const {id}=db.prepare('SELECT id FROM lineage').get()||{};if(!alias(id))throw Error('authority-unavailable');
   db.exec('PRAGMA busy_timeout=4000');db.prepare('ATTACH DATABASE ? AS vault').run(vault);
   db.exec(`CREATE TABLE IF NOT EXISTS vault.opened(scope TEXT PRIMARY KEY,lineage TEXT NOT NULL,snapshot TEXT NOT NULL);
     CREATE TABLE IF NOT EXISTS vault.artifact(scope TEXT NOT NULL,id TEXT NOT NULL,class TEXT NOT NULL,asset TEXT NOT NULL,subject TEXT,
       PRIMARY KEY(scope,id));CREATE INDEX IF NOT EXISTS vault.by_asset ON artifact(scope,asset,class,subject);`);
 }catch(e){db.close();throw e;}
 const head=k=>db.prepare('SELECT head FROM revisions WHERE scope=?').get(k)?.head??0;
 const lineage=db.prepare('SELECT id FROM lineage').get().id;
 const digest=k=>hash(db.prepare('SELECT kind,target,rules FROM tombstone WHERE scope=? ORDER BY kind,target').all(k).map(x=>[x.kind,x.target,x.rules]));
 function floor(s,k){
   // External source of authority is NOT this data backup, this journal, or its clock.
   const a=currentAnchor(s);
   return a&&a.lineage===lineage&&scope(a.scope)===k&&clock(a.head)&&head(k)===a.head&&a.digest===digest(k);
 }
 const visibleGate=(actor,s,action)=>{const k=scope(s);return k&&authorize(actor,s,action)===true&&floor(s,k)?k:null;};
 function atomic(fn) {db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}}
 const suppressed=(k,a,subject)=>!!db.prepare("SELECT 1 FROM tombstone WHERE scope=? AND ((kind='asset' AND target=?) OR (kind='subject' AND target=?)) LIMIT 1").get(k,a,subject);
 function usable(actor,s,action){const k=visibleGate(actor,s,action);return k&&
   db.prepare('SELECT 1 FROM vault.opened WHERE scope=? AND lineage=?').get(k,lineage)?k:null;}
 return {
  close(){db.close();},
  suppress(actor,s,{kind,target,rules}={}){
   const canon=policyRules(rules);
   if(!kinds.has(kind)||!alias(target)||!canon)return blocked('invalid-policy');
   return atomic(()=>{
    const k=visibleGate(actor,s,'suppress');
    if(!k||approvedSuppression(actor,s,{kind,target,rules:canon})!==true)return blocked('held');
    const existing=db.prepare('SELECT rules FROM tombstone WHERE scope=? AND kind=? AND target=?').get(k,kind,target);
    const encoded=JSON.stringify(canon);
    if(existing)return existing.rules===encoded?{status:'already-suppressed',lineage,head:head(k),digest:digest(k)}:blocked('policy-conflict');
    const next=head(k)+1;
    db.prepare('INSERT INTO tombstone VALUES(?,?,?,?)').run(k,kind,target,encoded);
    db.prepare('INSERT INTO revisions VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET head=excluded.head').run(k,next);
    return {status:'suppressed',lineage,head:next,digest:digest(k)};
   });
  },
  // Snapshot is a private, already-authorized inventory projection, never executable content.
  // Imports only into a fresh scope, so unrelated or edited targets cannot be overwritten.
  restore(actor,s,snapshot){
   if(!exact(snapshot,['scope','id','authorityLineage','capturedHead','artifacts'])||scope(s)!==scope(snapshot.scope)||
    !alias(snapshot.id)||snapshot.authorityLineage!==lineage||!clock(snapshot.capturedHead)||
    !Array.isArray(snapshot.artifacts)||!Array.from(snapshot.artifacts).every(copyOK)||
    new Set(snapshot.artifacts.map(x=>x.id)).size!==snapshot.artifacts.length)return blocked('invalid-snapshot');
   return atomic(()=>{
    const k=visibleGate(actor,s,'restore');
    if(!k||snapshot.capturedHead>head(k))return blocked('held');
    if(db.prepare('SELECT 1 FROM vault.opened WHERE scope=?').get(k))return blocked('scope-not-empty');
    const add=db.prepare('INSERT INTO vault.artifact VALUES(?,?,?,?,?)');
    let excluded=0;for(const x of snapshot.artifacts){
     if(suppressed(k,x.asset,x.subject)){excluded++;continue;}
     add.run(k,x.id,x.class,x.asset,x.subject);
    }
    db.prepare('INSERT INTO vault.opened VALUES(?,?,?)').run(k,lineage,snapshot.id);
    return {status:'restored-private',included:snapshot.artifacts.length-excluded,excluded,head:head(k)};
   });
  },
  // Return only an eligibility state. Matching or a backup grant is never permission.
  // Current server policy must independently permit this exact guest/asset/variant.
  delivery(actor,s,{asset,subject,variant}={}){
   if(!alias(asset)||!alias(subject)||!derived.has(variant))return 'held';
   return atomic(()=>{
    const k=usable(actor,s,'deliver');
    if(!k||suppressed(k,asset,subject)||allowRelease(actor,s,{asset,subject,variant})!==true)return 'held';
    const grant=db.prepare("SELECT 1 FROM vault.artifact WHERE scope=? AND class='guest-grant' AND asset=? AND subject=?").get(k,asset,subject);
    const copy=db.prepare('SELECT 1 FROM vault.artifact WHERE scope=? AND asset=? AND class=? AND (subject IS NULL OR subject=?)')
      .get(k,asset,variant,subject);
    return grant&&copy?'eligible-private-review':'held';
   });
  },
  // Erase only mock inventory rows of explicitly due classes. Returns counts, not IDs.
  // The policy adapter may veto erasure (hold); reads remain suppressed regardless.
  sweep(actor,s,at){
   const trustedNow=currentTime();if(!clock(at)||!clock(trustedNow)||at>trustedNow)return blocked('invalid-time');
   return atomic(()=>{
    const k=usable(actor,s,'erase');if(!k)return blocked('held');
    const candidates=db.prepare('SELECT kind,target,rules FROM tombstone WHERE scope=?').all(k);
    const counts={};for(const item of candidates)for(const p of JSON.parse(item.rules)){
     if(at<p.notBefore||allowErase(actor,s,{kind:item.kind,target:item.target,class:p.class,at})!==true)continue;
     const field=item.kind==='asset'?'asset':'subject';
     const n=db.prepare('DELETE FROM vault.artifact WHERE scope=? AND class=? AND '+field+'=?').run(k,p.class,item.target).changes;
     if(n)counts[p.class]=(counts[p.class]??0)+n;
    }return {status:'swept-synthetic-rows',counts};
   });
  }
 };
}
