// Isolated, fictional display rehearsal only. No settings interpretation or
// authority. The explicit sample marker is not a real configuration contract.
const sampleKind='fictional-capability-display-sample/v1';
const groups=[
 {id:'planning',title:'Private planning modules',rows:[
  ['Seating','planning.seating_enabled'],['Accommodation','planning.accommodation_enabled'],
  ['Tasks','planning.tasks_enabled'],['Budgets','planning.budgets_enabled'],
 ]},
 {id:'ai',title:'Optional AI suggestions',rows:[
  ['Wording','ai.wording_enabled'],['Translation','ai.translation_enabled'],['Design','ai.design_enabled'],
 ]},
];
const plain=value=>value!==null&&typeof value==='object'&&
 (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
const own=(value,key)=>{
 if(!plain(value))return undefined;
 const d=Object.getOwnPropertyDescriptor(value,key);
 return d&&Object.hasOwn(d,'value')?d.value:undefined;
};
function label(state){
 if(state==='available')return 'Illustration: available';
 if(state==='unavailable')return 'Illustration: unavailable';
 return 'Illustration: unknown';
}
// All emitted markup/labels are fixed literals; input values are never interpolated.
export function renderCapabilityDisplaySample(sample=null){
 const states=own(sample,'kind')===sampleKind?own(sample,'states'):null;
 const sections=groups.map(group=>'<section aria-labelledby="'+group.id+'-heading"><h2 id="'+group.id+'-heading">'+group.title+'</h2><ul class="cards" role="list">'+
  group.rows.map(([title,key])=>'<li class="card"><h3>'+title+'</h3><code>'+key+'</code><p class="status">'+label(own(states,key))+'</p></li>').join('')+
  '</ul></section>').join('');
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Admin capability display rehearsal</title><style>'+
  ':root{color-scheme:light;font:100%/1.5 system-ui,sans-serif;background:#fcf6ec;color:#4c1f2e}*{box-sizing:border-box}body{margin:0}main{max-width:64rem;margin:auto;padding:clamp(12px,3vw,32px)}h1,h2,h3,p,code{overflow-wrap:anywhere}h1,h2,h3{line-height:1.25;hyphens:auto;margin:.35em 0}h1{font-size:clamp(1.6rem,4vw,2.4rem)}h2{font-size:1.25rem}h3{font-size:1rem}p{margin:.5em 0}section{margin-block:1.5rem}.banner{font-weight:700;color:#6e4b56}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:12px;list-style:none;padding:0;margin:0}.card{min-width:0;background:#fffdf8;border:1px solid #ddccbc;border-radius:8px;padding:16px}.card code{font:.85rem/1.5 system-ui,sans-serif;display:block;color:#6e4b56}.status{display:inline-block;max-width:100%;font-weight:700;background:#f7e7dc;color:#4c1f2e;border-radius:4px;padding:4px 8px}@media(max-width:30rem){main{padding-inline:8px}.card{padding-inline:12px}.status{padding-inline:6px}}'+
  '</style></head><body><main><header><p class="banner">Illustration / Not connected</p><h1>Admin capability display rehearsal</h1><p>This is a fictional, read-only sample. It does not read or change configuration, grant access, or establish current customer availability.</p></header>'+
  '<section aria-labelledby="current-heading"><h2 id="current-heading">Current configuration</h2><p class="status">Unverified</p><p>The examples below do not establish real module states.</p></section>'+
  sections+'<p>Unknown means no usable fictional display state was supplied. It does not establish availability or a current setting.</p></main></body></html>';
}
