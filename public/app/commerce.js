const $ = id => document.getElementById(id);
const form = $('command');
const field = name => form.elements.namedItem(name);
const endpoint = '/api/admin/commerce';
let state;
let busy = false;
const describe = row => {
  const terms = JSON.parse(row.terms);
  return terms.until ? 'Term ends ' + new Date(terms.until).toISOString()
    : 'INR ' + (terms.amountPaisa / 100).toFixed(2) + ' · ' + terms.days + ' hosting days · ' +
      (terms.subscriptionDays ? terms.subscriptionDays + ' subscription days' : 'subscriptions disabled') +
      (terms.validFrom != null ? ' · Earliest activation '+new Date(terms.validFrom).toISOString() : '') +
      (terms.validUntil != null ? ' · Sales end '+new Date(terms.validUntil).toISOString() : '');
};
function preview() {
  const action = field('action').value;
  $('target-label').textContent = action === 'renew' ? 'Invitation ID' :
    ['subscribe','cancel','suspend','restore'].includes(action) ? 'Account ID' : 'Offer version (test-…)';
  for (const label of form.querySelectorAll('[data-for]')) {
    const input = label.querySelector('input');
    label.hidden = input.disabled = !label.dataset.for.split(' ').includes(action);
    const copying = action === 'draft' && field('source').value.trim() !== '' && !['source','validFrom','validUntil'].includes(input.name);
    if (copying && label.dataset.for === 'draft') input.disabled = true;
    input.required = !input.disabled && !['subscriptionDays','source','validFrom','validUntil'].includes(input.name);
  }
  const rawTarget = field('target').value.trim();
  const lookupTarget = action === 'renew' ? 'site:' + rawTarget :
    ['subscribe','cancel','suspend','restore'].includes(action) ? 'account:' + rawTarget : rawTarget;
  const match = rawTarget ? state?.events.find(row=>row.target === lookupTarget) : undefined;
  $('summary').textContent = [(match ? match.action + ' · ' + describe(match) : ''),
    action === 'renew' ? 'Extends the original purchased term. Expired links will become public again.' : ''].filter(Boolean).join(' · ');
  form.querySelector('button').disabled = busy || !state;
}
let lookup=0;
function clearRecords() {
  lookup++;
  $('records').replaceChildren();
  $('prev').disabled=$('next').disabled=true;
  $('result').textContent='';
}
async function search(page=0) {
  clearRecords();
  if (!state || busy) return;
  const ticket=lookup;
  const view=$('view').value;
  const params=new URLSearchParams({view,page,q:$('query').value.trim()});
  $('result').textContent='Loading records…';
  try {
    const response=await fetch(endpoint+'?'+params,{cache:'no-store'});
    if (ticket!==lookup) return;
    if (!response.ok) throw new Error();
    const data=await response.json();
    if (ticket!==lookup) return;
    if (data.sequence!==state.sequence) {
      $('result').textContent='Records changed. Refresh records before editing.';
      return;
    }
    for (const row of data.records) {
      const item=document.createElement('li');
      const detail=view==='orders'?
        [new Date(row.deadline).toUTCString(),'INR '+(row.amountPaisa/100).toFixed(2),
          row.offer||'No offer recorded',row.days && row.days+' hosting days',
          'Invitation '+row.invitation,'Revision '+row.revision,row.captures+' captures',
          row.entitled?'Entitlement granted':'No entitlement'].filter(Boolean).join(' · '):
        view==='designs'?
        'Template '+(row.template??'?')+' · Schema '+(row.schema??'?')+' · Renderer '+(row.renderer??'?')+
        ' · '+row.sites+' published records ('+row.expired+' expired) · Read only':
        view==='offers'?describe(row):new Date(row.deadline).toUTCString();
      item.textContent=[row.target,row.status,detail,row.generation && 'Generation '+row.generation]
        .filter(Boolean).join(' · ')+' ';
      const action=['designs','orders'].includes(view)?null:view==='hosting'?'renew':view==='offers'?
        ({draft:'submit',submit:'approve',approve:'activate',activate:'retire'})[row.status]:
        row.status==='suspended'?'restore':'subscribe';
      if (action) {
        const select=document.createElement('button');
        select.textContent='Prepare '+action;
        select.onclick=()=>{
          form.reset();
          field('action').value=action;
          field('target').value=row.target;
          if (row.generation) field('generation').value=row.generation;
          if (action==='subscribe') field('offer').value=state.active?.target??'';
          preview();
          field('action').focus();
        };
        item.append(select);
      }
      $('records').append(item);
    }
    $('result').textContent=data.records.length?'Page '+(page+1):'No matching records.';
    $('prev').disabled=!page;
    $('next').disabled=!data.more;
    $('prev').onclick=()=>search(page-1);
    $('next').onclick=()=>search(page+1);
  } catch {
    if (ticket===lookup) $('result').textContent='Records unavailable. Refresh and try again.';
  }
}
$('search').onsubmit=event=>{event.preventDefault();void search();};
$('view').onchange=()=>search();
$('query').oninput=clearRecords;
async function request(body) {
  if (busy) return;
  busy = true;
  clearRecords();
  preview();
  $('notice').textContent = 'Checking records…';
  let recorded = false;
  let uncertain = Boolean(body);
  try {
    if (body) {
      const result = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      uncertain = result.status >= 500;
      if (!result.ok) throw new Error(result.status === 409 ? 'Records changed or reference already used.' : 'Change refused. Check permissions and terms.');
      recorded = true;
      form.reset();
    }
    const response = await fetch(endpoint,{cache:'no-store'});
    if (!response.ok) throw new Error('Operator access unavailable.');
    state = await response.json();
    const {review,subscriptions,expiredSites}=state.counts;
    $('counts').textContent = review+' awaiting review · '+subscriptions+' active subscriptions · '+expiredSites+' expired sites';
    $('current').textContent = state.active ? state.active.target + ' · ' + describe(state.active) : 'No active offer';
    $('history').replaceChildren(...state.events.map(row=>{
      const item = document.createElement('li');
      item.textContent = [new Date(row.created_at).toISOString(),row.actor,row.action,row.target,describe(row),row.reference,row.reason].filter(Boolean).join(' · ');
      return item;
    }));
    $('notice').textContent = body ? 'Change recorded.' : 'Records refreshed.';
  } catch(error) {
    state = null;
    $('history').replaceChildren();
    $('current').textContent = $('counts').textContent = '';
    $('notice').textContent = recorded ? 'Change recorded. Refresh failed. Reload records without resubmitting.' :
      uncertain ? 'Save status unknown. Refresh and check history before retrying.' :
      error.message + ' Refresh records before retrying.';
  } finally {busy=false;preview();if(state) void search();}
}
form.addEventListener('input',preview);
form.addEventListener('submit',event=>{
  event.preventDefault();
  if (!state || busy) return;
  const data=Object.fromEntries(new FormData(form));
  data.target = data.target.trim();
  if ("source" in data) data.source = data.source.trim();
  for(const name of ['days','amountPaisa','subscriptionDays','generation'])
    if(name in data)data[name]=data[name] ? Number(data[name]) : null;
  for(const name of ['validFrom','validUntil']) {
    if(data[name]) data[name]=field(name).valueAsNumber;
    else delete data[name];
  }
  void request({...data,expected:state.sequence});
});
$('refresh').onclick=()=>request();
void request();
