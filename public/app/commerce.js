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
      (terms.subscriptionDays ? terms.subscriptionDays + ' subscription days' : 'subscriptions disabled');
};
function preview() {
  const action = field('action').value;
  $('target-label').textContent = action === 'renew' ? 'Invitation ID' :
    ['subscribe','cancel','suspend','restore'].includes(action) ? 'Account ID' : 'Offer version (test-…)';
  for (const label of form.querySelectorAll('[data-for]')) {
    const input = label.querySelector('input');
    label.hidden = input.disabled = !label.dataset.for.split(' ').includes(action);
    const copying = action === 'draft' && field('source').value.trim() !== '' && input.name !== 'source';
    if (copying && label.dataset.for === 'draft') input.disabled = true;
    input.required = !input.disabled && !['subscriptionDays','source'].includes(input.name);
  }
  const rawTarget = field('target').value.trim();
  const lookupTarget = action === 'renew' ? 'site:' + rawTarget :
    ['subscribe','cancel','suspend','restore'].includes(action) ? 'account:' + rawTarget : rawTarget;
  const match = rawTarget ? state?.events.find(row=>row.target === lookupTarget) : undefined;
  $('summary').textContent = [(match ? match.action + ' · ' + describe(match) : ''),
    action === 'renew' ? 'Extends the original purchased term. Expired links will become public again.' : ''].filter(Boolean).join(' · ');
  form.querySelector('button').disabled = busy || !state;
}
async function request(body) {
  if (busy) return;
  busy = true;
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
  } finally {busy=false;preview();}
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
  void request({...data,expected:state.sequence});
});
$('refresh').onclick=()=>request();
void request();
