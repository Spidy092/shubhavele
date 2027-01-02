import {BRIEF_FIELDS,recordReceivedBrief,decideReceivedBrief,init,projects,clients,getActive,setActive,fresh,stages,DEMO,createProject,updateProject,updateClient,removeProject,removeClient,makeContext,PROJECTS_STORAGE_KEY,CLIENTS_STORAGE_KEY} from './store.js';
const $=(s,root=document)=>root.querySelector(s),main=$('#studio-main'),pick=$('#sk-project-select'),dialog=$('#sk-dialog'),notice=$('#sk-notice');
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const lines={overview:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',gallery:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 17 5-5 3 3 3-4 5 6"/>',album:'<path d="M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1Zm0 0v15"/>',invites:'<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',projects:'<path d="M3 8V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11H3Z"/>',clients:'<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v5m10-5v5M3 11h18"/>',pin:'<path d="M12 21s7-7.6 7-12a7 7 0 0 0-14 0c0 4.4 7 12 7 12Z"/><circle cx="12" cy="9" r="2.4"/>',arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',plus:'<path d="M12 5v14M5 12h14"/>',edit:'<path d="m5 16-1 4 4-1L20 7l-3-3Zm9-9 3 3"/>',back:'<path d="M20 12H5m6-6-6 6 6 6"/>'};
const icon=(n,size=18)=>'<svg aria-hidden="true" class="sk-ico" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+(lines[n]||'')+'</svg>';
document.querySelectorAll('[data-nav]').forEach(a=>a.insertAdjacentHTML('afterbegin',icon(a.dataset.nav)));
const labels={overview:'Overview',gallery:'Gallery',album:'Album',invites:'Invitations',projects:'Projects',clients:'Clients'};
const formatDate=x=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(x||''))return 'Date not set';const d=new Date(x+'T12:00:00');return Number.isNaN(+d)?'Date not set':d.toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'})};
function announce(msg){notice.textContent=String(msg);clearTimeout(announce.timer);announce.timer=setTimeout(()=>notice.textContent='',5000)}
const stageOf=p=>p.stage||'Planning';
function stageLabel(p){return '<span class="sk-tag">'+e(stageOf(p))+'</span>'}
// Keep this worktable's client context across reloads, even if another tab
// opens a different project. The shared active ID remains a new-tab default.
const tabProjectKey='shubhavele.photo.desk.v1:tab-project';
let tabProject=null;
try{tabProject=sessionStorage.getItem(tabProjectKey)}catch{/* Current page still pins its project in memory. */}
function pinProject(id){tabProject=id;try{sessionStorage.setItem(tabProjectKey,id)}catch{/* No tab persistence in this browser. */}}
function project(list){
 if(tabProject!==null)return list.find(p=>p.id===tabProject)||null;
 const initial=list.find(p=>p.id===getActive())||list[0]||null;
 if(initial)pinProject(initial.id);
 return initial;
}
let cleanup=null,sequence=0,route='',refreshProjectQueue=null,projectQueuePending=false,projectFormIntent=0,dialogGeneration=0,clientQueuePending=false,briefRefreshProject=null;
const mayLeave=destination=>typeof cleanup?.mayLeave!=='function'||cleanup.mayLeave(destination);
function openRoute(tab,scroll=true){
 // The caller already checked the mounted component. Push once; don't
 // trigger a second hashchange confirmation after a project selection.
 if(location.hash!=='#'+tab)history.pushState(history.state,'','#'+tab);
 draw();if(scroll){main.focus({preventScroll:true});window.scrollTo(0,0);}
}
function choose(id,tab='overview'){
 const next=projects().find(p=>p.id===id);if(!next)return;
 const guarded=typeof cleanup?.mayLeave==='function';
 if(guarded&&tabProject===id&&route===tab)return;
 if(!mayLeave(tabProject===id?'the '+labels[tab].toLowerCase()+' desk':'the other project')){
  pick.value=tabProject||'';return;
 }
 const routeChanged=location.hash!=='#'+tab;
 setActive(id);pinProject(id);
 if(guarded)openRoute(tab,routeChanged);
 else if(!routeChanged)draw();else location.hash=tab;
}
const formField=(label,name,value='',attr='',wide=false,type='text')=>'<label class="'+(wide?'wide':'')+'">'+label+'<input type="'+type+'" name="'+name+'" value="'+e(value)+'" '+attr+'></label>';
dialog.addEventListener('close',()=>{
 if(dialog.open)return;
 dialog.replaceChildren();
 if(projectQueuePending){projectQueuePending=false;refreshProjectQueue?.();}
 if(clientQueuePending){clientQueuePending=false;if(route==='clients')draw();}
 if(route==='overview'&&briefRefreshProject!==null){const id=briefRefreshProject;briefRefreshProject=null;if(tabProject===id)draw();}
});
function getDialog(title,fields,saveLabel,handle,danger=false){
 const generation=++dialogGeneration,view=sequence;
 if(dialog.open)dialog.close();dialog.innerHTML='<form><p class="sk-eyebrow">Photo Studio</p><h2 id="sk-dialog-title">'+e(title)+'</h2><fieldset>'+fields+'</fieldset><p role="alert" class="sk-error"></p><div class="sk-form-end"><button type="button" class="secondary" data-cancel>Cancel</button><button type="submit" class="'+(danger?'danger':'')+'">'+e(saveLabel)+'</button></div></form>';
 const f=$('form',dialog);
 const currentDialog=()=>dialog.open&&dialogGeneration===generation&&$('form',dialog)===f;
 const currentView=()=>currentDialog()&&sequence===view;
 $('[data-cancel]',dialog).onclick=()=>dialog.close();f.onsubmit=async ev=>{ev.preventDefault();if(!f.reportValidity())return;const vals=Object.fromEntries(new FormData(f));Object.keys(vals).forEach(k=>vals[k]=String(vals[k]).trim());const submit=$('[type=submit]',f);submit.disabled=true;$('.sk-error',f).textContent='';try{await handle(vals,currentView);if(currentDialog())dialog.close()}catch(err){$('.sk-error',f).textContent=err.message||'The change was not saved.'}finally{submit.disabled=false}};dialog.showModal();return f;
}
async function projectForm(p){
 const intent=++projectFormIntent,view=sequence,opening=dialogGeneration;
 const current=()=>intent===projectFormIntent&&view===sequence&&opening===dialogGeneration;
 let proofs=[];
 if(p){
  const id=p.id;
  try{proofs=await makeContext(p,announce).listPhotos()}catch{if(current())announce('Proof covers are unavailable. Other project details can still be edited.')}
  if(!current())return;
  // A previously rendered row may still show older details. Reopen with the
  // current saved values and retain that exact baseline until Save.
  p=projects().find(item=>item.id===id);
  if(!p){announce('This project is no longer available.');return;}
 }
 const owners=clients();const v=p||{},formProjectId=p?.id||fresh('project');const form=getDialog(p?'Edit project':'New project','<div class="sk-fields">'+formField('Project title','title',v.title,'required maxlength="110" placeholder="e.g. Mira & Kiran"',true)+formField('Partner one','partnerOne',v.partnerOne,'maxlength="70"')+formField('Partner two','partnerTwo',v.partnerTwo,'maxlength="70"')+formField('Event date','date',v.date,'',false,'date')+'<label>Project stage<select name="stage">'+stages.map(s=>'<option '+(s===v.stage?'selected':'')+'>'+e(s)+'</option>').join('')+'</select></label>'+formField('Venue','venue',v.venue,'maxlength="180"',true)+'<label class="wide">Linked client<select name="clientId"><option value="">No client linked</option>'+owners.map(c=>'<option value="'+e(c.id)+'" '+(c.id===v.clientId?'selected':'')+'>'+e(c.name)+'</option>').join('')+'</select></label>'+(p?'<label class="wide">Project cover<select name="coverId"><option value="">Studio illustration (default)</option>'+proofs.map(row=>'<option value="'+e(row.id)+'" '+(row.id===v.coverId?'selected':'')+'>'+e(row.name)+'</option>').join('')+'</select></label>':'')+'</div>',p?'Save project':'Create project',async (vals,currentView)=>{if(!vals.title)throw Error('Enter a project title.');const u={...v,...vals,id:formProjectId};if(p)await updateProject(u,p);else await createProject(u);
  if(currentView()){choose(u.id);announce(p?'Project updated.':'Project created in this browser.')}
  else if(route==='projects'){if(dialog.open)projectQueuePending=true;else refreshProjectQueue?.();}
 });if(p)form.dataset.projectEdit=p.id}
function clientForm(c){
 if(c){
  c=clients().find(row=>row.id===c.id);
  if(!c){announce('This client is no longer available.');draw();return;}
 }
 const v=c||{},formClientId=v.id||fresh('client');getDialog(c?'Edit client':'New client','<div class="sk-fields">'+formField('Client name','name',v.name,'required maxlength="120"',true)+formField('Email (optional)','email',v.email,'maxlength="160"',false,'email')+formField('Phone (optional)','phone',v.phone,'maxlength="45"',false,'tel')+'<label class="wide">Studio note (optional)<textarea name="note" maxlength="500">'+e(v.note)+'</textarea></label></div>',c?'Save client':'Create client',async (vals,currentView)=>{if(!vals.name)throw Error('Enter a client name.');await updateClient({...v,...vals,id:formClientId},c);
  if(currentView()){draw();announce(c?'Client updated.':'Client created in this browser.')}
  else if(route==='clients'){if(dialog.open)clientQueuePending=true;else draw();}
  else if(route==='projects'){if(dialog.open)projectQueuePending=true;else refreshProjectQueue?.();}
 })}
function deleteRecord(kind,item){const isP=kind==='project';getDialog('Delete '+kind+'?', '<p><strong>'+e(item.title||item.name)+'</strong></p><p>'+(isP?'This permanently removes this project’s local proofs, album versions, saved cards and settings from this browser. Client contacts are kept.':'This removes this client contact from this browser. A client linked to a project must be unlinked first.')+'</p>', 'Delete '+kind,async (_,currentView)=>{if(isP)await removeProject(item.id);else await removeClient(item.id);
  if(currentView()){draw();announce('Deleted '+kind+'.');return;}
  if(isP){
   const ps=projects(),p=tabProject===null?null:ps.find(row=>row.id===tabProject)||null;
   if(item.id===tabProject&&!p&&route!=='projects'&&route!=='clients'){draw();announce('Deleted '+kind+'.');return;}
   syncProjectPicker(ps,p);
  }
  if(route==='clients'){if(dialog.open)clientQueuePending=true;else draw();}
  else if(isP&&route==='projects'){if(dialog.open)projectQueuePending=true;else refreshProjectQueue?.();}
 },true)}
function briefDesk(p){
 const actual=projects().find(row=>row.id===p.id);if(!actual){announce('This project is no longer available.');return;}
 const rev=(actual.briefRevisions||[]).find(r=>r.fields.some(f=>!f.decision));
 const back=currentView=>{
  if(currentView()){
   draw();announce('Brief saved on this browser. Nothing was published or sent.');
   const view=sequence,generation=dialogGeneration;
   requestAnimationFrame(()=>{
    if(!dialog.open&&sequence===view&&dialogGeneration===generation&&route==='overview'&&tabProject===actual.id)
     main.querySelector('[data-brief]')?.focus({preventScroll:true});
   });
  }else if(route==='overview'&&tabProject===actual.id){
   if(dialog.open)briefRefreshProject=actual.id;else draw();
  }else if(route==='projects'){
   if(dialog.open)projectQueuePending=true;else refreshProjectQueue?.();
  }
 };
 if(!rev){
  const fields=Object.entries(BRIEF_FIELDS).map(([k,label])=>formField(label,k,'','maxlength="'+({partnerOne:70,partnerTwo:70,date:10,venue:180}[k])+'"',k==='venue',k==='date'?'date':'text')).join('');
  getDialog('Record a received brief','<p>For this project only. Enter changes received by your team, not the existing details. Leave missing fields blank. Recording does not edit the project or verify who supplied the information.</p><div class="sk-fields">'+fields+'</div>','Save for review',async (vals,currentView)=>{await recordReceivedBrief(actual,vals);back(currentView)});return;
 }
 const fields=rev.fields.filter(f=>!f.decision).map(f=>'<label class="wide"><strong>'+e(BRIEF_FIELDS[f.key])+'</strong><small>When recorded: '+e(f.baseline||'Not set')+' · Now: '+e(actual[f.key]||'Not set')+' · Proposed: '+e(f.proposed)+'</small>'+(f.baseline!==(actual[f.key]||'')?'<small>Changed since the brief was opened. Compare before applying.</small>':'')+'<select name="'+e(f.key)+'"><option value="later">Decide later</option><option value="use">Use proposed</option><option value="keep">Keep current</option></select></label>').join('');
 getDialog('Review received details','<p>Local staff transcription, not verified client approval. Only fields you decide change. Nothing is published.</p><div class="sk-fields">'+fields+'</div>','Save decisions',async (vals,currentView)=>{await decideReceivedBrief(actual,rev.id,vals);back(currentView)});
}
function overview(p,ctx,ticket){
 const linked=clients().find(c=>c.id===p.clientId);
 main.innerHTML='<section class="sk-hero"><div class="sk-herocopy"><p class="sk-eyebrow">'+(p.id===DEMO?'Sample wedding project':'Wedding project')+'</p><h1>'+e(p.title)+'</h1><p class="sk-facts"><span>'+icon('calendar',15)+e(formatDate(p.date))+'</span><span>'+icon('pin',15)+e(p.venue||'Venue not set')+'</span></p>'+stageLabel(p)+'</div><div class="sk-art"><img src="./assets/proof-1.jpg" alt="Original illustration of a warm courtyard framed by palms"><span class="sk-artcap">Studio study &nbsp;01 / Mysuru courtyard</span></div></section>'+
 '<div class="sk-heading"><div><p class="sk-eyebrow">Project workflow</p><h2>On the worktable</h2></div><button type="button" class="sk-button secondary" data-edit>'+icon('edit',15)+'Edit project</button></div><div class="sk-tools">'+[['gallery','Proof gallery','Collect family favourites and approve the couple’s final picks.','Review proofs'],['album','Album spreads','Arrange approved photographs and review the exact print version.','Design album'],['invites','Invitation desk','Personalise a card, Save the Date or animated invitation.','Create invitation']].map(([url,title,sub,action])=>'<a class="sk-tool" href="#'+url+'"><span class="sk-chip">'+icon(url,20)+'</span><strong>'+title+'</strong><p>'+sub+'</p><span class="sk-toollink"><span>'+action+'</span>'+icon('arrow',16)+'</span></a>').join('')+
 '</div><section class="sk-info" aria-label="Project details"><div><div class="sk-eyebrow">Client contact</div><p>'+e(linked?.name||'Not linked')+'</p></div><div><div class="sk-eyebrow">Proof collection</div><p data-tally>Reading local gallery…</p></div><div><div class="sk-eyebrow">Workspace access</div><p>Local preview only</p></div></section>';
 const pending=(p.briefRevisions||[]).find(r=>r.fields.some(f=>!f.decision));
 const history=(p.briefRevisions||[]).map((r,i)=>'<details><summary>Brief '+(i+1)+' · '+(r.fields.some(f=>!f.decision)?'In review':'Reviewed')+'</summary><p>Recorded by local staff. Client identity is not verified.</p><ul>'+r.fields.map(f=>'<li>'+e(BRIEF_FIELDS[f.key])+': '+e(f.proposed)+' · '+(f.decision?(f.decision.action==='use'?'Used proposed':'Kept current')+' (was '+e(f.decision.previous||'not set')+')':'Awaiting review')+'</li>').join('')+'</ul></details>').join('');
 main.insertAdjacentHTML('beforeend','<section class="sk-heading sk-brief-history"><div><p class="sk-eyebrow">Private working notes</p><h2>Project brief</h2><p class="sk-copy">Record spelling, date or venue changes separately before editing this project. Saved on this browser only.</p>'+history+'</div><button type="button" class="sk-button secondary" data-brief>'+(pending?'Review received details':'Record a received brief')+'</button></section>');
 $('[data-brief]',main).onclick=()=>briefDesk(p);
 $('[data-edit]',main).onclick=()=>projectForm(p);Promise.all([ctx.listPhotos(),ctx.getApprovedPhotos()]).then(([ps,ap])=>{if(sequence!==ticket)return;$('[data-tally]',main).textContent=ps.length+' proofs · '+ap.length+' approved';const cover=ps.find(proof=>proof.id===p.coverId);if(cover){const img=$('.sk-art img',main);img.src=cover.src;img.alt='Project cover: '+cover.name;$('.sk-artcap',main).textContent=cover.name}else if(p.id!==DEMO){$('.sk-artcap',main).textContent='Studio illustration · choose a proof in Edit project'}}).catch(()=>{if(sequence===ticket)$('[data-tally]',main).textContent='Could not read local storage.'});
}
// Search controls affect this directory only. No filters are written to storage.
const projectFilters={query:'',stage:''};
const searchText=x=>String(x??'').normalize('NFC').toLocaleLowerCase();
function records(kind){
 const isP=kind==='projects',all=isP?projects():clients();
 main.innerHTML='<div class="sk-heading"><div><p class="sk-eyebrow">Studio directory</p><h1>'+labels[kind]+'</h1><p class="sk-copy">'+(isP?'Each project keeps its proofs, approved picks, albums and invitations separate.':'Link a client to one or more projects without retyping their contact details.')+'</p></div><button type="button" class="sk-button" data-new>'+icon('plus',15)+'New '+(isP?'project':'client')+'</button></div>';
 $('[data-new]',main).onclick=()=>isP?projectForm():clientForm();
 const grid=document.createElement('div');grid.className='sk-grid';main.append(grid);
 if(!all.length){
   grid.innerHTML='<div class="sk-empty"><p class="sk-eyebrow">Empty directory</p><h2>No '+kind+' yet</h2><p>Add your first '+(isP?'project':'client')+' using the button above.</p></div>';
   if(isP)refreshProjectQueue=()=>{
     const focused=document.activeElement===$('[data-new]',main);
     draw();if(focused)$('[data-new]',main)?.focus({preventScroll:true});
   };
   return;
 }
 function render(items,clientNames=null){
   grid.replaceChildren();
   if(!items.length){
     grid.innerHTML='<div class="sk-empty"><h2>No matching projects</h2><p>Try another search or clear the filters to see all projects in this browser.</p></div>';
     return;
   }
   items.forEach(o=>{
     const card=document.createElement('article');card.className='sk-record';
     if(isP)card.dataset.project=o.id;
     const title=isP?o.title:o.name, clientName=isP?clientNames.get(o.clientId):null;
     const detail=isP?'<p>'+e(formatDate(o.date))+' · '+e(o.venue||'Venue not set')+'</p>'+(clientName?'<p>'+e(clientName)+'</p>':'')
       :'<p>'+e([o.email,o.phone].filter(Boolean).join(' · ')||'No contact details entered')+'</p><p>'+e(o.note||'')+'</p><p>'+projects().filter(p=>p.clientId===o.id).length+' linked projects</p>';
     card.innerHTML=(isP?stageLabel(o):'<p class="sk-eyebrow">Client record</p>')+'<h2>'+e(title)+'</h2>'+detail+'<div class="sk-actions">'+(isP?'<button type="button" class="sk-button" data-open>Open project</button>':'')+'<button type="button" class="sk-button secondary" data-edit>Edit</button><button type="button" class="sk-button secondary" data-delete>Delete</button></div>';
     if(isP)$('[data-open]',card).onclick=()=>choose(o.id);
     $('[data-edit]',card).onclick=()=>isP?projectForm(o):clientForm(o);$('[data-delete]',card).onclick=()=>deleteRecord(isP?'project':'client',o);
     grid.append(card);
   });
 }
 if(!isP){render(all);return}
 grid.id='project-results';
 const filters=document.createElement('form');
 filters.className='sk-project-filter';filters.setAttribute('role','search');filters.setAttribute('aria-label','Project directory');
 filters.innerHTML='<div class="sk-filter-field"><label for="sk-project-query">Search projects</label><input type="search" id="sk-project-query" maxlength="160" autocomplete="off" placeholder="Project, client or venue" aria-controls="project-results"></div><div class="sk-filter-field"><label for="sk-project-stage">Filter by stage</label><select id="sk-project-stage" aria-controls="project-results"><option value="">All stages</option>'+stages.map(stage=>'<option>'+e(stage)+'</option>').join('')+'</select></div><button class="sk-button secondary" type="button" data-reset>Clear filters</button><p class="sk-count" data-project-count role="status"></p>';
 main.insertBefore(filters,grid);
 const query=$('input',filters),stage=$('select',filters),count=$('[data-project-count]',filters);
 query.value=projectFilters.query;stage.value=projectFilters.stage;
 function applyFilters(){
   const latest=projects();
   if(!latest.length){
     const focused=document.activeElement;
     const preserve=grid.contains(focused)||filters.contains(focused)||focused===$('[data-new]',main);
     draw();if(preserve)$('[data-new]',main)?.focus({preventScroll:true});return;
   }
   const clientNames=new Map(clients().map(c=>[c.id,c.name]));
   const keywords=searchText(query.value).trim().split(/\s+/u).filter(Boolean);
   projectFilters.query=query.value;projectFilters.stage=stage.value;
   const items=latest.filter(p=>{
     if(stage.value&&stageOf(p)!==stage.value)return false;
     if(!keywords.length)return true;
     const text=searchText([p.title,clientNames.get(p.clientId),p.venue].join(' '));
     return keywords.every(word=>text.includes(word));
   });
   const total=items.length+' of '+latest.length+(latest.length===1?' project':' projects');
   if(count.textContent!==total)count.textContent=total;
   render(items,clientNames);
 }
 refreshProjectQueue=()=>{
   // Replace the rows, not the search controls or a live dialog. Preserve
   // keyboard position when a focused action's project is still in view.
   const focused=grid.contains(document.activeElement)?document.activeElement:null;
   const id=focused?.closest('[data-project]')?.dataset.project;
   const action=['open','edit','delete'].find(name=>focused?.hasAttribute('data-'+name));
   applyFilters();
   if(!query.isConnected)return;
   if(id&&action){
     const row=Array.from(grid.children).find(el=>el.dataset.project===id);
     const button=row?.querySelector('[data-'+action+']');
     if(button)button.focus({preventScroll:true});else if(query.isConnected)query.focus();
   }
 };
 filters.onsubmit=ev=>ev.preventDefault();
 query.oninput=stage.onchange=applyFilters;
 $('[data-reset]',filters).onclick=()=>{query.value='';stage.value='';applyFilters();query.focus()};
 applyFilters();
}
const loaders={gallery:()=>import('../gallery/index.mjs').then(x=>x.mountGallery),album:()=>import('../album/index.js').then(x=>x.mountAlbum),invites:()=>import('../invites/index.js').then(x=>x.mountInvites)};
function syncProjectPicker(ps,p){
 pick.replaceChildren(...ps.map(p=>new Option(p.title,p.id)));
 pick.disabled=!ps.length;
 if(!p){
  const option=new Option(ps.length?'Choose a project':'No project','');option.disabled=!!ps.length;
  pick.prepend(option);pick.value='';
 }else pick.value=p.id;
}
async function draw(){const ticket=++sequence;refreshProjectQueue=null;projectQueuePending=false;clientQueuePending=false;briefRefreshProject=null;if(typeof cleanup==='function'){try{cleanup()}finally{cleanup=null}}route=location.hash.slice(1)||'overview';if(!Object.hasOwn(labels,route))route='overview';
 const ps=projects(),p=project(ps);
 syncProjectPicker(ps,p);
 document.querySelectorAll('[data-nav]').forEach(a=>a.dataset.nav===route?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 document.title=(p&&!['projects','clients'].includes(route)?p.title+' · ':'')+labels[route]+' · Photo Studio';main.replaceChildren();if(route==='projects'||route==='clients'){records(route);return}
 if(!p&&tabProject!==null){
  main.innerHTML='<div class="sk-empty"><p class="sk-eyebrow">Your worktable</p><h1>This project is no longer available</h1><p>Choose a project to continue. This tab did not open another project automatically.</p><a class="sk-button" href="#projects">View projects</a></div>';
  return;
 }
 if(!p){main.innerHTML='<div class="sk-empty"><p class="sk-eyebrow">Your worktable</p><h1>Start a project</h1><p>Create a project to organise its invitations, photo selections and album.</p><button class="sk-button" type="button">New project</button></div>';$('button',main).onclick=()=>projectForm();return}
 const ctx=makeContext(p,announce);if(route==='overview'){overview(p,ctx,ticket);return}
 const host=document.createElement('div');main.append(host);host.innerHTML='<p class="sk-muted" role="status">Opening '+labels[route]+'…</p>';
 try{const mount=await loaders[route]();if(ticket!==sequence)return;const dispose=await mount(host,ctx);if(ticket===sequence)cleanup=dispose;else if(typeof dispose==='function')dispose()}
 catch(err){if(ticket!==sequence)return;host.innerHTML='<section class="sk-empty"><h2>Could not open '+labels[route]+'</h2><p role="alert">'+e(err.message)+'</p><button type="button" class="sk-button">Try again</button></section>';$('button',host).onclick=draw}
}
pick.onchange=()=>choose(pick.value,route==='projects'||route==='clients'?'overview':route);
// Ordinary worktable links are checked before changing browser history. For
// direct hashes and browser Back/Forward, hashchange below is the fallback.
document.addEventListener('click',event=>{
 // The local skip fragment is not a worktable route. Keep the current hash,
 // mounted editor and any unsaved review; move only focus and scroll.
 if(!event.defaultPrevented&&event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey&&event.target.closest?.('a.sk-skip[href="#studio-main"]')){
  event.preventDefault();main.focus({preventScroll:true});main.scrollIntoView({block:'start'});return;
 }
 const link=event.target.closest?.('a[data-nav]'),tab=link?.dataset.nav;
 if(!link||typeof cleanup?.mayLeave!=='function'||!Object.hasOwn(labels,tab)||tab===route||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 event.preventDefault();if(mayLeave('the '+labels[tab].toLowerCase()+' desk'))openRoute(tab);
});
window.addEventListener('hashchange',()=>{
 const raw=location.hash.slice(1)||'overview',tab=Object.hasOwn(labels,raw)?raw:'overview';
 if(tab!==route&&!mayLeave('the '+labels[tab].toLowerCase()+' desk')){
  history.replaceState(history.state,'','#'+route);return;
 }
 if(tab===route&&typeof cleanup?.mayLeave==='function')return;
 draw();main.focus({preventScroll:true});window.scrollTo(0,0);
});
// Refresh the existing local queue; keep the separate removed-project recovery.
window.addEventListener('storage',ev=>{
 if(ev.key===CLIENTS_STORAGE_KEY){
  // A client-only label change may alter the existing project search and rows.
  if(route==='projects'&&projects().length){
   if(dialog.open)projectQueuePending=true;else refreshProjectQueue?.();
  }
  return;
 }
 if(ev.key!==PROJECTS_STORAGE_KEY)return;
 const activeProjectMissing=tabProject!==null&&!projects().some(p=>p.id===tabProject);
 if(route==='projects'&&!activeProjectMissing){
  if(dialog.open)projectQueuePending=true;else refreshProjectQueue?.();
  return;
 }
 if(!activeProjectMissing)return;
 if(route==='projects'||route==='clients'){
  // Do not close a directory dialog that may be editing an unrelated client.
  if(!dialog.open)draw();
  return;
 }
 const openEdit=route==='overview'&&dialog.open&&$('form',dialog)?.dataset.projectEdit===tabProject;
 if(openEdit){
  $('.sk-error',dialog).textContent='This project was removed in another tab. Your typed details were not saved. Copy what you need before closing this form.';
  draw();return;
 }
 if(dialog.open)dialog.close();
 const pendingReview=cleanup?.hasPendingReview?.();
 draw();main.focus({preventScroll:true});
 if(pendingReview)announce('This project was removed. The unsaved review was not recorded.');
});
try{await init();draw()}catch(err){main.innerHTML='<section class="sk-empty"><h1>Storage unavailable</h1><p>The desk needs browser storage to keep projects. Allow site storage or try a new browser profile. Existing records have not been reset.</p><p role="alert">'+e(err.message)+'</p></section>'}
