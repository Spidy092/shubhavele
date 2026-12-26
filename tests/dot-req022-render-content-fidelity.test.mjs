import test from 'node:test';
import assert from 'node:assert/strict';
import { INVITATION_TEMPLATES, emptyInvitation, normalizeInvitation, renderInvitationHtml } from '../workers/shared/invitations.mjs';

const ids = Object.keys(INVITATION_TEMPLATES);
const pins = [{ schema: 1, template: 1, renderer: 1 }, { schema: 1, template: 4, renderer: 4 }];
const part = (html, tag) => {
  const found = html.match(new RegExp('<' + tag + '\\b[\\s\\S]*?</' + tag + '>'));
  assert.ok(found, 'missing ' + tag);
  return found[0];
};
const fakeCover = 'fictional-cover';
const fakeGallery = 'fictional-gallery';
const fakeHidden = 'fictional-hidden';
const fixture = id => normalizeInvitation({
  ...emptyInvitation(id), title: 'Fictional invitation ' + id,
  celebrants: 'ಸಂಭ್ರಮ · उत्सव · Fictional hosts', description: 'Synthetic opening copy',
  eventDate: '2028-07-15', eventTime: '16:30', venue: 'Synthetic hall', address: 'Synthetic lane',
  coverImageAssetId: fakeCover, coverImageAlt: 'Fictional cover & detail',
  sections: [
    { id: 'first', type: 'text', enabled: true, title: 'First section', text: 'First synthetic copy' },
    { id: 'gallery', type: 'gallery', enabled: true, title: 'Synthetic pictures', images: [{ assetId: fakeGallery, alt: 'Fictional picture & detail' }] },
    { id: 'hidden', type: 'text-image', enabled: false, title: 'Omitted example', text: 'Omitted synthetic copy', imageAssetId: fakeHidden, imageAlt: 'Omitted picture' },
    { id: 'last', type: 'note', enabled: true, title: 'Last section', text: 'Last synthetic copy' }
  ], ...(id === 'naadu' ? { ceremonies: [{ id:'ceremony', enabled:true, title:'Fictional ceremony', date:'2028-07-15', time:'16:30', timeZone:'Asia/Kolkata', venue:'Synthetic hall' }] } : {})
},{ templateId:id, requireTitle:true });
function renderPair(snapshot, expectedOrder, expectedAssets) {
  const before = structuredClone(snapshot);
  const calls = [[], []];
  const resolver = index => asset => {
    calls[index].push(asset);
    return '/__fictional_renderer_fixture__/' + asset + '.webp'; // string only; never fetched
  };
  const preview = renderInvitationHtml(snapshot,{preview:true,mediaUrl:resolver(0)});
  const guest = renderInvitationHtml(snapshot,{mediaUrl:resolver(1)});
  assert.equal(part(preview,'main'),part(guest,'main'));
  assert.equal(part(preview,'style'),part(guest,'style'));
  assert.deepEqual(calls,[expectedAssets,expectedAssets]);
  assert.equal(preview.replace('<p class="notice">Invitation preview</p>',''),guest);
  const main = part(guest,'main');
  assert.deepEqual([...main.matchAll(/<h2 id="section-([^"]+)">/g)].map(m=>m[1]),expectedOrder);
  assert.doesNotMatch(main,/Omitted synthetic copy|Omitted picture|fictional-hidden/);
  const v4 = snapshot._versions.renderer === 4;
  assert.equal(main.includes('class="guest-nav"'),v4);
  if (v4) {
    const navigation = part(main,'nav');
    assert.deepEqual([...navigation.matchAll(/href="#guest-section-([^"]+)"/g)].map(m=>m[1]),expectedOrder);
  }
  const naadu = snapshot.templateId === 'naadu';
  assert.equal(main.includes('id="ceremony-entry-ceremony"'),naadu);
  assert.equal(main.includes('Fictional ceremony'),naadu);
  assert.deepEqual(snapshot,before);
  return guest;
}
test('all registered common designs preserve exact presentation-only preview/guest parity at V1/V4 for two fictional revisions',()=>{
  assert.equal(ids.length,29);
  for (const id of ids) for(const version of pins) {
    const initial = {...fixture(id),_versions:version};
    const first = renderPair(initial,['first','gallery','last'],[fakeCover,fakeGallery]);
    const [a,g,hidden,z] = initial.sections;
    const revised = normalizeInvitation({...structuredClone(initial),title:'Revised fictional ' + id,sections:[z,{...g,enabled:false},hidden,a],coverImageAssetId:'',coverImageAlt:''},{templateId:id,requireTitle:true});
    const second = renderPair({...revised,_versions:version},['last','first'],[]);
    assert.ok(second.includes('Revised fictional ' + id));
    assert.ok(!second.includes('fictional-gallery'));
    assert.notEqual(first,second);
    assert.equal(renderPair(initial,['first','gallery','last'],[fakeCover,fakeGallery]),first);
  }
});
