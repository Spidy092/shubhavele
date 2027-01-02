import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import ts from 'typescript';
import {verifyCustomerWorkspaceArtifact} from '../src/lib/customer-workspace-static-build.mjs';

// Exact current compiled ordinary app static graph only. No execution of
// compiled modules, browser, account, Worker, provider, media or network.
// Dynamic edges are recorded but never executed.
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=path.resolve(process.env.CUSTOMER_NATIVE_DIST||path.join(root,'dist'));
const sourcePins=[
  [
    "src/pages/app/index.astro",
    "78e1a09bca36014b40ec31452b670de48b88fdaf"
  ],
  [
    "public/app/studio.js",
    "d5526e26d2570966f90b4459cb0a48887fd0fa47"
  ],
  [
    "src/studio/guest-naadu.js",
    "3eb5ca6b30a2a50fcd33efaff0d08ef8a5ddb632"
  ],
  [
    "src/studio/guest-entry.mjs",
    "9c4564e2581ed49c5ea91bc86e2de43d0acfc627"
  ],
  [
    "public/app/formal-invitation-editor.js",
    "fcaf9fee65d2a2edfa21c7fb5ee26686316d38b3"
  ],
  [
    "workers/shared/naadu-formal-v8.mjs",
    "c231f84377f62a8ee64b4bdabf501e3fcab0d58b"
  ],
  [
    "workers/shared/invitations.mjs",
    "5792b5e2e8db2316b62adc6275d9f4f37c23643d"
  ],
  [
    "src/lib/customer-workspace-static-build.mjs",
    "789c5ada1f3c19cb478cd751de6df7549af52fec"
  ],
  [
    "astro.config.mjs",
    "e33e072ca64f0c39361072478c0d5dcc92792814"
  ],
  [
    "package.json",
    "bc7d6416a5f828b476970dd1d322bec49b04071c"
  ],
  [
    "package-lock.json",
    "7d0ea766868447205925898ca2dcd6b8c37f4f70"
  ],
  [
    "src/studio/save-date-entry.mjs",
    "124ff62262fb9f9c3f365d67fddb2ed1189c2705"
  ],
  [
    "src/studio/trial-applicant-entry.mjs",
    "14fdde5be108bf8697700bebec86edb924de1c9c"
  ],
  [
    "src/components/CustomerProof.astro",
    "2d953da86624df20d89a407da7140cfc5e800531"
  ]
];
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const gitBlob=bytes=>createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
const base='https://compiled-customer.fixture.invalid';
const htmlUrl='/app/index.html';
const js=/\.(?:m?js)$/i;
function attrs(fragment){
 const found=new Map();
 // Trusted compiled HTML attributes only. Values may be quoted/unquoted;
 // reject duplicates and malformed leftovers rather than guessing routes.
 const token=/\s*([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/gy;
 let offset=0;
 while(offset<fragment.length){
  if(/^\s*\/?\s*$/.test(fragment.slice(offset)))break;
  token.lastIndex=offset;
  const m=token.exec(fragment);assert.ok(m,'Malformed compiled HTML tag attributes');
  const key=m[1].toLowerCase();
  assert.ok(!found.has(key),'Duplicate compiled HTML attribute '+key);
  found.set(key,m[2]??m[3]??m[4]??'');offset=token.lastIndex;
 }
 return found;
}
function localModule(specifier,parent){
 assert.equal(typeof specifier,'string');
 // Actual browser imports must be literal, local JS URL. No external/bare
 // specifier resolution and no non-JS/style/media reads.
 assert.ok(specifier.startsWith('.')||specifier.startsWith('/'),'Nonlocal/nonrelative compiled module edge: '+specifier);
 const url=new URL(specifier,base+parent.split('#')[0]);
 assert.equal(url.origin,base,'External compiled module edge');
 assert.equal(url.username,'');assert.equal(url.password,'');
 assert.equal(url.search,'','Unexpected query in current compiled module graph');
 assert.equal(url.hash,'','Unexpected fragment in current compiled module graph');
 assert.ok(js.test(url.pathname),'Compiled module edge not JavaScript: '+url.pathname);
 return url.pathname;
}
function parseCode(id,code){
 const ast=ts.createSourceFile(id,code,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS);
 assert.deepEqual(ast.parseDiagnostics,[],'Unparsed JavaScript '+id);
 const statics=[],dynamics=[],unknown=[],literals=new Set(),defines=new Set();
 const literal=n=>n&&ts.isStringLiteralLike(n)?n.text:null;
 function visit(n){
  if(ts.isStringLiteralLike(n))literals.add(n.text);
  if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n)&&n.moduleSpecifier){
   const name=literal(n.moduleSpecifier);
   assert.notEqual(name,null,'Nonliteral static import '+id);
   statics.push(localModule(name,id));
  }else if(ts.isCallExpression(n)){
   if(n.expression.kind===ts.SyntaxKind.ImportKeyword){
    const name=n.arguments.length===1?literal(n.arguments[0]):null;
    if(name===null)unknown.push({at:n.getStart(ast)});
    else dynamics.push(localModule(name,id));
   }else if(ts.isPropertyAccessExpression(n.expression)&&n.expression.expression.getText(ast)==='Object'&&n.expression.name.text==='defineProperty'&&
     n.arguments[0]?.getText(ast)==='globalThis'){
    const property=literal(n.arguments[1]);if(property!==null)defines.add(property);
   }
  }
  ts.forEachChild(n,visit);
 }
 visit(ast);
 return {id,statics:[...new Set(statics)],dynamics:[...new Set(dynamics)],unknown,
  literals,defines,bytes:Buffer.byteLength(code),sha256:sha256(code)};
}
const exactly=(list,what)=>{
 assert.equal(list.length,1,'Exactly one compiled '+what+' module expected: '+JSON.stringify(list.map(v=>v.id)));
 return list[0];
};
const display=node=>({id:node.id,bytes:node.bytes,sha256:node.sha256,statics:node.statics,dynamics:node.dynamics});
function reach(nodes,starts,{exclude=new Set(),dynamic=false}={}){
 const visited=new Set(),queue=[...starts];
 while(queue.length){
  const id=queue.shift();if(exclude.has(id)||visited.has(id))continue;
  const node=nodes.get(id);assert.ok(node,'Unresolved compiled JavaScript '+id);
  visited.add(id);queue.push(...node.statics,...(dynamic?node.dynamics:[]));
 }
 return visited;
}
function pathTo(nodes,start,wanted,{exclude=new Set(),dynamic=false}={}){
 const seen=new Set(),queue=[[start]];
 while(queue.length){
  const route=queue.shift(),id=route.at(-1);
  if(exclude.has(id)||seen.has(id))continue;seen.add(id);
  if(id===wanted)return route;
  const node=nodes.get(id);
  for(const next of [...node.statics,...(dynamic?node.dynamics:[])])queue.push([...route,next]);
 }
 return null;
}

// Enumerate all simple literal paths from each actual HTML root into a
// candidate optional node, including dynamic edges. Reverse reachability
// prevents exploring unrelated graph branches; cycles are not alternate
// executable routes to a new node. A bounded overflow is itself unresolved.
function optionalEntries(nodes,roots,wanted){
 const incoming=[];
 for(const node of nodes.values()){
  for(const id of node.statics)if(id===wanted)incoming.push({from:node.id,to:id,kind:'static'});
  for(const id of node.dynamics)if(id===wanted)incoming.push({from:node.id,to:id,kind:'dynamic'});
 }
 const predecessors=new Map();
 for(const node of nodes.values())for(const next of [...node.statics,...node.dynamics]){
  if(!predecessors.has(next))predecessors.set(next,new Set());
  predecessors.get(next).add(node.id);
 }
 const ancestors=new Set(),reverse=[wanted];
 while(reverse.length){
  const id=reverse.shift();if(ancestors.has(id))continue;
  ancestors.add(id);reverse.push(...(predecessors.get(id)||[]));
 }
 const paths=[];let inspected=0,overflow=false;
 for(const htmlRoot of roots){
  if(!ancestors.has(htmlRoot.id))continue;
  const stack=[{nodes:[htmlRoot.id],edgeKinds:[]}];
  while(stack.length){
   if(++inspected>10000){overflow=true;break;}
   const route=stack.pop(),id=route.nodes.at(-1);
   if(id===wanted){paths.push({root:htmlRoot,...route});continue;}
   const node=nodes.get(id);
   for(const [kind,targets] of [['static',node.statics],['dynamic',node.dynamics]]){
    for(const next of targets)if(ancestors.has(next)&&!route.nodes.includes(next))
     stack.push({nodes:[...route.nodes,next],edgeKinds:[...route.edgeKinds,kind]});
   }
  }
  if(overflow)break;
 }
 return {target:wanted,incoming,paths,overflow};
}

test('current ordinary compiled Customer graph isolates dormant guest and formal renderer dependencies', {timeout:30000},async t=>{
 for(const [p,pin] of sourcePins){
  const bytes=await fs.readFile(path.join(root,p));assert.equal(gitBlob(bytes),pin,'Current source pin '+p);
 }
 const artifact=await verifyCustomerWorkspaceArtifact(pathToFileURL(dist));
 const realDist=await fs.realpath(dist);assert.equal(realDist,dist,'Use exact real compiled directory');
 const safeFile=async url=>{
  const filename=path.join(realDist,'.'+decodeURIComponent(url));
  assert.ok(filename.startsWith(realDist+path.sep),'Compiled file outside dist');
  assert.equal(await fs.realpath(filename),filename,'Compiled file must not be symlink');
  assert.ok((await fs.lstat(filename)).isFile(),'Compiled file not regular');
  return fs.readFile(filename);
 };
 const html=(await safeFile(htmlUrl)).toString('utf8');
 const nodes=new Map(),entries=[],preloads=[],dataScripts=[];
 let inline=0;
 const scriptPattern=/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
 // Every executable script and modulepreload is accounted for, not only
 // the guessed hashed filenames from historical browser logs.
 for(const m of html.matchAll(scriptPattern)){
  const a=attrs(m[1]),type=(a.get('type')||'').toLowerCase(),src=a.get('src');
  if(!['','module','text/javascript','application/javascript'].includes(type)){
   if(['application/ld+json','application/json'].includes(type)&&!src){dataScripts.push(type);continue;}
   assert.fail('Unexpected compiled script type '+type);
  }
  if(src){
   assert.equal(m[2].trim(),'','External compiled script unexpectedly has inline code');
   entries.push({kind:type==='module'?'module-script':'classic-script',id:localModule(src,htmlUrl)});
  }else if(m[2].trim()){
   const id=htmlUrl+'#inline-'+(++inline);
   nodes.set(id,parseCode(id,m[2]));entries.push({kind:type==='module'?'inline-module':'inline-classic',id});
  }
 }
 assert.ok(entries.length>0);
 const noScript=html.replace(scriptPattern,'');
 for(const m of noScript.matchAll(/<link\b([^>]*)>/gi)){
  const a=attrs(m[1]),rel=(a.get('rel')||'').toLowerCase().split(/\s+/);
  if(!rel.includes('modulepreload'))continue;
  preloads.push({kind:'modulepreload',id:localModule(a.get('href'),htmlUrl)});
 }
 const roots=[...entries,...preloads],rootIds=[...new Set(roots.map(v=>v.id))];
 const queue=[...rootIds];
 for(let i=0;i<queue.length;i++){
  const id=queue[i];
  let node=nodes.get(id);
  if(!node){
   const bytes=await safeFile(id),code=bytes.toString('utf8');
   assert.ok(Buffer.from(code,'utf8').equals(bytes),'Non-UTF8 compiled module '+id);
   node=parseCode(id,code);nodes.set(id,node);
  }
  for(const next of [...node.statics,...node.dynamics])if(!queue.includes(next))queue.push(next);
 }
 const all=[...nodes.values()];
 const guest=exactly(all.filter(n=>n.literals.has('shubhavele:guest:naadu:v1')&&n.literals.has('guest-request-sign-in')),'guest temporary editor');
 const bridge=exactly(all.filter(n=>n.defines.has('shubhaveleFormalV8Contract')),'formal shared-contract bridge');
 const shared=exactly(all.filter(n=>['Each section needs a distinct valid ID','A ceremony time needs its date and time zone','Unresolved invitation navigation target'].every(s=>n.literals.has(s))),'shared invitation normalizer/renderer');
 const formal=nodes.get('/app/formal-invitation-editor.js');
 assert.ok(formal,'Existing stable formal editor module participates in actual compiled graph');
 assert.equal(new Set([guest.id,bridge.id,shared.id,formal.id]).size,4,'Optional/common modules are not separable on this build');
 const startStudio='/app/studio.js';assert.ok(nodes.has(startStudio));
 const groute=pathTo(nodes,guest.id,shared.id),froute=pathTo(nodes,bridge.id,shared.id),formalFromStudio=pathTo(nodes,startStudio,formal.id);
 const mandatoryMarkers=['customer-design-search','shv:save-date-account-return:v1','trial-receipt-lookup'];
 const mandatoryGlobals=['shubhaveleRegistrationDeadlineZone','shubhavelePublicOfferFormatter','shubhaveleLocalOwnerGuestbookMount'];
 const coincident=[guest,bridge,shared,formal].flatMap(n=>[
  ...mandatoryMarkers.filter(m=>n.literals.has(m)).map(m=>({module:n.id,marker:m})),
  ...mandatoryGlobals.filter(m=>n.defines.has(m)).map(m=>({module:n.id,marker:m}))]);
 // Cutting optional nodes alone could hide a mandatory root that reaches
 // one of them first. Independently inspect every incoming literal edge
 // and all HTML-root paths to each optional candidate before the cut.
 const guestEntries=optionalEntries(nodes,roots,guest.id),bridgeEntries=optionalEntries(nodes,roots,bridge.id),formalEntries=optionalEntries(nodes,roots,formal.id);
 const optionalEntryProblems=[];
 const directOptional=(info,label)=>{
  const direct=info.paths.filter(p=>p.nodes.length===1&&p.nodes[0]===info.target&&p.edgeKinds.length===0&&
    ['module-script','inline-module'].includes(p.root.kind));
  if(info.overflow||info.incoming.length||info.paths.length!==1||direct.length!==1)
   optionalEntryProblems.push({label,reason:'Only its exact direct executable HTML script root is expected; alternate literal path needs source-condition review',evidence:info});
 };
 directOptional(guestEntries,'guest entry');directOptional(bridgeEntries,'formal bridge');
 const formalDirect=formalEntries.paths.filter(p=>p.root.kind==='modulepreload'&&p.nodes.length===1&&p.nodes[0]===formal.id&&p.edgeKinds.length===0);
 const formalStudio=formalEntries.paths.filter(p=>p.root.kind==='module-script'&&p.root.id===startStudio&&p.nodes.length===2&&
  p.nodes[0]===startStudio&&p.nodes[1]===formal.id&&p.edgeKinds.length===1&&p.edgeKinds[0]==='static');
 const formalIncoming=formalEntries.incoming.filter(e=>e.from===startStudio&&e.to===formal.id&&e.kind==='static');
 if(formalEntries.overflow||formalEntries.incoming.length!==1||formalIncoming.length!==1||
    formalEntries.paths.length!==2||formalDirect.length!==1||formalStudio.length!==1)
  optionalEntryProblems.push({label:'formal editor',reason:'Only exact studio direct static import plus actual HTML modulepreload expected; alternate literal path needs source-condition review',evidence:formalEntries});
 const excluded=new Set([guest.id,bridge.id,formal.id]);
 const mandatory=reach(nodes,rootIds,{exclude:excluded}),possible=reach(nodes,rootIds,{exclude:excluded,dynamic:true});
 const mandatoryPaths=rootIds.map(id=>pathTo(nodes,id,shared.id,{exclude:excluded})).filter(Boolean);
 const possiblePaths=rootIds.map(id=>pathTo(nodes,id,shared.id,{exclude:excluded,dynamic:true})).filter(Boolean);
 const unknown=all.flatMap(node=>node.unknown.map(x=>({module:node.id,...x})));
 const staticNow=reach(nodes,rootIds);
 const prior=[
  {role:'formal-editor',id:'/app/formal-invitation-editor.js',transferBytes:19937},
  {role:'formal-bridge',id:'/_astro/index.astro_astro_type_script_index_0_lang.DgdZei0x.js',transferBytes:6878},
  {role:'guest-editor',id:'/_astro/index.astro_astro_type_script_index_4_lang.C41cqtoB.js',transferBytes:24353},
  {role:'shared-normalizer-renderer',id:'/_astro/invitations.Uop_Onuv.js',transferBytes:31911}
 ];
 const roles={'formal-editor':formal,'formal-bridge':bridge,'guest-editor':guest,'shared-normalizer-renderer':shared};
 const observedPrior=prior.map(v=>({...v,currentId:roles[v.role].id,currentArtifactBytes:roles[v.role].bytes,priorPathMatches:v.id===roles[v.role].id}));
 const hold=[];
 if(!groute||!froute)hold.push('Both optional compiled entry modules do not statically reach the exact same shared renderer');
 if(!formalFromStudio)hold.push('Existing formal editor no longer has expected static studio edge');
 if(!staticNow.has(shared.id)||!staticNow.has(guest.id)||!staticNow.has(bridge.id))hold.push('Current eager graph does not establish all expected static entries');
 if(mandatory.has(shared.id)||mandatoryPaths.length)hold.push('Other mandatory static root reaches shared invitation graph');
 if(possible.has(shared.id)||possiblePaths.length)hold.push('Other possible dynamic route reaches shared invitation graph; source-condition review required');
 if(unknown.length)hold.push('Unresolved nonliteral dynamic import in reachable app JavaScript');
 if(coincident.length)hold.push('Known mandatory UI marker co-located in optional/common JavaScript');
 if(optionalEntryProblems.length)hold.push('Unexpected incoming edge or HTML-root path to an optional module; source-condition review required before treating it as removable');
 t.diagnostic('CUSTOMER_OPTIONAL_GRAPH '+JSON.stringify({artifact,roots,dataScripts,nodeCount:nodes.size,
  modules:[guest,bridge,formal,shared].map(display),guestToShared:groute,formalBridgeToShared:froute,studioToFormalEditor:formalFromStudio,
  staticConsumers:rootIds.map(id=>({root:id,path:pathTo(nodes,id,shared.id)})).filter(x=>x.path),
  optionalIncomingAndRootPaths:{guest:guestEntries,bridge:bridgeEntries,formal:formalEntries,problems:optionalEntryProblems},
  afterExcludingOptionalEntrypoints:{staticSharedReachable:mandatory.has(shared.id),possibleDynamicSharedReachable:possible.has(shared.id),mandatoryPaths,possiblePaths,unknown,coincident},
  priorNative:{run:'53281371404',job:'165004647646',observedPrior,
   mobile:{medianLcpMs:4492,medianReadyToEditVisibleMs:4661.7,worstReadyToEditVisibleMs:4677.2},
   desktop:{medianReadyToEditVisibleMs:428.4,worstReadyToEditVisibleMs:443.2},lcpElement:null},
  verdict:hold.length?'HOLD':'STATIC_GRAPH_ONLY_GO',hold}));
 // Removing graph nodes is counterfactual attribution only, not a source
 // change or permission. Any unexplained consumer is a HOLD, not a waiver.
 assert.deepEqual(hold,[],'Unresolved optional graph attribution; no product optimization approved');
});