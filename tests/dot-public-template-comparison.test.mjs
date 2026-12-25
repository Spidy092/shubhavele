import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';

const read = path => {
  const url = new URL('../' + path, import.meta.url);
  return existsSync(url) ? readFileSync(url, 'utf8') : '';
};
const source = read('src/lib/public-template-comparison.mjs');
const helper = source ? await import('data:text/javascript,' + encodeURIComponent(source)) : {};
const registry = read('src/templates/shared/catalogue.ts');
const ids = [...registry.match(/const sequence = \[[\s\S]*?\];/)[0].matchAll(/'([^']+)'/g)].map(m => m[1]);
const templates = ids.map(id => {
  const data = JSON.parse(read('src/templates/' + id + '/demo.json'));
  if (id !== 'bengaluru-in-bloom') return data;
  const ceremony = data.events.find(event => event.id === data.ceremonyId);
  return {...data,title:data.partners.join(' & '),date:ceremony.startsAt,venue:ceremony.venue};
});
const choices = () => helper.buildPublicComparisonChoices(templates);

test('pinned public field taxonomy matches actual source forms and distinguishes the device draft', () => {
  assert.equal(helper.PUBLIC_SAMPLE_INVENTORY_REVISION, '7fab850412e9ed37ebb9150f0a55715c1fa19ba0');
  let conventional = 0, bespoke = 0, absent = 0;
  for (const entry of templates) {
    const leaf = read('src/templates/' + entry.id + '/Invitation.astro');
    const form = /<form\b[^>]*\bdata-edit(?=\s|>)[^>]*>[\s\S]*?<\/form>/.exec(leaf)?.[0];
    const controls = helper.publicSampleControls(entry.id);
    if (form) {
      conventional++;
      assert.deepEqual([...form.matchAll(/\bname="([^"]+)"/g)].map(m => m[1]), ['title','date','venue','description']);
      assert.equal(controls.mode, 'Conventional temporary demo editor');
      assert.equal(controls.fields, 'Names or event title; date and time; venue; invitation message');
    } else if (['deepotsav','ivory-editorial'].includes(entry.id)) {
      bespoke++;
      assert.match(leaf,/name="first"/);
      assert.match(leaf,/name="second"/);
      for (const field of ['date','time','venue','dress']) assert.ok(leaf.includes('name={\x60' + field + '-'));
      assert.equal(entry.events.length,3);
      assert.ok(entry.events.some(event => event.label === 'Wedding'));
      assert.equal(entry.title.split(' & ').length,2);
      assert.equal(controls.mode,'Bespoke temporary demo editor');
      assert.match(controls.fields,/three existing ceremony slots/);
      assert.doesNotMatch(controls.fields,/message/);
    } else if (entry.id === 'midnight-groove') {
      bespoke++;
      const editor = read('src/templates/midnight-groove/Editor.astro');
      assert.match(leaf,/<Editor data=\{t\}/);
      assert.deepEqual([...editor.matchAll(/\bname="([^"]+)"/g)].map(m=>m[1]),['guest','host','title','artist','date','city','venue','description']);
      assert.equal(controls.mode,'Bespoke temporary demo editor');
      assert.match(controls.fields,/artist \(conditional\)/);
      assert.match(controls.fields,/city, venue and message/);
    } else {
      absent++;
      assert.match(controls.mode,/No invitation sample editor declared/);
    }
    assert.equal(controls.deviceDraft.startsWith('A separate device-local Naadu draft'),entry.id==='naadu');
    assert.equal(leaf.includes('Customize Naadu'),entry.id==='naadu');
  }
  assert.deepEqual([conventional,bespoke,absent],[20,3,6]);
  assert.match(helper.publicSampleControls('unmatched-public-design').mode,/unknown/);
});

test('29 actual catalogue choices keep independent original metadata and reject duplicate/unknown designs', () => {
  assert.equal(typeof helper.buildPublicComparisonChoices,'function');
  const all = choices();
  assert.equal(all.length,29);
  assert.equal(new Set(all.map(choice=>choice.id)).size,29);
  for (let index=0; index<all.length; index++) {
    assert.equal(all[index].name,templates[index].name);
    assert.equal(all[index].title,templates[index].title);
    assert.equal(all[index].date,templates[index].date);
    assert.equal(all[index].venue,templates[index].venue);
    assert.match(all[index].dateLabel,/ IST$/);
  }
  const pair = helper.validatePublicComparison(all,'naadu','panna');
  assert.equal(pair.ok,true);
  assert.equal(pair.left.title,'Anand Menon & Divya Pillai');
  assert.equal(pair.left.date,'2027-01-23T10:30:00+05:30');
  assert.equal(pair.left.venue,'The Village Green, Vellavoor');
  assert.equal(pair.right.title,'Rudra Pratap Singh & Vaidehi Chauhan');
  assert.equal(pair.right.date,'2027-03-14T19:00:00+05:30');
  assert.equal(pair.right.venue,'The Emerald Court, Panna');
  const bloom = all.find(choice=>choice.id==='bengaluru-in-bloom');
  assert.equal(bloom.date,'2027-02-21T09:15:00+05:30');
  assert.equal(bloom.venue,'The Copper Fern, Bengaluru');
  assert.equal(helper.validatePublicComparison(all,'naadu','naadu').ok,false);
  assert.equal(helper.validatePublicComparison(all,'not-registered','panna').side,'left');
  assert.equal(helper.validatePublicComparison(all,'naadu','not-registered').side,'right');
  assert.equal(helper.validatePublicComparison(all,'../../other','panna').ok,false);
  assert.equal(helper.originalDemoPath('naadu'),'/invitations/naadu/');
  assert.equal(helper.originalDemoPath('panna'),'/invitations/panna/');
});

function fakeNode(value='') {
  const attrs = new Map(), listeners = new Map();
  return {
    value, textContent:'', hidden:true, focused:false, attrs, listeners,
    addEventListener(type,fn){const items=listeners.get(type)||[];items.push(fn);listeners.set(type,items);},
    dispatch(type){const e={prevented:false,preventDefault(){this.prevented=true;}};for(const fn of listeners.get(type)||[])fn(e);return e;},
    setAttribute(name,value){attrs.set(name,value);},
    getAttribute(name){return attrs.get(name) ?? null;},
    removeAttribute(name){attrs.delete(name);},
    focus(){this.focused=true;},
  };
}
function makeRoot(omit='', artOverride={}) {
  const nodes = Object.fromEntries(['form','left','right','reset','status'].map(key=>[key,fakeNode()]));
  nodes.left.value='naadu';
  nodes.right.value='panna';
  nodes.left.querySelectorAll = selector => {
    assert.equal(selector,'option[data-pc-choice]');
    return choices().map(choice=>({value:choice.id,dataset:{
      pcName:choice.name,pcCategory:choice.category,pcOccasion:choice.occasion,pcTitle:choice.title,
      pcDate:choice.date,pcDateLabel:choice.dateLabel,pcVenue:choice.venue,
      pcArtSrc:choice.thumbnail?.src,pcArtAlt:choice.thumbnail?.alt,
      ...artOverride[choice.id],
    }}));
  };
  const cards = Object.fromEntries(['left','right'].map(side=>[side,Object.fromEntries(
    ['name','category','occasion','title','date','venue','mode','fields','draft','link','thumbnail','thumbnail-fallback'].map(key=>[key,fakeNode()])
  )]));
  const root={querySelector(selector){
    assert.match(selector,/^\[data-pc-/);
    const side=/^\[data-pc-card="(left|right)"\]$/.exec(selector)?.[1];
    if(side) return {querySelector(s){
      assert.match(s,/^\[data-pc-/);
      const key=/^\[data-pc-([a-z-]+)\]$/.exec(s)?.[1];
      return omit===side+'-'+key?null:cards[side][key];
    }};
    const key=/^\[data-pc-([a-z]+)\]$/.exec(selector)?.[1];
    return nodes[key]||null;
  }};
  return {root,nodes,cards};
}

test('actual scoped compare handler updates both examples atomically, rejects duplicate and resets', () => {
  assert.equal(typeof helper.wirePublicTemplateComparison,'function');
  const {root,nodes,cards}=makeRoot();
  assert.equal(helper.wirePublicTemplateComparison(root),true);
  assert.equal(nodes.form.hidden,false);
  assert.equal(cards.left.title.textContent,'Anand Menon & Divya Pillai');
  assert.equal(cards.right.title.textContent,'Rudra Pratap Singh & Vaidehi Chauhan');
  assert.equal(cards.left.link.attrs.get('href'),'/invitations/naadu/');
  assert.equal(cards.right.link.attrs.get('href'),'/invitations/panna/');
  nodes.left.value='deepotsav';
  nodes.right.value='midnight-groove';
  assert.equal(nodes.form.dispatch('submit').prevented,true);
  assert.equal(cards.left.name.textContent,'Deepotsav');
  assert.match(cards.left.fields.textContent,/three existing ceremony slots/);
  assert.equal(cards.right.name.textContent,'Midnight Groove');
  assert.match(cards.right.fields.textContent,/artist \(conditional\)/);
  assert.equal(cards.right.link.attrs.get('href'),'/invitations/midnight-groove/');
  nodes.right.value='deepotsav';
  nodes.form.dispatch('submit');
  assert.match(nodes.status.textContent,/two different designs/);
  assert.equal(nodes.right.attrs.get('aria-invalid'),'true');
  assert.equal(nodes.right.focused,true);
  assert.equal(cards.right.name.textContent,'Midnight Groove');
  nodes.left.value='not-registered';
  nodes.form.dispatch('submit');
  assert.equal(nodes.left.attrs.get('aria-invalid'),'true');
  assert.equal(cards.left.name.textContent,'Deepotsav');
  nodes.reset.dispatch('click');
  assert.equal(nodes.left.value,'naadu');
  assert.equal(nodes.right.value,'panna');
  assert.equal(cards.left.name.textContent,'Naadu');
  assert.equal(cards.right.name.textContent,'Panna');
  assert.equal(nodes.left.attrs.has('aria-invalid'),false);
  assert.equal(nodes.right.attrs.has('aria-invalid'),false);
});

test('incomplete comparison preserves the static examples and repeated wiring does not bind twice', () => {
  assert.equal(typeof helper.wirePublicTemplateComparison,'function');
  const incomplete=makeRoot('right-link');
  assert.equal(helper.wirePublicTemplateComparison(incomplete.root),false);
  assert.equal(incomplete.nodes.form.hidden,true);
  assert.equal(incomplete.nodes.form.listeners.size,0);
  const complete=makeRoot();
  assert.equal(helper.wirePublicTemplateComparison(complete.root),true);
  assert.equal(helper.wirePublicTemplateComparison(complete.root),true);
  assert.equal(complete.nodes.form.listeners.get('submit').length,1);
  assert.equal(complete.nodes.reset.listeners.get('click').length,1);
});

test('homepage child preserves parent mood and catalogue, comparison has native fallback and local controls only', () => {
  const home=read('src/pages/index.astro');
  const comp=read('src/components/PublicTemplateComparison.astro');
  const css=read('src/styles/public-template-comparison.css');
  assert.equal((home.match(/<PublicTemplateComparison \{templates\} \/>/g)||[]).length,1);
  assert.match(home,/<PublicTemplateComparison \{templates\} \/>\s*<div class="filters-wrap" data-filters-wrap hidden>/);
  assert.match(home,/Choose Customize Naadu to start a local invitation draft/);
  assert.match(home,/Three weddings, three moods/);
  assert.match(home,/Explore three fictional weddings, each with its own sample couple, date and venue/);
  assert.match(comp,/data-pc-form hidden/);
  assert.match(comp,/label for="pc-left"/);
  assert.match(comp,/label for="pc-right"/);
  assert.match(comp,/validatePublicComparison\(choices, 'naadu', 'panna'\)/);
  assert.match(comp,/No draft is created, transferred or saved/);
  assert.match(comp,/<noscript>/);
  assert.match(comp,/href=\{originalDemoPath\(choice.id\)\}/);
  assert.doesNotMatch(comp,/import\.meta\.glob|\?raw|data-edit|data-wedding|data-event-/);
  assert.doesNotMatch(source,/\b(?:fetch\s*\(|localStorage|sessionStorage|navigator\.|location\.|innerHTML|createObjectURL)/);
  assert.match(css,/\[data-public-template-comparison\] \[hidden\]/);
  assert.match(css,/min-height: 44px/);
  assert.match(css,/:focus-visible/);
  assert.match(css,/@media \(max-width: 42rem\)/);
});

test('all 29 exact original thumbnail declarations preserve pinned catalogue paths and source alt; unmatched or unsafe path falls back', () => {
  assert.equal(typeof helper.publicComparisonThumbnail,'function');
  const all=choices();
  for (let i=0;i<templates.length;i++) {
    const {id,art}=templates[i];
    assert.deepEqual(all[i].thumbnail,{src:art.src,small:art.src.replace('.webp','-small.webp'),alt:art.alt});
    assert.equal(helper.comparisonThumbnailSrcset(all[i].thumbnail), art.src.replace('.webp','-small.webp')+' 380w, '+art.src+' 506w');
    assert.match(all[i].thumbnail.src,/^\/art\/[a-z0-9-]+\.webp$/);
  }
  assert.equal(helper.publicComparisonThumbnail('naadu',{src:'/art/panna.webp',alt:'Not Naadu'}),null);
  assert.equal(helper.publicComparisonThumbnail('naadu',{src:'https://example.invalid/naadu.webp',alt:'Not the local path'}),null);
  assert.equal(helper.publicComparisonThumbnail('naadu',{src:'/art/naadu.webp',alt:'  '}),null);
  assert.equal(helper.publicComparisonThumbnail('naadu',undefined),null);
  assert.equal(helper.publicComparisonThumbnail('unregistered',{src:'/art/naadu.webp',alt:'Unknown'}),null);
});

test('actual comparison model updates both original thumbnails on valid pair, retains on invalid, handles safe fallback and resets', () => {
  assert.equal(typeof helper.publicComparisonThumbnail,'function');
  const {root,nodes,cards}=makeRoot();
  assert.equal(helper.wirePublicTemplateComparison(root),true);
  const left=cards.left.thumbnail, right=cards.right.thumbnail;
  assert.equal(left.attrs.get('src'),'/art/naadu.webp');
  assert.equal(right.attrs.get('srcset'),'/art/panna-small.webp 380w, /art/panna.webp 506w');
  assert.equal(right.attrs.get('alt'),templates.find(t=>t.id==='panna').art.alt);
  assert.equal(right.hidden,false);
  assert.equal(cards.right['thumbnail-fallback'].hidden,true);
  nodes.left.value='deepotsav'; nodes.right.value='midnight-groove';
  nodes.form.dispatch('submit');
  assert.equal(left.attrs.get('src'),'/art/deepotsav.webp');
  assert.equal(right.attrs.get('src'),'/art/midnight-groove.webp');
  nodes.right.value='deepotsav';
  nodes.form.dispatch('submit');
  assert.equal(right.attrs.get('src'),'/art/midnight-groove.webp');
  nodes.reset.dispatch('click');
  assert.equal(left.attrs.get('src'),'/art/naadu.webp');
  assert.equal(right.attrs.get('src'),'/art/panna.webp');
  right.dispatch('error');
  assert.equal(right.hidden,true);
  assert.equal(cards.right['thumbnail-fallback'].hidden,false);

  const invalid=makeRoot('',{panna:{pcArtSrc:'https://example.invalid/panna.webp'}});
  assert.equal(helper.wirePublicTemplateComparison(invalid.root),true);
  assert.equal(invalid.cards.right.thumbnail.attrs.has('src'),false);
  assert.equal(invalid.cards.right.thumbnail.attrs.has('srcset'),false);
  assert.equal(invalid.cards.right.thumbnail.hidden,true);
  assert.equal(invalid.cards.right['thumbnail-fallback'].hidden,false);
  assert.equal(invalid.cards.right.title.textContent,'Rudra Pratap Singh & Vaidehi Chauhan');
  invalid.nodes.right.value='midnight-groove';
  invalid.nodes.form.dispatch('submit');
  assert.equal(invalid.cards.right.thumbnail.attrs.get('src'),'/art/midnight-groove.webp');
  assert.equal(invalid.cards.right['thumbnail-fallback'].hidden,true);
  invalid.nodes.reset.dispatch('click');
  assert.equal(invalid.cards.right.thumbnail.attrs.has('src'),false);
  assert.equal(invalid.cards.right['thumbnail-fallback'].hidden,false);
});

test('static cards reference the existing thumbnail and honest fallback, labeled as catalogue art rather than full rendering', () => {
  const comp=read('src/components/PublicTemplateComparison.astro');
  const css=read('src/styles/public-template-comparison.css');
  assert.match(comp,/<img data-pc-thumbnail hidden=\{!choice.thumbnail\} src=\{choice.thumbnail\?\.src\}/);
  assert.match(comp,/srcset=\{choice.thumbnail \? comparisonThumbnailSrcset\(choice.thumbnail\) : undefined\}/);
  assert.match(comp,/alt=\{choice.thumbnail\?\.alt \?\? ''\}/);
  assert.match(comp,/Original catalogue thumbnail unavailable/);
  assert.match(comp,/Existing catalogue thumbnail · not a rendered draft preview/);
  assert.match(comp,/data-pc-art-src=\{choice.thumbnail\?\.src\}/);
  assert.match(css,/\.pc-thumbnail img \{[^}]*max-width: 380px;[^}]*object-fit: contain/);
});

test('failed thumbnail fallback stays on unchanged source through Compare and Reset, independently per card', () => {
  const {root,nodes,cards}=makeRoot();
  assert.equal(helper.wirePublicTemplateComparison(root),true);
  const left=cards.left.thumbnail, right=cards.right.thumbnail;
  const leftFallback=cards.left['thumbnail-fallback'], rightFallback=cards.right['thumbnail-fallback'];
  right.dispatch('error');
  const failedSrc=right.attrs.get('src');
  const failedSrcset=right.attrs.get('srcset');
  nodes.form.dispatch('submit');
  assert.equal(right.hidden,true);
  assert.equal(rightFallback.hidden,false);
  assert.equal(right.attrs.get('src'),failedSrc);
  assert.equal(right.attrs.get('srcset'),failedSrcset);
  assert.equal(left.hidden,false);
  assert.equal(leftFallback.hidden,true);
  nodes.left.value='deepotsav';
  nodes.form.dispatch('submit');
  assert.equal(right.hidden,true);
  assert.equal(rightFallback.hidden,false);
  nodes.reset.dispatch('click');
  assert.equal(right.hidden,true);
  assert.equal(rightFallback.hidden,false);
  nodes.left.value='panna'; nodes.right.value='naadu';
  nodes.form.dispatch('submit');
  assert.equal(right.attrs.get('src'),'/art/naadu.webp');
  assert.equal(right.hidden,false);
  assert.equal(rightFallback.hidden,true);
  assert.equal(left.attrs.get('src'),failedSrc);
  assert.equal(left.hidden,false);
  assert.equal(leftFallback.hidden,true);
  left.dispatch('error');
  nodes.form.dispatch('submit');
  assert.equal(left.hidden,true);
  assert.equal(right.hidden,false);
  nodes.reset.dispatch('click');
  assert.equal(left.attrs.get('src'),'/art/naadu.webp');
  assert.equal(left.hidden,false);
  assert.equal(leftFallback.hidden,true);
  assert.equal(right.attrs.get('src'),failedSrc);
  assert.equal(right.hidden,false);
  assert.equal(rightFallback.hidden,true);
});
