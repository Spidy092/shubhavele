import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,sep,extname} from 'node:path';
import {createHash} from 'node:crypto';
import ts from 'typescript';

// Read-only ordinary uninstrumented build inspection. Walk only scripts
// statically reachable from compiled Little Moon, not all unrelated templates.
const dist=resolve(process.argv[2]||'dist');
const htmlPath=resolve(dist,'invitations/little-moon/index.html');
const html=await readFile(htmlPath,'utf8');
const visited=new Set(),records=[],matches=[];
const property=(node,name)=>Boolean(node&&((ts.isPropertyAccessExpression(node)&&node.name.text===name)||
 (ts.isElementAccessExpression(node)&&ts.isStringLiteralLike(node.argumentExpression)&&node.argumentExpression.text===name)));
const walk=(node,fn)=>{fn(node);ts.forEachChild(node,child=>walk(child,fn))};
function hasProperty(node,name){let yes=false;walk(node,n=>{if(property(n,name))yes=true});return yes}
function localScript(spec,from){
 if(typeof spec!=='string'||!spec||/[?#]/.test(spec))return null;
 if(!spec.startsWith('/')&&!spec.startsWith('./')&&!spec.startsWith('../'))return null;
 const p=spec.startsWith('/')?resolve(dist,'.'+spec):resolve(dirname(from),spec);
 if(!p.startsWith(dist+sep)||!p.startsWith(resolve(dist,'_astro')+sep)||!['.js','.mjs'].includes(extname(p)))return null;
 return p;
}
function importsFrom(source){
 const paths=[];
 walk(source,n=>{if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteralLike(n.moduleSpecifier))paths.push(n.moduleSpecifier.text)});
 return paths;
}
function inspect(source,file,bytes){
 const text=source.text;
 if(!text.includes('data-opening-playing')||!text.includes('autoplayMs'))return;
 walk(source,n=>{
  if(!ts.isCallExpression(n)||!property(n.expression,'addEventListener')||n.arguments.length<2||
     !ts.isStringLiteralLike(n.arguments[0])||n.arguments[0].text!=='change')return;
  const callback=n.arguments[1];
  if(!(ts.isArrowFunction(callback)||ts.isFunctionExpression(callback)))return;
  // Keep only the existing autoplay preference settlement callback:
  // native change handler that reads .matches and sets .instantOpen,
  // within the compiled shared module containing the opening timer marker.
  if(!hasProperty(callback,'matches')||!hasProperty(callback,'instantOpen'))return;
  matches.push({file,sha256:createHash('sha256').update(bytes).digest('hex'),callback:callback.getText(source).slice(0,800)});
 });
}
async function visit(file){
 if(visited.has(file))return;visited.add(file);
 const bytes=await readFile(file),source=ts.createSourceFile(file,bytes.toString('utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 const relative=file.slice(dist.length);
 records.push({file:relative,sha256:createHash('sha256').update(bytes).digest('hex')});
 inspect(source,relative,bytes);
 for(const spec of importsFrom(source)){const p=localScript(spec,file);if(p)await visit(p)}
}
for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
 const attrs=match[1],body=match[2],src=attrs.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
 if(src){const p=localScript(src[1]||src[2]||src[3],htmlPath);if(p)await visit(p);}
 else if(/\btype\s*=\s*(?:"module"|'module'|module)(?=\s|$)/i.test(attrs)){
  const source=ts.createSourceFile(htmlPath,body,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  inspect(source,'/invitations/little-moon/index.html:inline-module',Buffer.from(body));
  for(const spec of importsFrom(source)){const p=localScript(spec,htmlPath);if(p)await visit(p)}
 }
}
console.log('LITTLE_MOON_COMPILED_AUTOPLAY_CALLBACK '+JSON.stringify({records,matches}));
assert.ok(records.length>0,'No statically reachable compiled scripts; inspect actual native served graph before any source diagnostic');
assert.equal(matches.length,1,'Exact callback shape not isolated in uninstrumented compiled graph; do not infer missing callback or apply diagnostic source until inspected');
