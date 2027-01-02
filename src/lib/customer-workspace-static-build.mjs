// Stable Customer public-file packaging only. This is not a renderer,
// authorization, provider, or release change. The existing Astro public
// asset is copied first and only its exact served module is transformed.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {transform,version as esbuildVersion} from 'esbuild';
import ts from 'typescript';

const sourcePath=fileURLToPath(new URL('../../public/app/studio.js',import.meta.url));
const options=Object.freeze({loader:'js',format:'esm',target:'esnext',minifyWhitespace:true,minifyIdentifiers:true,
 minifySyntax:false,keepNames:true,legalComments:'inline',sourcemap:false,treeShaking:false});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

function edges(content){
 const ast=ts.createSourceFile('studio.js',content,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS);
 assert.deepEqual(ast.parseDiagnostics,[]);
 const found=[];
 const text=node=>{assert.ok(node&&ts.isStringLiteralLike(node),'literal module edge only');return node.text;};
 function visit(n){
  if(ts.isImportDeclaration(n)){
   const c=n.importClause,b=c?.namedBindings;
   const bindings=b&&ts.isNamedImports(b)?b.elements.map(x=>x.propertyName?.text??x.name.text):[];
   found.push({kind:'import',specifier:text(n.moduleSpecifier),default:!!c?.name,namespace:!!(b&&ts.isNamespaceImport(b)),named:bindings.sort()});
  }else if(ts.isExportDeclaration(n)){
   const c=n.exportClause;
   found.push({kind:'export',specifier:n.moduleSpecifier?text(n.moduleSpecifier):null,
    names:c&&ts.isNamedExports(c)?c.elements.map(x=>x.name.text).sort():c&&ts.isNamespaceExport(c)?[c.name.text]:['*']});
  }else if(ts.isExportAssignment(n))found.push({kind:'export-assignment',equals:!!n.isExportEquals});
  else if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword){
   assert.equal(n.arguments.length,1);
   found.push({kind:'dynamic-import',specifier:text(n.arguments[0])});
  }else if(n.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)){
   const names=ts.isVariableStatement(n)?n.declarationList.declarations.map(d=>d.name.getText(ast)):n.name?[n.name.text]:[];
   found.push({kind:'declaration-export',names,default:n.modifiers.some(m=>m.kind===ts.SyntaxKind.DefaultKeyword)});
  }
  ts.forEachChild(n,visit);
 }
 visit(ast);return found;
}

async function minify(source){
 assert.equal(esbuildVersion,'0.28.2','Customer artifact compiler version requires explicit review');
 const code=source.toString('utf8');
 assert.ok(Buffer.from(code,'utf8').equals(source),'Customer module must be UTF-8');
 const result=await transform(code,options);
 assert.deepEqual(result.warnings,[]);
 const output=Buffer.from(result.code,'utf8');
 assert.ok(output.length<source.length,'Customer compiled module must be smaller');
 assert.deepEqual(edges(result.code),edges(code),'Customer module external import/export graph changed');
 assert.ok(!result.code.includes('//# sourceMappingURL='));
 const evidence=Object.freeze({compiler:'esbuild',version:esbuildVersion,typescriptVersion:ts.version,
   sourceBytes:source.length,sourceSha256:digest(source),servedBytes:output.length,servedSha256:digest(output)});
 return {output,evidence};
}
async function files(dir){
 assert.ok(dir instanceof URL&&dir.protocol==='file:','Customer client output directory must be a file URL');
 const source=await fs.realpath(sourcePath),outDir=await fs.realpath(fileURLToPath(dir));
 assert.ok((await fs.lstat(sourcePath)).isFile(),'Customer source must be regular file');
 const target=path.join(outDir,'app','studio.js');
 assert.equal(await fs.realpath(target),target,'Customer served file must stay in the actual output directory');
 assert.ok((await fs.lstat(target)).isFile(),'Customer served module must be regular file');
 assert.notEqual(target,source,'Customer packaging must never overwrite source');
 return {source,target};
}

/** Only used after Astro's raw public copy. Throws instead of hiding drift,
 * warnings, unsafe output paths, unexpected graph changes or wrong input. */
export async function packageCustomerWorkspaceArtifact(dir){
 const {source,target}=await files(dir);
 const raw=await fs.readFile(source),before=await fs.readFile(target);
 // Exact byte equality without constructing an unbounded assertion diff
 // for the deliberately rejected large raw/minified or drifted Buffers.
 assert.ok(before.equals(raw),'Expected Astro raw Customer public file before packaging');
 const {output,evidence}=await minify(raw);
 const mode=(await fs.stat(target)).mode&0o777;
 const temporary=target+'.customer-pack-'+randomUUID()+'.tmp';
 let created=false;
 try{
   const handle=await fs.open(temporary,'wx',mode);created=true;
   try{await handle.writeFile(output);}finally{await handle.close();}
   // No hidden source change or concurrent output replacement is accepted.
   assert.ok((await fs.readFile(source)).equals(raw),'Customer source changed during packaging');
   assert.ok((await fs.readFile(target)).equals(before),'Customer output changed during packaging');
   await fs.rename(temporary,target);
   created=false;
 }finally{if(created)await fs.unlink(temporary);}
 // Verify complete bytes before Astro reports a successful build.
 assert.ok((await fs.readFile(target)).equals(output),'Customer output bytes differ from the configured transform');
 assert.ok((await fs.readFile(source)).equals(raw),'Customer source changed during packaging');
 return evidence;
}

/** Read-only successor to the historical source/served byte cmp. */
export async function verifyCustomerWorkspaceArtifact(dir){
 const {source,target}=await files(dir),raw=await fs.readFile(source);
 const {output,evidence}=await minify(raw);
 assert.ok((await fs.readFile(target)).equals(output),'Customer served module is not the deterministic configured transform');
 return evidence;
}
export function customerWorkspaceStaticBuild(){
 return {name:'shubhavele-customer-static-module',hooks:{
   'astro:build:done':async({dir,logger})=>{
     const evidence=await packageCustomerWorkspaceArtifact(dir);
     logger.info('CUSTOMER_STATIC_MODULE '+JSON.stringify(evidence));
   }
 }};
}
