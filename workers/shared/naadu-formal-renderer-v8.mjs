// REQ-116 version-specific local renderer. No route, release, review authority
// or permission. The calling service must establish exact stored project/pins
// and independently trusted review markers. Existing V1/V4 stay unchanged.
import { renderInvitationHtml } from './invitations.mjs';
import { normalizeNaaduFormalV8Draft, compileNaaduFormalV8Blocks } from './naadu-formal-v8.mjs';

const V4 = Object.freeze({schema:1,template:4,renderer:4});
const escape = value => String(value).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const FORMAL_CSS = String.raw`
.section-formal .formal-invitation{min-width:0;overflow-wrap:anywhere}
.section-formal .inviting-parties,.section-formal .formal-functions{padding-inline-start:1.3rem;margin:.8rem 0}
.section-formal .inviting-parties li,.section-formal .formal-functions li{margin:.35rem 0;overflow-wrap:anywhere}
.section-formal .formal-functions li+li{border-block-start:1px solid var(--trim);padding-block-start:.7rem}
.section-formal .formal-functions p{margin:.2rem 0}
.section-formal .formal-wording{max-width:63ch;margin:.9rem 0;white-space:pre-wrap}
`;

// Narrow deterministic compatibility seam for the exact V4 text-only slot.
// Expected bytes match renderSection, using its canonical escaped text/title,
// and contain no image, nested markup or caller-supplied HTML. A future V4
// shape change must fail here, not insert content at an arbitrary match.
function originalSlot(slot) {
  const id=escape(slot.id),title=slot.title;
  const heading=title?'<h2 id="section-'+id+'">'+escape(title)+'</h2>':'';
  const body=slot.text?'<p class="copy">'+escape(slot.text)+'</p>':'';
  return '<section id="guest-section-'+id+'" tabindex="-1" class="section section-text"'+
    (title?' aria-labelledby="section-'+id+'"':'')+'>\n    <div class="section-content">'+heading+body+'</div></section>';
}
function replaceExact(html,expected,replacement) {
  const start=html.indexOf(expected);
  if(start<0||start!==html.lastIndexOf(expected)) throw new TypeError('formal_renderer_slot_unresolved');
  return html.slice(0,start)+replacement+html.slice(start+expected.length);
}

/**
 * Render only the explicit Naadu v8 contract. Private-preview always has the
 * existing nonpublish preview notice. Reviewed-proof is a pure exact marker
 * comparison for an independently authorized caller, never an access or
 * publication decision. An incomplete/mismatched proof emits no artifact.
 * Existing V4 base renderer retains unchanged nonformal content, its media
 * resolver, accessibility navigation, palette and layout.
 */
export async function renderNaaduFormalV8Html(snapshot,{
  projectId,mode='private-preview',trustedMarkers,mediaUrl,preview=false,expiresAt,ownerComparison
}={}) {
  if(!['private-preview','reviewed-proof'].includes(mode)) throw new TypeError('unknown_formal_mode');
  const draft=normalizeNaaduFormalV8Draft(snapshot,{projectId,requireTitle:mode==='reviewed-proof'});
  const {status,blocks}=await compileNaaduFormalV8Blocks(draft,{projectId,mode,trustedMarkers});
  if(mode==='reviewed-proof'&&['needs-edit','needs-review'].includes(status))return {status,html:''};
  const byId=new Map(blocks.map(b=>[b.sectionId,b]));
  // This is an HTML-only projection, not a persistent downgrade or version
  // inference: the passed snapshot is already canonical explicit v8.
  const {formalBindings,_versions,...base}=draft;
  const projection={...base,_versions:V4,sections:base.sections.map(slot=>{
    const block=byId.get(slot.id);
    return block&&block.state!=='rendered'?{...slot,enabled:false}:slot;
  })};
  let html=renderInvitationHtml(projection,{
    mediaUrl,preview:mode==='private-preview'||preview===true,expiresAt,ownerComparison,
    requireTitle:mode==='reviewed-proof'
  });
  let rendered=0;
  for(const block of blocks){
    if(block.state!=='rendered')continue;
    const slot=draft.sections[block.position];
    if(!slot||slot.id!==block.sectionId||slot.type!=='text'||!slot.enabled||
      slot.imageAssetId||slot.imageAlt||slot.images.length||!slot.text||!block.html)
      throw new TypeError('formal_renderer_slot_unresolved');
    const id=escape(slot.id);
    const replacement='<section id="guest-section-'+id+'" tabindex="-1" class="section section-text section-formal"'+
      (slot.title?' aria-labelledby="heading-formal-'+id+'"':'')+'><div class="section-content">'+block.html+'</div></section>';
    html=replaceExact(html,originalSlot(slot),replacement);
    rendered++;
  }
  if(rendered)html=replaceExact(html,'</style>',FORMAL_CSS+'</style>');
  if(mode==='private-preview'&&status!=='not-required'){
    // Keep the existing preview notice and its expiry; add a short explicit
    // status there instead of introducing a second banner above the hero.
    const notice=status==='needs-edit'
      ? ' · Incomplete formal sections omitted'
      : ' · Formal review not established';
    const prefix='<p class="notice">Invitation preview';
    html=replaceExact(html,prefix,prefix+notice);
  }
  return {status,html};
}
