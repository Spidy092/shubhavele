import test from 'node:test';
import assert from 'node:assert/strict';
import {customerAliasReadbackPresentation,localAliasOrigin} from '../public/app/customer-alias-readback.js';
const local={local:true,origin:'https://localhost:8788',current:true};
const dto={contract:'local-customer-alias-readback/v1',state:'reserved',hostname:'fictional-alias.invites.test',mappingVersion:1};
const view=(v=dto,c=local)=>customerAliasReadbackPresentation(v,c);
test('current exact synthetic reserved and retired status are text-only',()=>{
 for(const [state,mappingVersion,notice] of [['reserved',1,'Reserved test name; it is not a guest link.'],['retired',2,'Retired test name; it cannot be reused in this fixture.']]){
  const result=view({...dto,state,mappingVersion});
  assert.deepEqual(result,{state,hostname:dto.hostname,mappingVersion,notice});
  assert.ok(Object.isFrozen(result));
  assert.deepEqual(Object.keys(result).sort(),['hostname','mappingVersion','notice','state']);
  for(const field of ['url','href','publicId','bindingId','canCopy','canDownloadQr','canRename','available','entitled'])assert.equal(Object.hasOwn(result,field),false,field);
 }
});
test('default-off, missing and stale scopes reveal no hostname or action',()=>{
 for(const context of [undefined,{}, {...local,local:false},{...local,current:false},{...local,current:1},{...local,local:1},
  {...local,origin:'https://shubhavele.life'},{...local,origin:'http://localhost:8788'},{...local,origin:'https://localhost:8788/'}]){
  assert.equal(customerAliasReadbackPresentation(dto,context),null);
 }
 assert.equal(customerAliasReadbackPresentation(undefined,local),null);
 assert.equal(view({state:'unavailable'}),null);
 assert.equal(view({...dto,state:'unavailable'}),null);
 assert.equal(localAliasOrigin('https://127.0.0.1:8788'),true);
 for(const origin of ['https://localhost.evil.test','https://localhost:8788/path','https://user@localhost:8788','http://127.0.0.1','https://0.0.0.0:8788'])assert.equal(localAliasOrigin(origin),false,origin);
});
test('only exact lowercase two-label synthetic base plus one reservation label is accepted',()=>{
 const good=['a.b.test','a-9.b-3.test','a'.repeat(63)+'.'+'b'.repeat(63)+'.test'];
 for(const hostname of good)assert.equal(view({...dto,hostname})?.hostname,hostname);
 const bad=['alias.live.com','alias.example.com','test','a.test','a.b.c.test','a.b.test.','A.b.test','a.B.test','a.b.TEST',
 'https://a.b.test','a.b.test:443','a.b.test/path','a.b.test?x=y','a.b.test#fragment','a.b.test\n','a.b.test ',' a.b.test',
 'xn--a.b.test','a.xn--b.test','ü.b.test','a..test','-a.b.test','a-.b.test','a.-b.test','a.b-.test','a_b.c.test','a'.repeat(64)+'.b.test'];
 for(const hostname of bad)assert.equal(view({...dto,hostname}),null,JSON.stringify(hostname));
});
test('state/version mismatch, additional fields and wrong types fail closed',()=>{
 for(const v of [{...dto,state:'retired'},{...dto,mappingVersion:2},{...dto,mappingVersion:'1'},{...dto,mappingVersion:1.1},
 {...dto,contract:'hosting-guest-access/v1'},{...dto,hostname:null},{...dto,bindingId:'fictional'},{...dto,url:'https://fictional-alias.invites.test'},
 {...dto,canCopy:true},{...dto,publicId:'fictional'},{...dto,ownerId:'fictional'},{...dto,policyVersion:1},
 null,[],1,'reservation'])assert.equal(customerAliasReadbackPresentation(v,local),null);
});
