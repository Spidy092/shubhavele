import { eventEstimate } from "./commercial-review.mjs";
import { ownerPilotDraft, projectPilotDraft } from "../../tools/rehearsal/studio-pilot-configuration-draft.mjs";

const eventFields = {
  start: "Start (UTC)",
  end: "End (UTC)",
  photos: "Photographs",
  originalBytes: "Original bytes per photo",
  derivedBytes: "Proof bytes per photo",
  months: "Retention (whole months)",
  retentionDays: "Retention (days)",
  downloadBytes: "Download bytes",
  writes: "Storage writes",
  reads: "Storage reads",
  processingMinutes: "Processing minutes",
  inferences: "Inference calls",
  supportMinutes: "Support minutes",
  extraGBMonth: "Extra GB-month",
};
const rateFields = {
  originalGBMonth: "Original storage per GB-month",
  derivedGBMonth: "Proof storage per GB-month",
  downloadGB: "Download per GB",
  writes: "Per storage write",
  reads: "Per storage read",
  processingMinutes: "Per processing minute",
  inferences: "Per inference call",
  supportMinutes: "Per support minute",
  extraGBMonth: "Extra storage per GB-month",
  gatewaySlots: "Per concurrent gateway slot",
};

async function api({
  request,
  db,
  actor,
  parts,
  first,
  all,
  json,
  jsonBody,
  reject,
  notFound,
}) {
  if (request.headers.get("x-studio-context") !== encodeURIComponent(actor))
    reject(403, "Refresh account");
  if (parts.length === 2 && request.method === "GET") {
    return json(
      await all(
        db,
        `SELECT s.id,s.name FROM photo_studios s
      JOIN photo_studio_memberships m ON m.studio_id=s.id AND m.subject=s.owner_subject
      WHERE m.subject=? AND m.active=1 ORDER BY s.name,s.id`,
        actor,
      ),
    );
  }
  if (parts.length !== 3 || request.method !== "POST") notFound();
  const studio = parts[2];
  const permitted = () =>
    first(
      db,
      `SELECT 1 FROM photo_studios s JOIN photo_studio_memberships m ON m.studio_id=s.id
   AND m.subject=s.owner_subject WHERE s.id=? AND m.subject=? AND m.active=1`,
      studio,
      actor,
    );
  if (!(await permitted())) notFound();
  const { events, rate } = await jsonBody(request);
  if (!Array.isArray(events) || events.length < 1 || events.length > 20)
    reject(400, "Choose one to twenty events");
  let estimate;
  try {
    estimate = eventEstimate(events, rate, Date.now());
  } catch {
    reject(
      400,
      "Check the dated rate sheet, event times and explicit unit amounts.",
    );
  }
  if (!(await permitted())) notFound();
  return json(estimate);
}
const css = `
:root{color-scheme:light;--base:#f5f4ee;--panel:#fff;--ink:#22332b;--muted:#5c695f;--rail:#203e33;--accent:#214d3c;--line:#d9ddd4;--control-line:#78897e;--focus:#bc7932;--error:#942a32;font:400 15px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--base);color:var(--ink)}
*{box-sizing:border-box}body{margin:0}[hidden]{display:none!important}h1,h2,h3,p{margin:0}a{color:inherit}button,input,select{font:inherit}button,a,input,select{touch-action:manipulation}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid var(--focus);outline-offset:3px}button{cursor:pointer;color:inherit}button[disabled]{cursor:not-allowed;opacity:.56}.skip{position:absolute;top:8px;left:8px;z-index:3;background:white;padding:12px;border:2px solid var(--accent);transform:translateY(-150%)}.skip:focus{transform:none}
.shell{min-height:100vh;display:grid;grid-template-columns:248px minmax(0,1fr)}.rail{background:var(--rail);color:#fff;padding:24px 18px;display:flex;flex-direction:column;gap:36px;align-self:start;position:sticky;top:0;min-height:100vh}.brand{display:flex;align-items:center;gap:10px;text-decoration:none;font-size:18px;font-weight:700}.brand img{padding:4px;background:#fff9ef;border-radius:8px;object-fit:contain;flex:none}.brand small{display:block;font-size:11px;color:#dce8df;font-weight:500;letter-spacing:.08em}.rail ul{list-style:none;padding:0;margin:0;display:grid;gap:6px}.rail nav a{display:block;text-decoration:none;padding:12px;border-radius:8px;min-height:44px;color:#e0ebe4}.rail a[aria-current]{background:#34594a;color:#fff;font-weight:700}.rail .account{margin-top:auto;color:#dce8df;font-size:13px}
main{padding:36px clamp(20px,3.5vw,52px) 64px;max-width:1440px;min-width:0;width:100%;margin:auto}.top{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:22px}.eyebrow{font-size:12px;color:var(--muted);font-weight:700;letter-spacing:.08em;text-transform:uppercase}.top h1{font-size:clamp(26px,3vw,42px);line-height:1.16;letter-spacing:-.02em;margin:5px 0 8px}.top p{color:var(--muted);max-width:65ch}.tag{display:inline-flex;align-items:center;white-space:nowrap;padding:5px 10px;border:1px solid var(--control-line);border-radius:30px;font-size:12px;font-weight:700;background:#edf2eb;color:var(--accent)}
.status-box{padding:14px 16px;border-radius:9px;background:#e7eee5;border:1px solid #c8d8c9;margin-bottom:15px;min-width:0;overflow-wrap:anywhere}.status-box{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:9px;align-items:center}.status-box #access-actions{grid-column:1/-1}.status-box[data-tone="error"]{background:#fff0ef;border-color:#d1a2a0;color:var(--error)}.status-box[data-tone="ready"]{background:#e7eee5}.actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}.primary,.secondary{display:inline-flex;align-items:center;justify-content:center;text-align:center;text-decoration:none;min-height:44px;padding:10px 16px;border-radius:8px;font-weight:650;line-height:1.25}.primary{border:1px solid var(--accent);background:var(--accent);color:#fff}.secondary{background:#fff;border:1px solid var(--control-line);color:var(--accent)}.primary:hover:not(:disabled),.secondary:hover:not(:disabled){filter:brightness(.96)}
.workspace{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:end;margin-bottom:16px}.workspace>div{min-width:0}.workspace .hint{margin-top:5px}#workspace-name{overflow-wrap:anywhere}.form-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,344px);align-items:start;gap:20px}.editor,.overview{min-width:0;display:grid;gap:16px}.panel{border:1px solid var(--line);border-radius:13px;background:var(--panel);padding:clamp(16px,2vw,24px);min-width:0}.panel h2{font-size:20px;line-height:1.25;letter-spacing:-.01em}.section-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:15px}.section-head p,.hint{color:var(--muted);font-size:13px;line-height:1.45}.section-head p{margin-top:5px}.count{padding:5px 9px;border-radius:7px;background:#e8eee6;font-size:12px;color:var(--accent);font-weight:650}.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.fields.three{grid-template-columns:repeat(3,minmax(0,1fr))}.field{min-width:0;display:flex;flex-direction:column;gap:5px}.field span{font-weight:600;font-size:13px;overflow-wrap:anywhere}.field small{color:var(--muted);font-size:12px;min-height:1.4em;overflow-wrap:anywhere}.field.wide{grid-column:1/-1}input,select{display:block;min-width:0;width:100%;max-width:100%;min-height:44px;padding:8px 10px;border:1px solid var(--control-line);border-radius:7px;color:var(--ink);background:white;font-size:16px;font-weight:500}select{white-space:nowrap;text-overflow:ellipsis}input[type=datetime-local]{font-size:14px;padding-inline:8px}input[aria-invalid=true]{border-color:var(--error)}fieldset{margin:0;padding:0;border:0;min-width:0}#rates{display:grid;gap:16px}#rates legend{padding:0;font-size:20px;font-weight:700}.group-title{font-size:13px;font-weight:700;color:var(--ink);margin:14px 0 8px;padding-top:12px;border-top:1px solid var(--line)}.group-title:first-child{margin-top:0;border:0;padding-top:0}#events{display:grid;gap:14px}#events fieldset{border:1px solid var(--control-line);padding:14px;border-radius:9px;min-width:0}#events legend{font-weight:700;font-size:16px;padding:0 6px}.event-actions{margin-top:12px;display:flex;justify-content:flex-end}.event-footer{margin-top:14px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.rate-mode{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:10px;background:#edf2eb;border-radius:8px}.rate-mode span{font-weight:700;font-size:13px}.rate-mode button{font-size:13px;padding:9px 12px}#output{display:grid;gap:13px;min-width:0;overflow-wrap:anywhere}.summary-panel{position:sticky;top:24px}.summary-panel .tag{justify-self:start}.total{font-size:clamp(22px,2vw,31px);font-weight:750;line-height:1.18;letter-spacing:-.02em;overflow-wrap:anywhere}.metric-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.metric{background:#edf2eb;padding:10px;border-radius:8px;min-width:0}.metric strong{font-size:19px;display:block;overflow-wrap:anywhere}.metric span{font-size:12px;color:var(--muted)}.breakdown{list-style:none;margin:0;padding:0;border-top:1px solid var(--line);display:grid}.breakdown li{display:grid;grid-template-columns:minmax(0,1fr) minmax(70px,auto);gap:8px;align-items:start;padding:10px 0;border-bottom:1px solid var(--line);font-size:13px}.breakdown span,.breakdown strong{overflow-wrap:anywhere;min-width:0}.breakdown strong{text-align:right}.breakdown small{display:block;color:var(--muted);font-size:11px}.receipt{border-top:1px solid var(--line);padding-top:10px;display:grid;gap:6px;font-size:13px;color:var(--muted)}.notice{padding:12px;background:#f8f1df;border:1px solid #c9b887;border-radius:8px;font-size:13px;line-height:1.45}.submit-row{display:flex;align-items:center;justify-content:space-between;gap:13px;flex-wrap:wrap}.submit-row .hint{max-width:26ch}.submit-row button{flex:none}.step-link{color:var(--accent);font-weight:650;text-decoration:underline;text-underline-offset:2px}.error-list{color:var(--error);padding-left:20px;margin:8px 0}.footer-note{font-size:12px;color:var(--muted)}
@media(max-width:1100px){.shell{grid-template-columns:208px minmax(0,1fr)}.fields.three{grid-template-columns:repeat(2,minmax(0,1fr))}.form-layout{grid-template-columns:minmax(0,1fr)}.overview{grid-row:2}.summary-panel{position:static}.editor{grid-row:1}.metric-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.breakdown li{grid-template-columns:minmax(0,1fr) minmax(90px,auto)}}
@media(max-width:720px){.shell{display:block}.rail{position:static;min-height:0;padding:12px 14px;gap:7px}.brand{font-size:15px;gap:8px}.brand img{width:32px;height:32px}.brand small{font-size:10px}.rail ul{display:flex;gap:4px}.rail nav a{font-size:13px;padding:10px 9px}.rail .account{position:absolute;top:17px;right:14px;font-size:12px;max-width:104px;text-align:right}.top{gap:5px;display:block;margin-bottom:14px}.top h1{margin-top:3px}.top p{font-size:14px}.top .tag{margin-top:8px}main{padding:20px 14px 40px}.workspace{grid-template-columns:minmax(0,1fr);gap:8px}.workspace .secondary{justify-self:start}.form-layout,.editor,.overview{gap:12px}.panel{padding:15px}.panel h2,#rates legend{font-size:18px}.summary-panel{padding:15px}.field:has(input[type=datetime-local]){grid-column:1/-1}.field span{font-size:12px}.field small{font-size:11px}.fields,.fields.three{gap:10px}#events fieldset{padding:10px}.submit-row{display:grid;grid-template-columns:1fr}.submit-row .hint{max-width:none}.event-footer .hint{max-width:100%}}
@media(max-width:380px){.fields,.fields.three{grid-template-columns:minmax(0,1fr)}.top h1{font-size:27px}.rail .account{max-width:80px;font-size:11px}.rail nav a{font-size:12px;padding-inline:7px}.panel{padding:12px}.workspace label span{font-size:13px}.breakdown li{grid-template-columns:minmax(0,1fr) minmax(62px,auto)}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;animation:none!important;transition:none!important}}
`;

function engineeringPilotReferenceText(draft) {
  const { quantities } = projectPilotDraft(draft);
  const byUnit = Object.fromEntries(quantities.map(row => [row.unit, row]));
  return "Engineering pilot draft reference (not actual configured allowance): " +
    byUnit.days.value + " days · " + byUnit.bytes.display + " (decimal storage) · " +
    byUnit.photos.value + " photos · " + byUnit.seats.value + (byUnit.seats.value === 1 ? " seat · " : " seats · ") +
    byUnit.projects.value + (byUnit.projects.value === 1 ? " project. " : " projects. ") +
    "Current trial configuration, measured usage, exhaustion and expiry are not available in this planner. " +
    "Event count does not determine seats or projects; this draft does not activate access.";
}

function page(path) {
  const types={"/desk/costing/":"text/html","/desk/costing/app.js":"text/javascript","/desk/costing/style.css":"text/css"};
  if(!Object.hasOwn(types,path))return null;
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Event costing · Shubhavele</title><link rel="stylesheet" href="/desk/costing/style.css"></head>
  <body><a class="skip" href="#studio-main">Skip to workspace</a><div class="shell"><aside class="rail">
  <a class="brand" href="/desk/"><img src="/brand/brand-symbol.webp" width="39" height="39" alt=""><span>Shubhavele<small>Photo Studio</small></span></a>
  <nav aria-label="Studio modules"><ul><li><a href="/desk/">Gallery desk</a></li><li><a href="/desk/costing/" aria-current="page">Event costing</a></li></ul></nav><a class="account" href="/app/">My Shubhavele account</a></aside>
  <main id="studio-main" tabindex="-1"><header class="top"><div><div class="eyebrow">Studio · operations</div><h1>Event costing</h1><p>Estimate storage, delivery, processing and support costs across your upcoming events before committing to any service.</p></div><span class="tag">Private planning</span></header>
  <div class="status-box" id="status-box"><p id="status" role="status" aria-live="polite">Checking workspace access…</p><button class="secondary" id="refresh" type="button" hidden>Refresh access</button><div class="actions" id="access-actions" hidden><button id="retry" class="secondary" type="button">Refresh access</button><a id="signin" class="secondary" href="/app/?entry=studio" hidden>Sign in to your account</a></div></div>
  <form id="planner" hidden autocomplete="off"><div class="workspace"><div><label class="field" for="workspace"><span>Workspace</span><select id="workspace" required></select></label><p id="workspace-name" class="hint" hidden></p><p class="hint">Only active Studio owner workspaces are available.</p></div></div>
  <div class="form-layout" id="planning-inputs" hidden><div class="editor">
  <section class="panel" aria-labelledby="events-title"><div class="section-head"><div><h2 id="events-title" tabindex="-1">1. Plan your events</h2><p>Enter additional usage after any allocated allowance. Use UTC for all dates and times.</p></div><span id="event-count" class="count"></span></div><p class="hint" id="pilot-draft-reference">${engineeringPilotReferenceText(ownerPilotDraft)}</p><p class="hint" id="event-cost-basis">Storage uses decimal GB (1 GB = 1,000,000,000 bytes). Choose whole months or days; days use a 30-day planning month approximation, not calendar-month billing. Enter an amount in the chosen unit; switching clears that amount rather than converting it. The 7-day engineering pilot remains a separate draft, not an actual allowance. Estimates cover only entered usage and dated rates.</p><div id="events"></div><div class="event-footer"><button class="secondary" id="add" type="button">Add event</button><p class="hint">Up to 20 events. Overlapping times determine peak gateway slots.</p></div></section>
  <section class="panel" aria-labelledby="rates-legend"><fieldset id="rates"><legend id="rates-legend">2. Enter a dated rate sheet</legend><p class="hint">No prices or free allowances are assumed. Copy your reviewed rates and explicitly enter zero for any zero-cost item.</p><div class="fields" id="rate-meta"></div>
  <div class="rate-mode"><span id="mode-description">Rates in millionths of a currency unit</span><button class="secondary" id="mode" type="button">Enter currency units instead</button></div><p class="hint" id="mode-help">1 currency unit = 1,000,000 millionths. For example, a rate of 0.01 currency units is 10,000 millionths. These are unit conversions, not proposed prices.</p><div id="rate-groups"></div></fieldset></section>
  <section class="panel submit-row"><p class="hint">Confirm every input before calculating. Nothing is saved or purchased.</p><button id="calculate" class="primary" type="submit">Calculate estimate</button></section>
  </div><aside class="overview"><section class="panel summary-panel" aria-labelledby="summary-heading"><div class="section-head"><h2 id="summary-heading" tabindex="-1">Estimate summary</h2><span class="tag">No spend authorized</span></div><div id="output" aria-live="polite"><p class="hint">Enter events and a currently valid rate sheet. The server calculates the total and peak gateway demand.</p></div><p class="footer-note">Planning only. This is neither an invoice nor a commitment to a supplier.</p></section></aside></div></form>
  <noscript><div class="panel">JavaScript is required to calculate an estimate. <a href="/desk/">Return to the gallery desk.</a></div></noscript></main></div><script src="/desk/costing/app.js"></script></body></html>`;
  const body=path.endsWith(".css")?css:path.endsWith(".js")?"("+client.toString()+")("+JSON.stringify(eventFields)+","+JSON.stringify(rateFields)+")":html;
  return new Response(body,{headers:{
    "content-type":types[path]+"; charset=utf-8",
    "cache-control":"private, no-store",
    "referrer-policy":"no-referrer",
    "x-content-type-options":"nosniff",
    "x-robots-tag":"noindex, nofollow",
    "content-security-policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"
  }});
}
export const costingPilot={api,page};

function client(eventFields,rateFields){
  const $=id=>document.getElementById(id),form=$("planner"),rates=$("rates"),events=$("events"),workspace=$("workspace"),output=$("output");
  const statusBox=$("status-box"),status=$("status"),calc=$("calculate"),retry=$("retry"),refresh=$("refresh");
  const eventGroups=[["Event timing and coverage",["start","end","photos","months"]],["Storage and delivery",["originalBytes","derivedBytes","downloadBytes","writes","reads","extraGBMonth"]],["Processing and support",["processingMinutes","inferences","supportMinutes"]]];
  const rateGroups=[["Storage and transfer",["originalGBMonth","derivedGBMonth","downloadGB","extraGBMonth","writes","reads"]],["Processing, support and gateway",["processingMinutes","inferences","supportMinutes","gatewaySlots"]]];
  const metaFields=[["currency","Currency code","text"],["source","Rate sheet reference","text"],["overage","Overage treatment","text"],["validFrom","Valid from (UTC)","datetime-local"],["validUntil","Valid until (UTC)","datetime-local"]];
  const max=Number.MAX_SAFE_INTEGER;
  let actor=null,selected=null,unitMode="micros",sequence=0,accessSequence=0,busy=false,formDirty=false,fieldId=0,expiryTimer;
  function el(parent,tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;parent.append(node);return node;}
  function renderWorkspaceName(){
    const name=!form.hidden&&workspace.value?workspace.selectedOptions[0]?.textContent:"";
    const label=$("workspace-name");label.hidden=!name;label.textContent=name?"Selected workspace: "+name:"";
  }
  function say(message,tone="ready"){if(status.textContent!==message)status.textContent=message;statusBox.dataset.tone=tone;}
  function empty(message){clearTimeout(expiryTimer);output.replaceChildren();el(output,"p",message,"hint");}
  function release(){busy=false;calc.disabled=false;calc.textContent="Calculate estimate";form.removeAttribute("aria-busy");}
  function invalidate(message="Inputs changed. Calculate again for the current estimate."){
    sequence++;release();empty(message);
  }
  function field(parent,name,label,type,{wide=false,min=0,help=false}={}){
    const wrapper=el(parent,"label",undefined,"field"+(wide?" wide":""));const caption=el(wrapper,"span",label);caption.id="cost-label-"+(++fieldId);
    const input=el(wrapper,"input");input.setAttribute("aria-labelledby",caption.id);input.name=name;input.type=type;input.required=true;input.autocomplete="off";
    if(type==="number"){input.min=String(min);input.max=String(max);input.step="1";input.inputMode="numeric";}
    if(name==="currency"){input.maxLength=3;input.pattern="[A-Z]{3}";input.placeholder="e.g. INR";}
    if(["source","overage"].includes(name))input.maxLength=300;
    if(help){const hint=el(wrapper,"small","—");hint.dataset.equivalent=name;hint.id="rate-help-"+name;input.setAttribute("aria-describedby",hint.id);}
    return input;
  }
  for(const [name,label,type] of metaFields)field($("rate-meta"),name,label,type,{wide:["source","overage"].includes(name)});
  const rateInputs=new Map();
  for(const [title,keys] of rateGroups){el($("rate-groups"),"h3",title,"group-title");const grid=el($("rate-groups"),"div",undefined,"fields three");
    for(const key of keys)rateInputs.set(key,field(grid,key,rateFields[key],"number",{help:true}));
  }
  function toMicros(value,mode=unitMode){
    if(value===""||value.length>24)return null;
    // Decimal conversion is exact and refuses anything outside the API's safe integer scope.
    const match=mode==="micros"?/^(\d+)$/.exec(value):/^(\d+)(?:\.(\d{1,6}))?$/.exec(value);
    if(!match)return null;
    const n=mode==="micros"?BigInt(match[1]):BigInt(match[1])*1000000n+BigInt((match[2]||"").padEnd(6,"0"));
    return n<=BigInt(max)?Number(n):null;
  }
  function decimal(micros){const amount=BigInt(micros);return amount/1000000n+"."+String(amount%1000000n).padStart(6,"0");}
  function updateEquivalents(){
    const currency=rates.elements?.currency?.value||rates.querySelector("[name=currency]").value||"currency units";
    for(const [key,input] of rateInputs){const amount=toMicros(input.value);const hint=$("rate-help-"+key);
      hint.textContent=amount===null?((input.validity?.badInput||input.value)?"Enter a valid nonnegative rate.":"—"):(unitMode==="micros"?currency+" "+decimal(amount):String(amount)+" millionths");
    }
  }
  function applyMode(next){
    unitMode=next;const normal=next==="currency";
    for(const input of rateInputs.values()){input.step=normal?"0.000001":"1";input.max=normal?"9007199254.740991":String(max);input.inputMode=normal?"decimal":"numeric";}
    $("mode-description").textContent=normal?"Rates in ordinary currency units":"Rates in millionths of a currency unit";
    $("mode").textContent=normal?"Enter millionths instead":"Enter currency units instead";
    $("mode-help").textContent=normal?"Enter prices with up to six decimal places. For example, 0.01 currency units equals 10,000 millionths. These are unit conversions, not proposed prices.":"1 currency unit = 1,000,000 millionths. For example, a rate of 0.01 currency units is 10,000 millionths. These are unit conversions, not proposed prices.";
    updateEquivalents();
  }
  $("mode").onclick=()=>{
    const next=unitMode==="micros"?"currency":"micros",values=[];
    for(const input of rateInputs.values()){const amount=toMicros(input.value);if(input.validity?.badInput||(input.value&&amount===null)){say("Correct the invalid rate before switching units.","error");input.focus();return;}values.push([input,amount]);}
    applyMode(next);
    for(const [input,amount] of values)input.value=amount===null?"":next==="currency"?decimal(amount):String(amount);
    updateEquivalents();invalidate();say("Rate entry units changed. Amounts are preserved.");
  };
  function refreshEvents(){
    const all=[...events.children];$("event-count").textContent=all.length+" / 20";
    $("add").disabled=all.length>=20;
    for(const [i,block] of all.entries()){block.querySelector("legend").textContent="Event "+(i+1);const remove=block.querySelector("button");remove.disabled=all.length===1;remove.setAttribute("aria-label","Remove event "+(i+1));}
  }
  function retentionField(parent){
    const label=el(parent,"label",undefined,"field");el(label,"span","Retention unit");
    const select=el(label,"select");select.setAttribute("aria-describedby","event-cost-basis");
    const month=el(select,"option","Whole months");month.value="months";
    const day=el(select,"option","Days (30-day planning month)");day.value="retentionDays";
    select.value="months";
    const input=field(parent,"months",eventFields.months,"number",{min:1});
    input.setAttribute("aria-describedby","event-cost-basis");
    const caption=input.parentElement.querySelector("span");
    select.onchange=()=>{
      if(!["months","retentionDays"].includes(select.value)||select.value===input.name)return;
      input.name=select.value;caption.textContent=eventFields[input.name];
      input.value="";input.removeAttribute("aria-invalid");
      formDirty=true;invalidate("Retention unit changed. Enter the amount in the chosen unit and calculate again.");
      say("Retention unit changed. Enter the amount in the chosen unit.");input.focus();
    };
    return input;
  }
  function addEvent(focus=false){
    if(events.children.length>=20)return;
    const block=el(events,"fieldset");el(block,"legend","Event");
    for(const [title,keys] of eventGroups){el(block,"h3",title,"group-title");const grid=el(block,"div",undefined,"fields");
      for(const key of keys){if(key==="months")retentionField(grid);else field(grid,key,eventFields[key],["start","end"].includes(key)?"datetime-local":"number",{min:["photos","originalBytes"].includes(key)?1:0});}
    }
    const footer=el(block,"div",undefined,"event-actions"),remove=el(footer,"button","Remove event","secondary");
    remove.type="button";remove.onclick=()=>{if(events.children.length<=1)return;if([...block.querySelectorAll("input")].some(f=>f.value)&&!window.confirm("Remove this event and its entered values?"))return;block.remove();refreshEvents();formDirty=true;invalidate();$("add").focus();};
    refreshEvents();if(focus){formDirty=true;invalidate();block.querySelector("input").focus();}
  }
  function resetDraft(){
    form.reset();for(const input of rateInputs.values())input.removeAttribute("aria-invalid");events.replaceChildren();applyMode("micros");addEvent();formDirty=false;invalidate("Enter events and a currently valid rate sheet. The server calculates the total and peak gateway demand.");
  }
  function read(block){
    const result={};for(const input of block.querySelectorAll("input"))result[input.name]=input.type==="number"?input.valueAsNumber:input.type==="datetime-local"?Date.parse(input.value+"Z"):input.value.trim();
    return result;
  }
  function error(message,code){const e=Error(message);e.status=code;return e;}
  async function json(path,body,subject=actor){
    const headers={Accept:"application/json"};if(subject)headers["x-studio-context"]=subject;
    if(body)headers["content-type"]="application/json";
    // Bound only the existing read requests, including JSON body consumption.
    // Estimate POST semantics and its separately verified result stay unchanged.
    const readDeadline=body?null:new AbortController();
    const timer=readDeadline?setTimeout(()=>readDeadline.abort(),10000):null;
    try{
      const response=await fetch(path,{credentials:"same-origin",cache:"no-store",redirect:"error",headers,method:body?"POST":"GET",...(body?{body:JSON.stringify(body)}:{}),...(readDeadline?{signal:readDeadline.signal}:{})});
      const result=await response.json().catch(()=>null);
      if(!response.ok)throw error(typeof result?.error==="string"?result.error:"Request unavailable.",response.status);
      if(!result||typeof result!=="object")throw error("Response could not be verified.");
      return result;
    }finally{if(timer!==null)clearTimeout(timer);}
  }
  function lock({message,signIn=false,clear=true}){
    accessSequence++;sequence++;release();form.hidden=true;workspace.replaceChildren();renderWorkspaceName();
    if(clear){actor=null;selected=null;resetDraft();}else empty("Check access before calculating again.");
    $("access-actions").hidden=false;$("signin").hidden=!signIn;retry.disabled=false;refresh.disabled=false;refresh.hidden=true;say(message,"error");
  }
  // Planning disclosure only: a chosen retention term projected from the
  // entered event end, not a storage-start or supplier billing commitment.
  function retentionValidity(event,validUntil){
    const hasMonths=Object.hasOwn(event,"months"),hasDays=Object.hasOwn(event,"retentionDays");
    const amount=hasMonths?event.months:event.retentionDays;
    const validDate=value=>Number.isSafeInteger(value)&&value>0&&value<=8640000000000000;
    if(hasMonths===hasDays||!Number.isSafeInteger(amount)||amount<=0||
       !validDate(event.end)||!validDate(validUntil))return "unknown";
    const days=BigInt(amount)*(hasMonths?30n:1n);
    const horizon=BigInt(event.end)+days*86400000n;
    if(horizon>8640000000000000n)return "unknown";
    return horizon>=BigInt(validUntil)?"recheck":"covered";
  }
  function render(result){
    // Display-only explanation of the server's half-open concurrent slots.
    // Input ordinals identify worksheet rows, not persisted booking IDs.
    function peakWindowDetails(inputEvents,reportedPeak){
      const validTime=value=>Number.isSafeInteger(value)&&value>0&&value<=8640000000000000;
      if(!Array.isArray(inputEvents)||!inputEvents.length||inputEvents.length>20||
         !Number.isSafeInteger(reportedPeak)||reportedPeak<1||reportedPeak>inputEvents.length||
         inputEvents.some(event=>!event||!validTime(event.start)||!validTime(event.end)||event.end<=event.start))return null;
      const boundaries=[...new Set(inputEvents.flatMap(event=>[event.start,event.end]))].sort((a,b)=>a-b);
      let peak=0,windows=[];
      for(let i=0;i+1<boundaries.length;i++){
        const start=boundaries[i],end=boundaries[i+1];
        const ordinals=inputEvents.flatMap((event,index)=>event.start<=start&&start<event.end?[index+1]:[]);
        if(ordinals.length<peak||!ordinals.length)continue;
        if(ordinals.length>peak){peak=ordinals.length;windows=[];}
        windows.push({start,end,ordinals});
      }
      return peak===reportedPeak?windows:null;
    }
    if(!Number.isSafeInteger(result.validFrom)||!Number.isSafeInteger(result.validUntil)||result.validFrom>Date.now()||result.validUntil<=Date.now()||typeof result.source!=="string"||typeof result.overage!=="string"||result.spendAuthorized!==false||!Number.isSafeInteger(result.totalMicros)||result.totalMicros<0||!Number.isSafeInteger(result.units?.gatewaySlots)||!/^[A-Z]{3}$/.test(result.currency)||!result.costs||!result.units||Object.keys(rateFields).some(key=>!Number.isSafeInteger(result.costs[key])||result.costs[key]<0||!Number.isFinite(result.units[key])||result.units[key]<0))throw Error("Estimate response could not be verified.");
    // The displayed breakdown must reconcile exactly to the server total.
    // Individual validated safe integer amounts may overflow when summed.
    const reconciledTotal=Object.keys(rateFields).reduce((sum,key)=>sum+BigInt(result.costs[key]),0n);
    if(reconciledTotal!==BigInt(result.totalMicros))throw Error("Estimate response could not be verified.");
    empty("");output.replaceChildren();el(output,"p","Server-calculated planning estimate","eyebrow");
    const total=el(output,"h3","Estimated total "+result.currency+" "+decimal(result.totalMicros),"total");total.tabIndex=-1;
    const grid=el(output,"div",undefined,"metric-grid");
    for(const [value,label] of [[events.children.length,"Events"],[result.units.gatewaySlots,"simultaneous gateway slots"]]){
      const metric=el(grid,"div",undefined,"metric");el(metric,"strong",String(value));el(metric,"span",label);
      metric.setAttribute("aria-label",value+" "+label);
    }
    // Retain the exact accessible result phrase used by existing desk workflows.
    el(output,"p",result.units.gatewaySlots+" simultaneous gateway slots","hint");
    const peakWindows=peakWindowDetails([...events.children].map(read),result.units.gatewaySlots);
    if(peakWindows){
      el(output,"h3","Peak gateway planning windows (UTC)");
      const peaks=el(output,"ul");
      for(const window of peakWindows)el(peaks,"li",new Date(window.start).toISOString()+" until "+new Date(window.end).toISOString()+" (end not included): "+window.ordinals.map(index=>"Event "+index).join(", "));
      el(output,"p","Planning windows only, from the current input event order. This is not actual booking demand, a reservation, or per-event cost allocation.","hint");
    }else el(output,"p","Peak window details unavailable for this estimate.","hint");
    const jump=el(output,"a","Edit event inputs","step-link");jump.href="#events-title";
    el(output,"h3","Cost breakdown");
    const list=el(output,"ul",undefined,"breakdown");
    for(const [key,title] of Object.entries(rateFields)){
      const row=el(list,"li"),name=el(row,"span",title),units=result.units[key];
      el(name,"small","Estimated units: "+String(units));
      el(row,"strong",result.currency+" "+decimal(result.costs[key]));
    }
    const receipt=el(output,"div",undefined,"receipt");
    el(receipt,"p","Rate sheet: "+result.source);el(receipt,"p","Overage: "+result.overage);
    el(receipt,"p","Valid from "+new Date(result.validFrom).toISOString());
    el(receipt,"p","Valid until "+new Date(result.validUntil).toISOString());
    if([...events.querySelectorAll("[name=end]")].some(input=>Date.parse(input.value+"Z")>result.validUntil))el(output,"p","One or more event windows extend beyond rate validity. Recheck the rate sheet before those events; this estimate is not a future price guarantee.","notice");
    const retentionChecks=[...events.children].map(block=>retentionValidity(read(block),result.validUntil));
    if(retentionChecks.includes("recheck"))el(output,"p","Illustrative post-event planning retention horizon reaches or extends beyond rate validity. Recheck rates for retained storage using the chosen days or 30-day planning months. This horizon is not an actual storage start, renewal or charge date.","notice");
    if(retentionChecks.includes("unknown"))el(output,"p","Illustrative post-event planning retention horizon could not be represented. Recheck rates and retention dates before relying on this estimate.","notice");
    // Do not leave an expired estimate displayed if the planner stays open.
    const verifyTime=()=>{
      const remaining=result.validUntil-Date.now();
      if(remaining<=0){invalidate("The rate sheet has expired. Enter a current rate sheet before recalculating.");say("Rate sheet expired. Calculate with updated rates.","error");return;}
      expiryTimer=setTimeout(verifyTime,Math.min(remaining,2147483647));
    };verifyTime();
    total.focus();
  }
  $("add").onclick=()=>addEvent(true);
  form.addEventListener("input",event=>{if(event.target===workspace)return;formDirty=true;if(event.target.matches("input"))event.target.removeAttribute("aria-invalid");updateEquivalents();invalidate();say("Inputs changed. Calculate estimate when ready.");});
  workspace.addEventListener("change",()=>{
    if(workspace.value===selected)return;
    if(formDirty&&!window.confirm("Change workspace? Your unsaved planning inputs will be cleared.")){workspace.value=selected||"";renderWorkspaceName();return;}
    selected=workspace.value||null;resetDraft();workspace.value=selected||"";renderWorkspaceName();$("planning-inputs").hidden=!selected;say(selected?"Workspace selected. Enter planning inputs.":"Choose a workspace to plan event costs.");
    $("calculate").disabled=!selected;
  });
  form.addEventListener("submit",async event=>{
    event.preventDefault();if(busy||!actor||!selected||workspace.value!==selected)return;
    const values=read(rates),micros={};
    for(const [key,input] of rateInputs){const amount=toMicros(input.value);if(amount===null){input.setAttribute("aria-invalid","true");say("Enter a valid rate for "+rateFields[key]+".","error");input.focus();return;}input.removeAttribute("aria-invalid");micros[key]=amount;}
    const payload={events:[...events.children].map(read),rate:{currency:values.currency,source:values.source,overage:values.overage,validFrom:values.validFrom,validUntil:values.validUntil,micros}};
    for(const block of events.children){
      const start=block.querySelector("[name=start]"),end=block.querySelector("[name=end]");
      if(Date.parse(end.value+"Z")<=Date.parse(start.value+"Z")){invalidate("Estimate not calculated.");say("Each event must end after it starts.","error");end.focus();return;}
    }
    invalidate("Calculating with the current rate sheet…");const ticket=sequence,subject=actor,scope=selected;busy=true;calc.disabled=true;calc.textContent="Calculating…";form.setAttribute("aria-busy","true");say("Calculating…");
    try{
      const result=await json("/api/costing/"+encodeURIComponent(scope),payload,subject);
      if(ticket!==sequence||subject!==actor||scope!==selected)return;
      // The estimate must describe the exact rate context submitted for this calculation.
      if(["currency","source","overage","validFrom","validUntil"].some(key=>result?.[key]!==payload.rate[key]))
        throw Error("Estimate response could not be verified.");
      render(result);say("Planning estimate only. No spend authorized.");
    }catch(e){
      if(ticket!==sequence||subject!==actor||scope!==selected)return;
      if([401,403,404].includes(e.status)){lock({message:e.status===401?"Sign in before opening event costing.":e.status===404?"Workspace access is no longer available. Refresh access.":"Your account changed. Refresh access.",signIn:e.status===401});return;}
      empty("Estimate not available. Your inputs are retained.");
      say(e.status===400?(e.message+" Your inputs are retained."): "Could not calculate. Check the connection and calculate again; your inputs are retained.","error");
    }finally{if(ticket===sequence)release();}
  });
  async function open(){
    const ticket=++accessSequence,oldActor=actor,oldSelected=selected;sequence++;release();form.hidden=true;renderWorkspaceName();empty("Checking access before calculating…");
    retry.disabled=true;refresh.disabled=true;refresh.hidden=true;$("access-actions").hidden=true;$("signin").hidden=true;say("Checking workspace access…");
    try{
      const session=await json("/api/session",null,null);
      if(ticket!==accessSequence)return;
      if(typeof session.subject!=="string"||!session.subject)throw Error("Account response could not be verified.");
      const subject=encodeURIComponent(session.subject),studios=await json("/api/costing",null,subject);
      if(ticket!==accessSequence)return;
      if(!Array.isArray(studios)||studios.some(s=>typeof s?.id!=="string"||typeof s?.name!=="string"))throw Error("Workspace response could not be verified.");
      if(!studios.length){lock({message:"Event costing requires an active Studio owner workspace. Ask the studio owner or open your account."});return;}
      const same=oldActor===subject&&studios.some(s=>s.id===oldSelected);
      actor=subject;workspace.replaceChildren(new Option("Choose a workspace",""),...studios.map(s=>new Option(s.name,s.id)));
      selected=same?oldSelected:studios.length===1?studios[0].id:null;
      if(!same)resetDraft();
      workspace.value=selected||"";$("planning-inputs").hidden=!selected;
      form.hidden=false;renderWorkspaceName();refresh.disabled=false;refresh.hidden=false;form.removeAttribute("aria-busy");
      calc.disabled=!selected;
      say(selected?"Workspace access verified. Enter planning inputs.":"Choose a workspace to plan event costs.");
      if(same&&formDirty)empty("Your planning inputs are retained. Calculate again to confirm a current estimate.");
    }catch(e){
      if(ticket!==accessSequence)return;
      const denied=[401,403,404].includes(e.status);
      lock({message:denied?(e.status===401?"Sign in with your verified Studio owner account.":"Studio owner access could not be verified."):"Could not check workspace access. Reconnect and refresh access.",signIn:e.status===401,clear:denied});
    }
  }
  retry.onclick=open;refresh.onclick=open;
  window.addEventListener("pagehide",()=>{accessSequence++;sequence++;form.hidden=true;workspace.replaceChildren();renderWorkspaceName();actor=null;selected=null;resetDraft();});
  window.addEventListener("pageshow",open);
  // Retain draft during an ordinary network failure. On a return from another tab,
  // check the server identity and discard data if the owner/workspace changed.
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&!form.hidden)open();});
}
