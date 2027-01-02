// Disposable verifier-only compiled Customer module transform.
// Run from repository root, exact currently reviewed source; no product source
// edits, generated assets outside this one file, bundling, minified properties
// or deployed packaging contract. Existing direct dev dependencies only.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {transform,version as esbuildVersion} from 'esbuild';
import ts from 'typescript';

const root=process.cwd();
const input=path.resolve(root,'public/app/studio.js');
const base=process.argv[2];
assert.ok(['dist-minified','dist-local-minified'].includes(base),'exact disposable output directory required');
const target=path.resolve(root,base,'app/studio.js');
assert.ok((await fs.realpath(target))===target,'regular exact compiled path only');
assert.ok((await fs.lstat(target)).isFile());
assert.equal(esbuildVersion,'0.28.2');
const digest=b=>createHash('sha256').update(b).digest('hex');
const gitBlob=b=>createHash('sha1').update(Buffer.from('blob '+b.length+'\0')).update(b).digest('hex');
const original=await fs.readFile(input);
assert.equal(gitBlob(original),'17c5d6a92eadff31db48bc54239494b619e5387b');
assert.deepEqual(await fs.readFile(target),original,'pre-transform compiled file must match exact source');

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
const code=original.toString('utf8');
const options={loader:'js',format:'esm',target:'esnext',minifyWhitespace:true,minifyIdentifiers:true,
 minifySyntax:false,keepNames:true,legalComments:'inline',sourcemap:false,treeShaking:false};
const result=await transform(code,options);
assert.deepEqual(result.warnings,[]);
const updated=Buffer.from(result.code,'utf8');
assert.ok(updated.length<original.length,'candidate must actually be smaller');
assert.deepEqual(edges(result.code),edges(code),'same literal import graph and external exports, no bundled graph');
assert.ok(!result.code.includes('//# sourceMappingURL='));
const temporary=target+'.minify-verifier.tmp';
try{
 await fs.writeFile(temporary,updated,{flag:'wx'});
 await fs.rename(temporary,target);
}finally{await fs.rm(temporary,{force:true});}
assert.deepEqual(await fs.readFile(input),original);
assert.deepEqual(await fs.readFile(target),updated);
console.log('CUSTOMER_STATIC_MINIFY_EXACT '+JSON.stringify({artifact:base,esbuildVersion,options,
 sourceBytes:original.length,sourceSha256:digest(original),outputBytes:updated.length,outputSha256:digest(updated),
 savedBytes:original.length-updated.length,edges:edges(code)}));
