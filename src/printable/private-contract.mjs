import {DESIGNS,designById} from './catalog.mjs';
import {cleanDraft,printGeometry} from './renderer.mjs';
// Pins refer to exact PR57 art, preview renderer and geometry. No public catalogue approval.
export const PRINTABLE_V1=Object.freeze({schema:1,design:1,renderer:1,sourceRef:'8fc1aae52570e32f03096e6380a16a54ccf86330'});
export const PRINTABLE_CANDIDATES=Object.freeze(DESIGNS.map(d=>Object.freeze({id:'printable:'+d.id,designId:d.id,name:d.name,story:d.story,pins:PRINTABLE_V1,state:'private-candidate',draftPricePaisa:19900,currency:'INR',exportAvailable:false})));
export const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(',');
export function canonicalPrintable(input){
 if(!exact(input,['designId','draft','bleed','safeMm'])||!designById(input.designId)||!exact(input.draft,['title','one','two','date','time','venue','note','photo','focusX','focusY','zoom']))throw Error('invalid_printable_draft');
 const {draft}=input;
 if(draft.photo!==null)throw Error('portrait_device_only');
 if(!['title','one','two','date','time','venue','note'].every(k=>typeof draft[k]==='string')||!['focusX','focusY','zoom'].every(k=>typeof draft[k]==='number'))throw Error('invalid_printable_content');
 const bleed=printGeometry(input.bleed).bleed,safeMm=input.safeMm;
 if(typeof safeMm!=='number'||!Number.isFinite(safeMm)||safeMm<0||safeMm>15)throw Error('invalid_margin');
 return {designId:input.designId,draft:cleanDraft(draft),bleed,safeMm};
}
export function freezePrintable(input){return {pins:{...PRINTABLE_V1},content:canonicalPrintable(input)};}
export function validatePrintable(v){
 if(!exact(v,['pins','content'])||!exact(v.pins,Object.keys(PRINTABLE_V1))||Object.entries(PRINTABLE_V1).some(([k,x])=>v.pins[k]!==x))throw Error('unsupported_printable_version');
 return freezePrintable(v.content);
}
