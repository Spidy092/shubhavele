// Local owner-study contract. A manifest declares capabilities; it does not grant
// publishing, access to other products, or rights to a design.
const plain = x => x && typeof x === 'object' && !Array.isArray(x);
const keys = (x, names) => plain(x) && Object.keys(x).length === names.length && names.every(k => Object.hasOwn(x,k));
const slug = x => typeof x === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(x);
const words = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 100;
const invalid = () => { throw new TypeError('Unsupported private storybook manifest'); };
function freeze(x) {
  for (const v of Object.values(x)) if (plain(v) || Array.isArray(v)) freeze(v);
  return Object.freeze(x);
}

export function validateChapterManifest(raw) {
  if (!keys(raw,['templateId','pins','sections','controls']) || !slug(raw.templateId) ||
      !keys(raw.pins,['schema','template','renderer']) || !Object.values(raw.pins).every(n=>Number.isSafeInteger(n)&&n>0)) invalid();
  if (!Array.isArray(raw.sections) || raw.sections.length!==1 ||
      !keys(raw.sections[0],['type','label','fields','max','emptyTitle']) ||
      raw.sections[0].type!=='text' || !words(raw.sections[0].label) || !words(raw.sections[0].emptyTitle) ||
      !Number.isInteger(raw.sections[0].max) || raw.sections[0].max<1 || raw.sections[0].max>32 ||
      !Array.isArray(raw.sections[0].fields) || raw.sections[0].fields.join(',')!=='title,text') invalid();
  if (!Array.isArray(raw.controls) || raw.controls.length<1 || raw.controls.length>8) invalid();
  const seen=new Set();
  for (const c of raw.controls) {
    if (!keys(c,['key','label','options','initial']) || !slug(c.key) || seen.has(c.key) || !words(c.label) ||
        !Array.isArray(c.options) || c.options.length<2 || c.options.length>12) invalid();
    seen.add(c.key);
    const values=new Set();
    for (const o of c.options) {
      if (!keys(o,['value','label']) || !slug(o.value) || !words(o.label) || values.has(o.value)) invalid();
      values.add(o.value);
    }
    if (!values.has(c.initial)) invalid();
  }
  return freeze(structuredClone(raw));
}

export const woodlandChapterManifest=validateChapterManifest({
  templateId:'woodland-birthday',pins:{schema:1,template:3,renderer:3},
  sections:[{type:'text',label:'Text chapters',fields:['title','text'],max:32,emptyTitle:'A note from the host'}],
  controls:[
    {key:'contents',label:'Chapter navigation',initial:'off',options:[
      {value:'off',label:'No table of contents'},{value:'on',label:'Show table of contents'}]},
    {key:'reading',label:'Chapter text size',initial:'theme',options:[
      {value:'theme',label:'Original storybook size'},{value:'large',label:'Larger reading size'}]},
  ],
});

export function chapterSettings(input) {
  const controls=woodlandChapterManifest.controls;
  if (!keys(input,controls.map(c=>c.key))) throw new TypeError('Invalid chapter settings');
  return Object.freeze(Object.fromEntries(controls.map(c=>{
    if (!c.options.some(o=>o.value===input[c.key])) throw new TypeError('Invalid '+c.key);
    return [c.key,input[c.key]];
  })));
}
export const defaultChapterSettings=chapterSettings(Object.fromEntries(woodlandChapterManifest.controls.map(c=>[c.key,c.initial])));
export function chapterPlan(draft) {
  const spec=woodlandChapterManifest.sections[0];
  if (draft.templateId!==woodlandChapterManifest.templateId || !Array.isArray(draft.sections) ||
      draft.sections.length>spec.max || draft.sections.some(x=>x.type!==spec.type)) invalid();
  // IDs already canonicalized by normalizeInvitation; reject malformed direct calls, too.
  const used=new Set(), chapters=[];
  for (const s of draft.sections) {
    if (typeof s.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(s.id)||used.has(s.id)) invalid();
    used.add(s.id);
    if (s.enabled!==true || !(s.title || s.text)) continue;
    chapters.push({anchor:'chapter-'+s.id,label:s.title||spec.emptyTitle,text:s.text});
  }
  return chapters;
}
