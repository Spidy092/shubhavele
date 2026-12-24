import test from 'node:test';
import assert from 'node:assert/strict';
import {labProfile,printRegions,framePlan,pageBoxes,approvalPin} from '../../album/print-export.mjs';
import {pdfFromJpegs} from '../../album/pdf.mjs';
const input={name:'Synthetic lab profile, not a recommendation',colour:'sRGB',width:100,height:100,bleed:3,inside:0,margin:5,gutter:4,ppi:300,output:'spreads',acknowledged:true};
test('lab profiles refuse unspecified, wrong colour, aspect, binding and risky device sizes',()=>{
 const s=labProfile(input,'square');assert.equal(s.width,100);
 for(const patch of [{name:''},{colour:'Adobe RGB'},{acknowledged:false},{height:200},{margin:50},{gutter:95},{inside:3},{width:1000,height:1000,ppi:600},{ppi:300.1},{width:''}])
   assert.throws(()=>labProfile({...input,...patch},'square'));
 const pages=printRegions(labProfile({...input,output:'pages',inside:2},'square'));
 assert.deepEqual(pages.map(p=>[p.side,p.left,p.right,p.mediaWidth,p.mediaHeight]),[['left',3,2,105,106],['right',2,3,105,106]]);
 assert.deepEqual(pageBoxes(pages[0]),{media:[0,0,297.638,300.472],trim:[8.504,8.504,291.969,291.969],bleed:[0,0,297.638,300.472]});
});
test('physical crop mapping refuses unavailable bleed and underresolution; handles every rotation',()=>{
 const s=labProfile(input,'square'),[region]=printRegions(s);
 for(const rotation of [0,90,180,270]){
   const frame={x:0,y:0,w:100,h:100,pixelsX:3000,pixelsY:3000,rotation,zoom:100,focusX:50,focusY:50};
   assert.equal(framePlan(s,region,frame).coverage,false);
   const zoomed=framePlan(s,region,{...frame,zoom:150});assert.equal(zoomed.coverage,true);assert.equal(zoomed.ppi,508);assert.equal(zoomed.safeWarning,true);
   assert.equal(framePlan(s,region,{...frame,pixelsX:40,pixelsY:40}).ppi,10);
 }
 const s2=labProfile({...input,output:'pages',inside:2},'square'),[l,r]=printRegions(s2);
 const panorama={x:0,y:0,w:200,h:100,pixelsX:3000,pixelsY:1800,rotation:0,zoom:150,focusX:50,focusY:50};
 assert.equal(framePlan(s2,l,panorama).coverage,true);assert.equal(framePlan(s2,r,panorama).coverage,true);
 assert.equal(framePlan(s2,r,{...panorama,w:100}),null);
});
test('export authority is exact current owner, final per-spread approval and PDF digest',()=>{
 const layout={spreads:[{id:'a'},{id:'b'}]},head={isCurrent:true,revision:2,layoutSha256:'a'.repeat(64),layout},offer={id:'proof',edition:2,current:true,decision:'approved',digest:'b'.repeat(64)};
 const evidence={isOwner:true,isCurrent:true,decision:'approved',revision:2,layout,layoutSha256:head.layoutSha256,pdfSha256:offer.digest,events:[{spreadId:'a',decision:'approved'},{spreadId:'b',decision:'approved'}]};
 assert.equal(approvalPin(evidence,head,offer).proofId,'proof');
 for(const patch of [{isOwner:false},{isCurrent:false},{decision:'changes'},{revision:1},{pdfSha256:'c'.repeat(64)},{events:[...evidence.events,{spreadId:'b',decision:'changes'}]},{layout:{spreads:[{id:'c'}]}}])assert.throws(()=>approvalPin({...evidence,...patch},head,offer));
 assert.throws(()=>approvalPin(evidence,{...head,isCurrent:false},offer));
 assert.throws(()=>approvalPin(evidence,head,{...offer,current:false}));
});
test('viewing proof geometry unchanged; candidate carries explicit trim/bleed and no false PDF/X claim',async()=>{
 const jpeg=new Uint8Array([255,216,255,217]),page={width:100,height:100,jpeg};
 const proof=await pdfFromJpegs([page]).text();assert.match(proof,/MediaBox \[0 0 841\.89 595\.28\]/);assert.doesNotMatch(proof,/TrimBox|BleedBox/);
 const region=printRegions(labProfile(input,'square'))[0];
 const print=await pdfFromJpegs([{...page,boxes:pageBoxes(region)}],{labCandidate:true}).text();
 assert.match(print,/MediaBox \[0 0 583\.937 300\.472\] \/TrimBox \[8\.504 8\.504 575\.433 291\.969\] \/BleedBox \[0 0 583\.937 300\.472\]/);
 assert.doesNotMatch(print,/OutputIntent|PDF\/X/);
 assert.throws(()=>pdfFromJpegs([{...page,boxes:{media:[0,0,10,10],trim:[0,0,20,10],bleed:[0,0,10,10]}}],{labCandidate:true}));
});
