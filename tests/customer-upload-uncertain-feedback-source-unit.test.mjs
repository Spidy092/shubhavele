import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';

// Verification-only, exact frozen candidate. Parse the actual current source
// rather than copy the functions or initialize any Customer app/DOM/network.
const sourceBytes=await readFile(new URL('../public/app/studio.js',import.meta.url));
assert.equal(createHash('sha1').update('blob '+sourceBytes.length+'\0').update(sourceBytes).digest('hex'),
 'f4050bf0b7f0509db32c69e9afe943058ff9a763');
const source=ts.createSourceFile('studio.js',sourceBytes.toString('utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
const one=(predicate,label)=>{
 const matches=source.statements.filter(predicate);assert.equal(matches.length,1,'exact top-level '+label);return matches[0].getText(source);
};
const plain=one(node=>ts.isVariableStatement(node)&&node.declarationList.declarations.length===1&&
 ts.isIdentifier(node.declarationList.declarations[0].name)&&node.declarationList.declarations[0].name.text==='plain','plain');
const errorClass=one(node=>ts.isClassDeclaration(node)&&node.name?.text==='ApiError','ApiError');
const publicError=one(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='publicError','publicError');
const imageUploadError=one(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='imageUploadError','imageUploadError');
const helpers=vm.runInNewContext([plain,errorClass,publicError,imageUploadError,
 '({message:imageUploadError, api:(status,data)=>new ApiError(status,data), transport:()=>new TypeError("Fictional transport interruption")})'
].join('\n'),Object.create(null),{timeout:1000});
const warning='Upload not confirmed. Retrying may use another stored image slot.';
const previous='Image upload didn’t finish. Choose the file again to retry.';
const unavailable='This feature isn’t enabled here yet.';

test('exact ordinary and nonordinary known upload validation/limit/prewrite policy copy remains unchanged',()=>{
 const cases=[
  [413,{},'This image is too large. Choose a smaller file.'],
  [415,{},'We couldn’t read this image or its dimensions are not supported. Choose a valid JPEG, PNG or WebP, or try a smaller copy.'],
  [409,{error:'image_limit'},'This invitation has reached its stored image limit. Removing a photo from the draft won’t make room for another upload.'],
  [503,{error:'upload_policy_not_configured'},unavailable],
  [429,{},'Too many requests. Wait a little, then try again.'],
 ];
 for(const [status,data,expected] of cases){
  assert.equal(helpers.message(helpers.api(status,data),true),expected,String(status)+' ordinary');
  assert.equal(helpers.message(helpers.api(status,data),false),expected,String(status)+' nonordinary');
  assert.equal(helpers.message(helpers.api(status,data)),expected,String(status)+' default');
 }
});

test('exact ordinary ambiguous transport/timeout/invalid receipt/server response warns of possible stored slot use',()=>{
 assert.equal(helpers.message(helpers.transport(),true),warning);
 for(const status of [0,408,500,501,502,503,504,599]){
  assert.equal(helpers.message(helpers.api(status,{}),true),warning,String(status));
 }
 assert.equal(helpers.message(helpers.api(503,{error:'temporary_failure'}),true),warning);
 // Existing api()/uploadFile invalid or missing acknowledgement is a 502.
 assert.equal(helpers.message(helpers.api(502,{}),true),warning);
});

test('exact nonordinary fallback and ordinary nonambiguous legacy copy remain unchanged',()=>{
 assert.equal(helpers.message(helpers.transport(),false),previous);
 assert.equal(helpers.message(helpers.transport()),previous);
 for(const status of [0,408,500,502,504,599]){
  assert.equal(helpers.message(helpers.api(status,{}),false),previous,String(status));
  assert.equal(helpers.message(helpers.api(status,{})),previous,String(status)+' default');
 }
 for(const status of [501,503])assert.equal(helpers.message(helpers.api(status,{}),false),unavailable,String(status));
 for(const status of [400,409,422])assert.equal(helpers.message(helpers.api(status,{}),true),previous,String(status));
});
