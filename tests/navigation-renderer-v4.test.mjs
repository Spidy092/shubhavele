import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {renderInvitationHtml,INVITATION_TEMPLATES,NAVIGATION_TEMPLATE_VERSION,NAVIGATION_RENDERER_VERSION} from '../workers/shared/invitations.mjs';
import {navigationPinsForNewInvitation,currentTemplatePins,compatibleRevisionPins} from '../workers/application/template-version.mjs';
const base={
  "mysuru-royal": "02087455ce0fa0b90f5b6c3337cea459f4c38ec0beb8cbdaa396adf253d9c654",
  "lotus-lights": "97d32324e9a55b84e14fc96cd31225017476abf523ade5504242efbbdf4f42f4",
  "mallige-morning": "67bf11df08c9b98e9ddf734656f4f203b8ba6b73c8e531cfb31ff06d50b7a8c5",
  "marigold-courtyard": "b8801b028db9fe8f0685f8d2cde1e0d1351060881805372a34ed6f11859f0c51",
  "petal-post": "2a942e79b5b94a2150b012a73f8cd2f00201b671a08b8393a3d5330beaff3b32",
  "silk-and-kolam": "8e3f3716fa970c8857b5813f3c55f6d92e32e2a33007e9c130ce85b9640cd71d",
  "emerald-arch": "90a151538019120a4711b2cb66d82a97ea01e6878df7d1716f8b183d8a83d47e",
  "temple-doors": "e8f8d5a85ffea71dcc82ad0fe6af607b4a27ef59a83c46e9457bc22645b1a7c4",
  "sealed-in-gold": "b87805250077bf180ecf6de6ca336356b5acd8184827151463d19636d531f816",
  "peacock-hall-3d": "6a6f864a1cb4ce2907678f8ec81b4803bb9ef41d675ae874b127c553cebbf239",
  "naadu": "2944bb3bee3e8ec97fccb92b6bf50a97ae41e11ddc378c9dd2d125a779022390",
  "woodland-birthday": "e477c23d8749fbdda2c0089a69cf87d52bbf73fb146f2bc1baa1fb83dd272aff",
  "nam-mane": "9c87337c566a7aa0d23300fe81ccca4f8d7e8118d5ef3cf65ddd064ca3b122fa",
  "little-moon": "46e58f375cde30841cfa9ac0f7ef0e7c7153a8f2d41d13d3236ce525ac172321",
  "royal-nikah-emerald": "fbf873beecee59bacc90839430610723deb86eeab20ed9c2223b08c0768d0eb0",
  "kalyanam": "3507ae2cc8c8d9ec7dccbc4afe8b32d24ea931b54a4e825159ff3c2714aa08b1",
  "deepa-muhurtham": "e096ebb89509ede10d7498ed83645cf8e497d79740bace4462eda0a7f5f7328e",
  "chandni-mahal-3d": "a11df332232a35a3de8547fc61908151008782f623600fe8a6e8b8dabdefefa0",
  "classic-ivory": "75b5d666b04a09c84d90abf7f92226ba8a78aa2a05ed52197494edf3f200e494",
  "rajdwar": "a90b18fcdecfb92ba80ff7820ba6056fd5199fd014a2ba0e74e73f734407ab51",
  "blush-minimal": "6a225e1aee4c29b27f57584d817cd84486ba0c315ada074ac2df9d31a2ab4590",
  "deepotsav": "9c597699323b67070e6ca81bc650818b4e93a14a252cfe14366a5c03ecf3c696",
  "ivory-editorial": "f3ebf0b089092d58d24160f006d70c218bf6e7540265cff75f31c428a0980136",
  "cinematic-night": "2b3b4534ade1bdecf9673098e9b25a603dbcde2a6942ecd890da008b2c176b23",
  "thiruvathira": "0e69ffc27eeaeaff5d8ce9205de469689f1652e8b942509be2b8a5ba8df974e2",
  "kankotri": "91133b7ba0c7c47ebde8c92ae6fa955c4f56c24a296bce01e5bde5e2ac001cf7",
  "panna": "40916afd1d2f01ff6c20c2ac21e4d38b39830257945b9233116f33cca4cda4fc",
  "bengaluru-in-bloom": "ac582f61f49c6ef3b98692df8e17a5ad10490992cfda1db766b7a31ba7271db6",
  "midnight-groove": "b62b5f49265a073c9cc101a01451cfbf8c2ef166dddb0e0b4b03cb3688854f56"
};
const v1={schema:1,template:1,renderer:1},v4={schema:1,template:NAVIGATION_TEMPLATE_VERSION,renderer:NAVIGATION_RENDERER_VERSION};
const sample=id=>({templateId:id,title:'Nav fixture · ಸಂಭ್ರಮ',celebrants:'Fictional hosts',eventDate:'2028-02-29',eventTime:'17:30',venue:'Community hall',sections:[{id:'custom-a',type:'text',title:'Story',text:'Visible content'},{id:'hidden',type:'text',title:'Private duplicate',text:'Private',enabled:false},{id:'untitled',type:'text',text:'Untitled visible note'},{id:'empty',type:'gallery'}],...(id==='naadu'?{ceremonies:[{id:'ceremony-one',title:'Mehendi',date:'2028-02-28',time:'18:00',venue:'Hall',timeZone:'Asia/Kolkata',enabled:true}]}:{})});
const sha=x=>createHash('sha256').update(x).digest('hex');
const output=(id,override={})=>renderInvitationHtml({...sample(id),...override,_versions:v4});
const linkIds=html=>Array.from((html.match(/<nav class="guest-nav"[\s\S]*?<\/nav>/)||[''])[0].matchAll(/href="#([^"]+)"/g),m=>m[1]);
test('all 29 old pinned outputs remain byte-identical to baseline 222bbc50',()=>{for(const id of Object.keys(INVITATION_TEMPLATES)){assert.equal(sha(renderInvitationHtml({...sample(id),_versions:v1})),base[id],id);assert.equal(sha(renderInvitationHtml(sample(id))),base[id],id);}});
test('release is explicit, default off, new invitation timestamp and template allowlist scoped; frozen version remains supported',()=>{
 const r=JSON.stringify({version:4,approvalRef:'fixture-approval',effectiveAt:1000,templates:['naadu']});
 assert.deepEqual(currentTemplatePins('naadu'),v1);
 for(const invalid of ['',null,'{}',JSON.stringify({version:4,approvalRef:'fixture-approval',effectiveAt:1000,templates:['naadu','unknown']}),JSON.stringify({version:4,approvalRef:'fixture-approval',effectiveAt:1000,templates:['naadu','naadu']})])assert.deepEqual(navigationPinsForNewInvitation('naadu',invalid,1100,1200),v1);
 assert.deepEqual(navigationPinsForNewInvitation('naadu',r,999,1200),v1);assert.deepEqual(navigationPinsForNewInvitation('naadu',r,1100,999),v1);assert.deepEqual(navigationPinsForNewInvitation('classic-ivory',r,1100,1200),v1);
 assert.deepEqual(navigationPinsForNewInvitation('naadu',r,1100,1200),v4);assert.ok(compatibleRevisionPins({templateId:'naadu',_versions:v4}));assert.ok(compatibleRevisionPins({templateId:'naadu',_versions:v1}));assert.equal(compatibleRevisionPins({templateId:'naadu',_versions:{schema:1,template:4,renderer:1}}),false);
});
test('every current layout has unique reachable visible targets, no private labels, empty sections omitted',()=>{
 for(const id of Object.keys(INVITATION_TEMPLATES)){const html=output(id),links=linkIds(html);assert.equal(links.length,id==='naadu'?4:3,id);assert.equal(new Set(links).size,links.length);assert.ok(!html.includes('Private duplicate'));assert.ok(!html.includes('guest-section-hidden'));assert.ok(!html.includes('guest-section-empty'));for(const target of links)assert.equal((html.match(new RegExp('id="'+target+'"','g'))||[]).length,1,target);}
 const bare=renderInvitationHtml({templateId:'classic-ivory',title:'One',_versions:v4});assert.deepEqual(linkIds(bare),[]);assert.ok(!bare.includes('class="guest-nav"'));
 assert.throws(()=>renderInvitationHtml({...sample('naadu'),_versions:{schema:1,template:1,renderer:4}}),/Invalid navigation renderer pins/);
});
test('reorder, hide, remove and duplicate titles safely update all navigation targets',()=>{
 const s=sample('classic-ivory'),a=s.sections[0],b=s.sections[2];const html=output('classic-ivory',{sections:[{...b,title:'Story'},a,{id:'new-copy',type:'text',title:'Story',text:'Public copy'}]});assert.deepEqual(linkIds(html).slice(1),['guest-section-untitled','guest-section-custom-a','guest-section-new-copy']);assert.match(html,/Story \(1\)/);assert.match(html,/Story \(3\)/);
 const hidden=output('classic-ivory',{sections:[{...b,enabled:false},a]});assert.deepEqual(linkIds(hidden).slice(1),['guest-section-custom-a']);assert.throws(()=>output('classic-ivory',{sections:[a,a]}),/distinct valid ID/);
});
