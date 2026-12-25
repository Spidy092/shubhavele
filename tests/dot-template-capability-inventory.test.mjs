import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {INVITATION_TEMPLATES, SECTION_TYPES, emptyInvitation, normalizeInvitation, renderInvitationHtml, getInvitationAssetIds} from '../workers/shared/invitations.mjs';
import {currentTemplatePins,resolveTemplateVersion,compatibleRevisionPins} from '../workers/application/template-version.mjs';
import {SAVE_DATE_IDS,freezeSaveDate,validateFrozenSaveDate,normalizeSaveDate} from '../src/lib/save-date-draft-contract.mjs';
import {renderSaveDateV1,saveDateAssetManifest} from '../workers/application/save-date/renderer-v1.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const read=p=>readFileSync(resolve(root,p));
const inventory=JSON.parse(read('docs/phase0/evidence/dot-template-capability-inventory-2026-12-25.json'));
const gitBlob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const common=inventory.designs.filter(x=>x.editable.profile==='common');
const saveDates=inventory.designs.filter(x=>x.editable.profile==='saveDate');
const idSet=xs=>[...xs].sort();

test('inventory covers actual catalogue, Save-Date and bespoke sources; review concepts remain outside both registries',()=>{
  const descriptors=readdirSync(resolve(root,'src/templates'),{withFileTypes:true})
    .filter(x=>x.isDirectory()&&existsSync(resolve(root,'src/templates',x.name,'demo.json')))
    .map(x=>x.name);
  assert.equal(common.length,29);
  assert.deepEqual(idSet(common.map(x=>x.id)),idSet(descriptors));
  assert.deepEqual(idSet(common.map(x=>x.id)),idSet(Object.keys(INVITATION_TEMPLATES)));
  assert.equal(saveDates.length,7);
  assert.deepEqual(idSet(saveDates.map(x=>x.id)),idSet(SAVE_DATE_IDS));
  assert.equal(inventory.designs.length,37);
  assert.equal(new Set(inventory.designs.map(x=>x.id)).size,37);
  assert.equal(inventory.designs.filter(x=>x.classification==='routed bespoke static demonstration').length,1);
  assert.equal(inventory.reviewOnly.length,9);
  assert.equal(new Set([...inventory.designs,...inventory.reviewOnly].map(x=>x.id)).size,46);
  for(const row of inventory.reviewOnly){
    assert.equal(row.route,null);
    assert.equal(currentTemplatePins(row.id),null);
    assert.ok(!SAVE_DATE_IDS.includes(row.id));
  }
  for(const row of common){
    assert.deepEqual(currentTemplatePins(row.id),row.editable.pins.default);
    assert.deepEqual(resolveTemplateVersion(row.id,4),{schema:1,template:4,renderer:4});
    for(const study of row.editable.pins.separatePrivateStudies??[])assert.equal(resolveTemplateVersion(row.id,study.template),null);
  }
  assert.deepEqual(SECTION_TYPES,inventory.profiles.common.sectionTypes);
});

test('observed source and descriptor identities match inventory; metadata is not a runtime manifest',()=>{
  const refs=new Map();
  function collect(v){
    if(Array.isArray(v)){for(const x of v)collect(x);}
    else if(v&&typeof v==='object'){
      if(typeof v.path==='string'&&typeof v.blob==='string'&&!v.ref)refs.set(v.path,v.blob);
      for(const x of Object.values(v))collect(x);
    }
  }
  collect(inventory);
  assert.ok(refs.size>=110);
  for(const [path,sha] of refs){
    assert.equal(gitBlob(read(path)),sha,'dated source inventory changed: '+path);
  }
  for(const row of common){
    const demo=JSON.parse(read(row.sources.descriptor.path));
    assert.equal(demo.id,row.id);
    assert.equal(demo.version,row.descriptorVersion);
    assert.deepEqual(Object.keys(demo).sort(),row.demoFields.keys);
    assert.deepEqual(demo.languages,row.demoFields.declaredLanguages);
    assert.equal(demo.opening.type,row.demoFields.opening.type);
    assert.equal(demo.opening.duration,row.demoFields.opening.durationMs);
    const css=read(row.sources.style.path).toString('utf8').split('\n');
    const markers=css.flatMap((line,i)=>line.includes('prefers-reduced-motion')?[i+1]:[]);
    assert.deepEqual(markers,row.demoMotion.cssReducedMotionLines,row.id);
    // Dated source markers record where to inspect the original demo, not a fresh render pass.
    const astro=read(row.sources.demoRenderer.path).toString('utf8').split('\n');
    for(const x of row.demoFields.contentAnchors)assert.ok(astro[x.line-1].includes(x.label),row.id+' '+x.label);
    assert.match(row.provenance.approval.status,/pending review/);
  }
});

function fixture(id){
  const draft={
    ...emptyInvitation(id),
    title:'Fixture A '+id,
    celebrants:'ಸಂಭ್ರಮ · उत्सव · Fictional names',
    description:'First copy '+id,eventDate:'2028-07-15',eventTime:'16:30',
    venue:'First venue '+id,address:'Synthetic address',mapUrl:'https://maps.example.invalid/'+id,
    coverImageAssetId:'fixture-cover-a',coverImageAlt:'Fictional cover description',
    sections:[
      {id:'first',type:'text',enabled:true,title:'Visible heading A',text:'Visible content A'},
      {id:'retained',type:'text',enabled:false,title:'Retained heading B',text:'Retained content B'},
      {id:'photos',type:'gallery',enabled:true,title:'Fictional gallery',images:[{assetId:'fixture-gallery-a',alt:'Fictional gallery description'}]},
      {id:'empty',type:'note',enabled:true,title:'',text:''}
    ]
  };
  if(id==='naadu')draft.ceremonies=[
    {id:'a',enabled:true,title:'Fictional ceremony A',date:'2028-07-15',time:'17:30',timeZone:'Asia/Kolkata',venue:'Fictional ceremony venue'},
    {id:'b',enabled:false,title:'Fictional retained ceremony',date:'2028-07-16',time:'',timeZone:'',venue:''}
  ];
  return normalizeInvitation(draft,{templateId:id,requireTitle:true});
}

test('each common design independently preserves field edits, hidden values and exact frozen V1/V4 content',()=>{
  for(const row of common){
    const id=row.id,original=fixture(id),before=structuredClone(original);
    const empty=emptyInvitation(id);
    assert.equal(empty.title,'');
    assert.deepEqual(empty.sections,[]);
    assert.ok(original.sections.find(x=>x.id==='retained').text.includes('Retained'));
    for(const version of [1,4]){
      const pins=resolveTemplateVersion(id,version);
      const frozen={...structuredClone(original),_versions:pins};
      assert.equal(compatibleRevisionPins(frozen),true);
      const mediaUrl=x=>'/synthetic/'+x;
      const initial=renderInvitationHtml(frozen,{mediaUrl});
      const initialPreview=renderInvitationHtml(frozen,{mediaUrl,preview:true});
      for(const html of [initial,initialPreview]){
        assert.ok(html.includes('Fixture A '+id),id);
        assert.ok(html.includes('Visible content A'));
        assert.ok(html.includes('First venue '+id));
        assert.ok(html.includes('Get directions'));
        assert.ok(html.includes('Fictional cover description'));
        assert.ok(html.includes('Fictional gallery description'));
        assert.ok(!html.includes('Retained content B'));
        assert.ok(!html.includes('guest-section-empty'));
        if(id==='naadu'){
          assert.ok(html.includes('Fictional ceremony A'));
          assert.ok(!html.includes('Fictional retained ceremony'));
        }
      }
      // Edit another copy only: move/show a retained section, hide gallery, clear map and cover.
      const changedSections=structuredClone(original.sections);
      const stored=changedSections[1];stored.enabled=true;
      changedSections[2].enabled=false;
      changedSections.splice(1,1);changedSections.unshift(stored);
      const changed=normalizeInvitation({...structuredClone(original),title:'Fixture B '+id,venue:'Second venue '+id,mapUrl:'',
        coverImageAssetId:'',coverImageAlt:'',sections:changedSections},{templateId:id});
      const edited={...changed,_versions:pins};
      assert.equal(compatibleRevisionPins(edited),true);
      const html=renderInvitationHtml(edited,{mediaUrl,preview:true});
      assert.ok(html.includes('Fixture B '+id)&&html.includes('Second venue '+id));
      assert.ok(!html.includes('Fixture A '+id)&&!html.includes('First venue '+id));
      assert.ok(html.indexOf('Retained content B')<html.indexOf('Visible content A'));
      assert.ok(!html.includes('Get directions')&&!html.includes('Fictional cover description'));
      assert.ok(!html.includes('Fictional gallery description'));
      assert.equal(changed.sections.find(x=>x.id==='photos').images[0].assetId,'fixture-gallery-a');
      assert.ok(getInvitationAssetIds(changed).includes('fixture-gallery-a'));
      assert.ok(!getInvitationAssetIds(changed,{enabledOnly:true}).includes('fixture-gallery-a'));
      if(version===4){
        assert.ok(html.includes('href="#guest-section-retained"'));
        assert.ok(html.includes('href="#guest-section-first"'));
        assert.ok(!html.includes('href="#guest-section-photos"'));
        assert.ok(!html.includes('href="#guest-section-empty"'));
      }
      assert.equal(renderInvitationHtml(frozen,{mediaUrl}),initial,id+' prior snapshot changed');
      assert.deepEqual(original,before,id+' source object changed');
      assert.deepEqual(emptyInvitation(id).sections,[]);
    }
  }
});

test('ordinary content scope explicitly differs: Naadu ceremonies, common top-level date/time, seven four-field Save-Date snapshots',()=>{
  const naadu=fixture('naadu');
  assert.throws(()=>normalizeInvitation({...naadu,ceremonies:[{...naadu.ceremonies[0],date:''}]},{templateId:'naadu'}),/time needs its date and time zone/);
  const other=fixture('classic-ivory');
  assert.throws(()=>normalizeInvitation({...other,ceremonies:naadu.ceremonies},{templateId:'classic-ivory'}),/Unsupported ceremony list/);
  // Top-level time and date are independently represented today. This checks existing behavior,
  // not a new required-field policy for customer editors.
  const timeOnly=normalizeInvitation({...other,eventDate:'',eventTime:'16:30'},{templateId:'classic-ivory'});
  const timeHtml=renderInvitationHtml(timeOnly);
  assert.ok(timeHtml.includes('datetime="16:30"'));
  assert.ok(!timeHtml.includes('<dt>Date</dt>'));
  assert.ok(!Object.hasOwn(other,'events'));
  for(const id of SAVE_DATE_IDS){
    const original=freezeSaveDate(id,{first:'Synthetic A '+id,second:'ಸಂಭ್ರಮ · उत्सव',date:'2028-07-15',city:'Fictional city '+id});
    const href=sha=>'/synthetic/'+sha;
    const first=renderSaveDateV1(original,{assetUrl:href,privatePreview:true});
    const updated=freezeSaveDate(id,{...original.draft,first:'Synthetic B '+id,city:''});
    const second=renderSaveDateV1(updated,{assetUrl:href,privatePreview:true});
    assert.ok(first.includes('Synthetic A '+id)&&first.includes('Fictional city '+id));
    assert.ok(second.includes('Synthetic B '+id)&&!second.includes('Fictional city '+id));
    assert.ok(!second.includes('Synthetic A '+id));
    assert.deepEqual(validateFrozenSaveDate(original),original);
    assert.equal(renderSaveDateV1(original,{assetUrl:href,privatePreview:true}),first);
    const retained=inventory.designs.find(x=>x.id===id).provenance.retainedArtifact;
    assert.deepEqual(saveDateAssetManifest(id)[0],retained.art);
    assert.equal(saveDateAssetManifest(id).length,retained.manifestCount);
    assert.throws(()=>normalizeSaveDate(id,{...original.draft,first:''}),/invalid_text/);
    assert.throws(()=>normalizeSaveDate(id,{...original.draft,eventTime:'17:00'}),/invalid_save_date/);
    assert.throws(()=>normalizeSaveDate(id,{...original.draft,date:'2028-02-31'}),/invalid_date/);
  }
});
