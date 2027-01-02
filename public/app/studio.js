let formalEditorAvailable, planFormalSectionChange, createFormalInvitationEditor;
let designCopyModule = {};
const normalizeCustomerTemplateSwitchMarker=v=>typeof designCopyModule.normalizeCustomerTemplateSwitchMarker==='function'?designCopyModule.normalizeCustomerTemplateSwitchMarker(v):null;
let planningLoad = null;
import * as customerRegistrationPresentation from './customer-registration-presentation.js';
import { customerHostingPresentation } from './customer-hosting-presentation.js';
import { customerPaymentPresentation } from './customer-payment-presentation.js';
import { INVITATION_CARDS_VIEW, parseInvitationListCards, isVerifiedInvitationListCard } from './invitation-list-cards.js';
let designCopyUI=null,planningUI=null,registrationUI=null,rsvpAggregateUI=null,designSwitchUI=null,calendarReviewUI=null,aliasReadbackUI=null;
let aliasPublicationPending=null;
let registrationLoadState='idle';
let designSwitchLock=null,customerMutationRequests=0,customerBusyJobs=0;
const $ = (id) => document.getElementById(id);
const show = (el, yes = true) => { if (el) el.hidden = !yes; };
const plain = (value) => typeof value === 'string' ? value : '';
const saveConflictCue = $('conflict-cue');
let conflictReloadFeedback = null;
const clone = (data) => JSON.parse(JSON.stringify(data));
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
const formFields = ['title', 'celebrants', 'description', 'eventDate', 'eventTime', 'venue', 'address', 'mapUrl', 'coverImageAlt'];
const sectionNames = {
  text: 'Custom text', image: 'Custom image', 'text-image': 'Custom text and image',
  schedule: 'Schedule', story: 'Our story', 'dress-code': 'Dress code', travel: 'Travel and directions',
  gallery: 'Photo gallery', note: 'A note to guests',
};
const maxDraftSections = 32; // Existing canonical invitation section cap.
// An optional current owner-detail projection must match the compiled shared
// V1 capability exactly. An absent/mixed/stale receipt keeps legacy controls.
function mountedNaaduCapability(inv=state.inv) {
  const owner=verifiedOwner();
  if(!inv||state.inv!==inv||inv.draft?.templateId!=='naadu'||formalCandidate(inv)||!owner||scopeMask||
    inv.ordinaryCapabilityOwner!==owner||inv.ordinaryCapabilitySelection!==state.choosing||!inv.ordinaryCapability)return null;
  let expected;
  try{expected=JSON.parse($('editor')?.dataset.naaduV1Capability||'null');}catch{return null;}
  if(!expected||JSON.stringify(inv.ordinaryCapability)!==JSON.stringify(expected))return null;
  const pins=inv.draft._versions;
  if(pins&&(Object.keys(pins).sort().join(',')!=='renderer,schema,template'||
    ['schema','template','renderer'].some(key=>pins[key]!==expected.pins[key])))return null;
  return inv.ordinaryCapability;
}
const currentSectionTypes=()=>mountedNaaduCapability()?.sectionTypes??Object.keys(sectionNames);
const currentSectionLimit=()=>mountedNaaduCapability()?.sectionLimit??maxDraftSections;
const copyableSectionTypes = new Set(['text', 'image', 'text-image', 'gallery']);
// Capture the entry before any recovery fields are stripped from the address.
const plainStudioEntry = !location.search && !location.hash;
const params = new URLSearchParams(location.search);
let resetToken = params.get('token');
let authInFlight = false;
let resetRequested = params.get('mode') === 'reset' || Boolean(resetToken);
const oauthError = params.has('error') && !resetRequested;
const preferredTemplate = params.get('template') || params.get('templateId');
const initialInvite = params.get('invitation') || params.get('invite');
const returnedOrder = params.get('order_id') || params.get('orderId');
const recognizedReturnedOrder = /^shv_[a-f0-9]{32}$/.test(returnedOrder ?? '') ? returnedOrder : null;
const orderContinuation = recognizedReturnedOrder ? '?order_id=' + recognizedReturnedOrder : '';
const guestNaadu = preferredTemplate === 'naadu' && !resetRequested && !returnedOrder && !initialInvite;
// Allow exactly one named internal continuation. Never accept a supplied URL or bypass the Studio gate.
const founderEntry = params.getAll('entry').length === 1 && params.get('entry') === 'founder-qa'
  && !preferredTemplate && !returnedOrder && !initialInvite;
const studioEntry = params.getAll('entry').length === 1 && params.get('entry') === 'studio'
  && !preferredTemplate && !returnedOrder && !initialInvite;
const adminEntry = params.getAll('entry').length === 1 && params.get('entry') === 'admin'
  && !preferredTemplate && !returnedOrder && !initialInvite;
const studioContinuation = founderEntry ? '?entry=founder-qa' : studioEntry ? '?entry=studio' : adminEntry ? '?entry=admin' : '';

function guestSession() {
  const panel = $('guest-workspace');
  if (!panel) return;
  panel.dataset.sessionState = state.user ? (state.user.emailVerified ? 'verified' : 'unverified')
    : state.auth.google || state.auth.password ? 'signed-out' : 'unavailable';
  panel.dataset.accountId = state.user?.id || '';
  panel.dataset.accountEmail = state.user?.email || '';
  panel.dispatchEvent(new Event('guest-session'));
}

for (const key of ['token', 'error', 'error_description']) params.delete(key);
if (resetToken || oauthError || resetRequested) {
  const search = params.toString();
  history.replaceState(null, '', location.pathname + (search ? '?' + search : '') + location.hash);
}
const state = {
  auth: { google: false, password: false }, user: null, mode: 'signin',
  templates: [], features: { sharedPreviewsEnabled: false, checkoutEnabled: false, paymentCheckEnabled: false, teamTestCheckoutOnly: false, catalogueConfirmed: false, sandboxPrice: null },
  invites: [], inv: null, dirty: false, timer: null, flight: null, saveConflict: null, choosing: 0,
  uploading: 0, previews: [], publication: null, publicationUncertain: false, order: null, orderChecked: false,
  paymentCheckNeedsRetry: false, previewKey: null, publishKey: null,
  returnedPaymentPhase: null,
  conflictRetained: null,
  correctionReview: null,
};
let publicationExpiryTimer = null;
const invitePath = (id) => '/api/invitations/' + encodeURIComponent(id);
const orderPath = (id) => '/api/orders/' + encodeURIComponent(id);
const getForm = (form) => Object.fromEntries(new FormData(form));
function valueId(item) { const x = item?.id ?? item?.invitationId; return typeof x === 'string' ? x : ''; }
function element(tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function tell(type, message) {
  const box = $(type === 'error' ? 'studio-error' : 'studio-status');
  box.textContent = message || '';
  show(box, Boolean(message));
}
function clearNotices() { tell('error', ''); tell('status', ''); }
class ApiError extends Error {
  constructor(status, data) {
    super('Request failed');
    this.status = status;
    this.data = data || {};
  }
}
async function api(path, { method = 'GET', json, body, headers = {}, designSwitchToken = null } = {}) {
  const mutation=!['GET','HEAD'].includes(String(method).toUpperCase()),lock=designSwitchLock;
  // Only the exact token from the locked local controller may dispatch its
  // same-invitation switch/restore. Ordinary reads and sign-out remain free.
  if(mutation&&lock&&!(method==='POST'&&path==='/api/auth/sign-out')&&
    !(designSwitchToken===lock.token&&method==='POST'&&json?.expectedOwnerId===lock.context.ownerId&&
      [invitePath(lock.context.invitationId)+'/design-switch',invitePath(lock.context.invitationId)+'/design-switch/restore'].includes(path)))
    throw new ApiError(409,{error:'design_switch_in_progress'});
  if(mutation)customerMutationRequests++;
  try{
  const options = { method, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json', ...headers }, redirect: 'error' };
  if (json !== undefined) {
    options.body = JSON.stringify(json);
    options.headers['Content-Type'] = 'application/json';
  } else if (body !== undefined) {
    options.body = body;
  }
  if(state.features.siteTest&&/^\/api\/(?:orders\/|invitations\/[^/]+\/(?:orders|publication)$)/.test(path)){
    path='/api/site-test/'+path.slice(5);
  }
  const res = await fetch(path, options);
  return await readApiResponse(path, res);
  }finally{if(mutation)customerMutationRequests--;}
}
async function readApiResponse(path,res) {
  if (!res) throw new ApiError(503, {});
  const data = (res.headers.get('content-type') || '').includes('application/json')
    ? await res.json().catch(() => null) : null;
  if (!res.ok) throw new ApiError(res.status, data);
  if (data == null && res.status !== 204 && path !== '/api/auth/get-session') throw new ApiError(502, {});
  return data;
}
function safeLocalUrl(value) {
  try {
    if (!value) return '';
    const u = new URL(value, location.origin);
    if (u.origin !== location.origin || !/^https?:$/.test(u.protocol) || u.username || u.password) return '';
    return u.href;
  } catch { return ''; }
}
function googleUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.hostname === 'accounts.google.com' && !u.port && !u.username && !u.password ? u.href : '';
  } catch { return ''; }
}
function publicError(error, fallback = 'This action couldn’t be completed. Please try again.') {
  if (!(error instanceof ApiError)) return fallback;
  if (error.status === 401) return 'Sign in again to continue.';
  if (error.status === 403) return 'This action isn’t available for your account. Check whether your email is verified.';
  if (error.status === 413) return 'That image is too large. Try a smaller file.';
  if (error.status === 429) return 'Too many requests. Wait a little, then try again.';
  if (error.status === 503 || error.status === 501) return 'This feature isn’t enabled here yet.';
  const code = plain(error.data?.code ?? error.data?.error);
  if (/quota|preview_limit|preview.limit|preview_allowance/i.test(code)) return 'The free preview allowance has been used.';
  if (code === 'member_limit') return 'The member limit has been reached. Remove an address and try again.';
  if (code === 'owner_is_already_authorized') return 'Your own email already has access. Remove it from the recipient list.';
  if (code === 'invalid_recipients') return 'Check the recipient addresses and try again.';
  if (['publication-media-unavailable', 'invalid_media_reference'].includes(code)) return 'A photo in the selected version is unavailable. Replace or remove it, then review the saved draft again. You do not need to pay again.';
  if (code === 'publication-correction-changed') return 'The saved draft or publishing status changed. Refresh the editor and review the current version before publishing. You do not need to pay again.';
  if (/verified|verification/i.test(code)) return 'Verify your email before continuing.';
  if (error.status === 400 || error.status === 422) return fallback;
  return fallback;
}
function setSectionSaveLabel(node, message) {
  const label = 'Draft: ' + message;
  if (node.textContent !== label) node.textContent = label;
  node.classList.toggle('studio-error', message === 'Not saved' || message === 'Resolve conflict');
}
function setSave(message, { sectionRetry = false } = {}) {
  const receipt=$('save-state');
  receipt.textContent = message;
  receipt.dataset.saveStatus = message==='Saved'?'saved':message==='Saving…'?'saving':message==='Unsaved changes'?'unsaved':message==='Not saved'?'error':message==='Resolve conflict'?'conflict':'unknown';
  const sections = $('section-list');
  sections.toggleAttribute('data-section-retryable', sectionRetry);
  for (const node of sections.querySelectorAll('[data-section-save-state]')) setSectionSaveLabel(node, message);
  renderLocalOfferReview();
}
function holdFocusedSectionActionsLayout(event) {
  if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
  const section = document.activeElement?.closest('#section-list > [data-section]');
  if (!section || section.contains(event.target)) return;
  const actions = section.querySelector('.studio-actions');
  if (!actions) return;
  const height = actions.getBoundingClientRect().height;
  if (!height) return;
  const minHeight = actions.style.minHeight;
  actions.style.minHeight = height + 'px';
  // Keep the pointer's target in place when the focus-only feedback collapses.
  // Do not intercept the click, touch pan, or keyboard focus.
  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    actions.style.minHeight = minHeight;
    document.removeEventListener('pointerup', release, true);
    document.removeEventListener('pointercancel', release, true);
    window.removeEventListener('blur', finish);
  }
  function release(next) {
    if (next.pointerId !== event.pointerId) return;
    if (next.type === 'pointercancel') finish();
    else requestAnimationFrame(finish); // Let the browser dispatch the click first.
  }
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  window.addEventListener('blur', finish);
}
function setDraftSaveFailure(message = '') {
  const notice = $('draft-save-failure'), detail = $('draft-save-failure-message');
  if (!notice || !detail) return;
  show(notice, Boolean(message));
  detail.textContent = message;
}
function busy(target, job, { clearGlobalNotices = true } = {}) {
  if (target?.disabled) return;
  if(designSwitchLock&&target?.closest?.('#workspace')&&!target.closest('#design-switch-panel'))return;
  if (target) target.disabled = true;
  if (clearGlobalNotices) clearNotices();
  customerBusyJobs++;
  return Promise.resolve().then(job).catch((error) => tell('error', publicError(error))).finally(() => {
    customerBusyJobs--;
    if (target?.isConnected) target.disabled = false;
    designSwitchUI?.render();calendarReviewUI?.render();
  });
}

function setAuthMode(mode, focus = true) {
  if (!['signin', 'signup', 'forgot', 'reset', 'verify', 'totp'].includes(mode)) mode = 'signin';
  state.mode = mode;
  show($('customer-trial'), plainStudioEntry && mode === 'signin' && !state.user);
  const definitions = {
    signin: ['Sign in', 'Sign in to see and edit your invitations.', 'Sign in'],
    totp: ['Verify your sign-in', 'Enter the six-digit code displayed in your authenticator app. Your password has been checked; your sign-in is not complete yet.', 'Verify code'],
    signup: ['Create an account', 'Choose an email and password for your invitation studio.', 'Create account'],
    forgot: ['Reset your password', 'If a recovery email can be sent for this address, check your inbox.', 'Send recovery email'],
    verify: ['Verify your email', 'Use the email address attached to your account.', 'Send verification email'],
    reset: ['Choose a new password', 'Use the one-time link from your recovery email.', 'Update password'],
  };
  const [heading, intro, action] = definitions[mode];
  $('auth-heading').textContent = heading;
  $('auth-intro').textContent = intro;
  $('auth-submit').textContent = action;
  const form = $('auth-form');
  const hasPassword = ['signin', 'signup', 'reset'].includes(mode);
  const hasEmail = !['reset', 'totp'].includes(mode);
  const hasName = mode === 'signup';
  show($('password-field'), hasPassword);
  show($('password-help'), mode === 'signup' || mode === 'reset');
  show($('email-field'), hasEmail);
  show($('name-field'), hasName);
  const totp = form.elements.namedItem('totpCode');
  show($('totp-field'), mode === 'totp');
  if (totp) { totp.required = mode === 'totp'; totp.disabled = mode !== 'totp'; totp.value = ''; }
  const name = form.elements.namedItem('name');
  const email = form.elements.namedItem('email');
  const password = form.elements.namedItem('password');
  for (const [input, enabled] of [[name, hasName], [email, hasEmail], [password, hasPassword]]) {
    input.required = enabled;
    input.disabled = !enabled;
  }
  password.value = '';
  password.autocomplete = mode === 'signin' ? 'current-password' : 'new-password';
  if (mode === 'signin') password.removeAttribute('minlength');
  else password.minLength = 12;
  show(form, state.auth.password && !(mode === 'reset' && !resetToken));
  show($('google-sign-in'), state.auth.google && mode === 'signin');
  for (const b of document.querySelectorAll('[data-auth-mode]')) {
    show(b, state.auth.password && b.dataset.authMode !== mode && (mode === 'signin' || b.dataset.authMode === 'signin'));
  }
  $('auth-result').textContent = mode === 'reset' && !resetToken
    ? 'This reset link is missing or has expired. Go back to request a new link.'
    : !state.auth.password && !state.auth.google ? 'Sign-in is not configured for this environment.' : '';
  if (focus) (mode === 'totp' && totp ? totp : $('auth-heading')).focus();
}
async function authRequest(route, json) { return api('/api/auth/' + route, { method: 'POST', json }); }
async function googleSignIn(link = false) {
  if (authInFlight || state.mode === 'totp') return;
  const result = await authRequest(link ? 'link-social' : 'sign-in/social', {
    provider: 'google', callbackURL: returnedOrder && !link ? '/app/?order_id=' + encodeURIComponent(returnedOrder) : guestNaadu && !link ? '/app/?template=naadu' : '/app/' + (!link ? studioContinuation : ''),
    disableRedirect: true,
  });
  const url = googleUrl(result?.url);
  if (!url) throw new ApiError(503, {});
  location.assign(url);
}
async function authSubmit(e) {
  e.preventDefault();
  const form = e.currentTarget;
  if (authInFlight) return;
  const data = getForm(form);
  const mode = state.mode;
  authInFlight = true;
  try { await busy($('auth-submit'), async () => {
    const msg = $('auth-result');
    msg.textContent = '';
    const cb = returnedOrder ? '/app/?order_id=' + encodeURIComponent(returnedOrder) : guestNaadu ? '/app/?template=naadu' : '/app/' + studioContinuation;
    try {
      if (mode === 'signin') {
        const result = await authRequest('sign-in/email', { email: data.email, password: data.password, callbackURL: cb });
        form.elements.namedItem('password').value = '';
        if (result?.twoFactorRedirect === true) { setAuthMode('totp'); return; }
        await loadSession(undefined, true);
      } else if (mode === 'totp') {
        const code = form.elements.namedItem('totpCode');
        const value = String(data.totpCode ?? '');
        if (!/^\d{6}$/.test(value)) { msg.textContent = 'Enter exactly six digits from your authenticator.'; code?.focus(); return; }
        try {
          await authRequest('two-factor/verify-totp', { code: value, trustDevice: false });
          setAuthMode('signin', false);
          await loadSession(undefined, true);
        } finally { if (code) code.value = ''; }
      } else if (state.mode === 'signup') {
        await authRequest('sign-up/email', { name: data.name, email: data.email, password: data.password, callbackURL: cb });
        msg.textContent = 'Check your inbox for a verification link before continuing.';
        form.elements.namedItem('password').value = '';
      } else if (state.mode === 'forgot') {
        // The mail returns to this app only. Carry a recognized reference, not other URL input.
        const redirect = '/app/?mode=reset' + (recognizedReturnedOrder ? '&order_id=' + recognizedReturnedOrder : studioContinuation.replace('?', '&'));
        await authRequest('request-password-reset', { email: data.email, redirectTo: redirect });
        msg.textContent = 'If this address can receive a reset link, check your inbox.';
      } else if (state.mode === 'verify') {
        await authRequest('send-verification-email', { email: data.email, callbackURL: cb });
        msg.textContent = 'If verification mail can be sent to this address, check your inbox.';
      } else if (state.mode === 'reset' && resetToken) {
        await authRequest('reset-password', { token: resetToken, newPassword: data.password });
        resetToken = null;
        resetRequested = false;
        history.replaceState(null, '', '/app/' + (orderContinuation || studioContinuation));
        setAuthMode('signin');
        msg.textContent = 'Password updated. Sign in with your new password.';
      }
    } catch (error) {
      if (mode === 'totp') {
        msg.textContent = error instanceof ApiError && error.status === 429
          ? 'Too many attempts. Wait before trying again, or return to sign in.'
          : 'This code could not be verified. Try a new code, or return to sign in if your challenge expired.';
        form.elements.namedItem('totpCode')?.focus();
        return;
      }
      const message = mode === 'signin' ? 'Sign-in failed. Check your email and password, or verify your email first.'
        : state.mode === 'reset' ? 'This link couldn’t be used. Request a new password reset link.'
        : 'This request couldn’t be completed. Please try again.';
      tell('error', publicError(error, message));
    }
  }); } finally { authInFlight = false; }
}
let historyRequest=0;
function resetOrders() {
  historyRequest++;
  $('account-orders').replaceChildren();
  $('orders-message').textContent='';
  show($('orders-back'),false);
  show($('orders-next'),false);
}
let historyPage=0;
// The native account DTO uses positive epoch milliseconds. Missing or malformed
// dates are never coerced to the Unix epoch or used to describe a term.
function accountDate(value) {
  return Number.isSafeInteger(value) && value>0 && Number.isFinite(new Date(value).valueOf())
    ? formatTime(value) : '';
}
function accountReadUnauthorized(error) {
  if (!(error instanceof ApiError) || error.status!==401) return false;
  // The caller has already checked the exact current user and request. Invalidate
  // both private reads before masking; no old response or automatic retry may paint.
  resetOrders();
  ++subscriptionRequest;
  $('orders-load').textContent='Retry';
  $('orders-message').textContent='Order history unavailable. Check your account before retrying.';
  clearSubscriptionRetry();
  $('subscription-status').textContent='';
  show($('subscription-status'),false);
  if (ordinaryVerifiedDashboard()) void revalidateDashboardScope({renew:true});
  return true;
}
async function loadOrders(page=0) {
  historyPage=page;
  const paging=['orders-back','orders-next'].includes(document.activeElement?.id);
  resetOrders();
  const request=historyRequest, user=state.user;
  if (!user?.emailVerified || !state.features.testSubscriptionsEnabled) return;
  $('orders-message').textContent='Loading orders…';
  if (paging) $('orders-message').focus();
  // Bound this ordinary read only; a known denial never waits for its JSON body.
  const controller=new AbortController();
  let timedOut=false;
  const deadline=setTimeout(()=>{timedOut=true;controller.abort();},10000);
  try {
    const res=await fetch('/api/account/orders?page='+page,{
      method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{Accept:'application/json'},signal:controller.signal
    });
    if (!res.ok) {
      void res.body?.cancel().catch(()=>{});
      throw new ApiError(res.status,{});
    }
    const data=(res.headers.get('content-type')||'').includes('application/json')
      ? await res.json().catch(()=>null) : null;
    if (timedOut || data==null) throw new ApiError(timedOut?0:502,{});
    if (request!==historyRequest || user!==state.user) return;
    const money=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
    const payments=new Map([['creating','Preparing order'],['active','Awaiting payment'],['paid_pending','Confirmation pending'],
      ['paid','Paid'],['expired','Order expired'],['superseded','Replaced']]);
    const publication=new Map([['live','Live'],['withdrawn','Withdrawn'],['unpublished','Unpublished'],['expired','Expired']]);
    $('orders-load').textContent='Refresh orders';
    for (const order of data.orders) {
      const item=document.createElement('li');
      const template=state.templates.find(t=>t.id===order.template);
      const title=template?.name || template?.title || template?.label ||
        order.template?.replaceAll('-',' ').replace(/\b[a-z]/g,c=>c.toUpperCase()) || 'Invitation';
      const price=order.currency==='INR' && Number.isSafeInteger(order.amountPaisa) && order.amountPaisa>=0
        ? money.format(order.amountPaisa/100) : 'Amount unavailable';
      const heading=element('div',null,'order-heading');
      heading.append(element('strong',title),element('strong',price));
      const badge=element('span',payments.get(order.status)||'Payment status unavailable','payment-state');
      if (order.status==='paid') badge.classList.add('confirmed');
      item.append(heading,element('div',accountDate(order.createdAt)||'Date unavailable'),badge);
      if (Number.isSafeInteger(order.days) && order.days>0) item.append(element('div','Hosting duration · '+order.days+' days'));
      if (order.hosting) {
        item.append(element('div','Publication · '+(publication.get(order.hosting)||'Status unavailable')));
        const end=accountDate(order.hostingEndsAt);
        if (publication.has(order.hosting) && end) item.append(element('div',
          (order.hosting==='expired'?'Expired ':'Hosting ends ')+end));
      }
      item.append(element('small','Order '+order.orderId));
      $('account-orders').append(item);
    }
    $('orders-message').textContent=data.orders.length?'Page '+(page+1):'No orders found.';
    show($('orders-back'),page>0);
    show($('orders-next'),data.more);
    $('orders-back').onclick=()=>loadOrders(page-1);
    $('orders-next').onclick=()=>loadOrders(page+1);
  } catch (error) {
    if (request===historyRequest && user===state.user) {
      if (accountReadUnauthorized(error)) return;
      resetOrders();
      $('orders-load').textContent='Retry';
      $('orders-message').textContent=error instanceof ApiError && error.status===403
        ? 'Order history is not available for your account.' : 'Couldn’t load page '+(page+1)+'. Try again.';
      show($('orders-back'),page>0);
      $('orders-back').onclick=()=>loadOrders(page-1);
    }
  } finally { clearTimeout(deadline); }
}
$('orders-load').onclick=()=>loadOrders(historyPage);
let subscriptionRequest = 0;
function clearSubscriptionRetry() {
  $('subscription-retry')?.remove();
}
function ordinarySubscriptionRetryCurrent(request,user) {
  return request===subscriptionRequest&&state.user===user&&ordinaryVerifiedDashboard()&&
    verifiedOwner()===user?.id&&state.features.testSubscriptionsEnabled&&!scopeMask&&
    !document.hidden&&!$('account').hidden;
}
async function readExplicitSubscriptionRetry() {
  // Only the customer's ordinary explicit Retry is bounded, using the
  // adjacent ordinary order GET's technical read-recovery deadline.
  const controller=new AbortController();
  let timedOut=false;
  const deadline=setTimeout(()=>{timedOut=true;controller.abort();},10000);
  try {
    const res=await fetch('/api/subscription',{
      method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{Accept:'application/json'},signal:controller.signal
    });
    if (!res.ok) {
      void res.body?.cancel().catch(()=>{});
      throw new ApiError(res.status,{});
    }
    const data=(res.headers.get('content-type')||'').includes('application/json')
      ? await res.json().catch(()=>null) : null;
    if (timedOut || data==null) throw new ApiError(timedOut?0:502,{});
    return data;
  } catch (error) {
    if (timedOut) throw new ApiError(0,{});
    throw error;
  } finally { clearTimeout(deadline); }
}
function readAccountSubscription(request,user,status,explicitRetry=false) {
  void (explicitRetry ? readExplicitSubscriptionRetry() : api('/api/subscription')).then(data => {
    if (request !== subscriptionRequest || state.user !== user) return;
    const until=accountDate(data.until), from=accountDate(data.from), periodEnd=accountDate(data.periodEndsAt);
    const label = data.state === 'active' && until ? 'Active until ' + until
      : data.state === 'suspended' && until ? 'Suspended · term ends ' + until
      : data.state === 'scheduled' && from ? 'Scheduled for ' + from
      : data.state === 'expired' && until ? 'Expired on ' + until
      : data.state === 'cancelled' ? 'Cancelled' : data.state === 'unconfigured' ? 'No subscription' : 'Subscription status unavailable';
    const extension = ['active','suspended'].includes(data.state) && periodEnd && until && data.periodEndsAt < data.until
      ? 'Current period ends ' + periodEnd + '. An extension is recorded.' : '';
    status.replaceChildren(element('strong','TEST subscription'),element('span',label));
    if (extension) status.append(element('span',extension));
    status.append(element('small','Invitation hosting is separate.'));
    show(status, true);
  }).catch(error => {
    if (request !== subscriptionRequest || state.user !== user) return;
    if (accountReadUnauthorized(error)) return;
    status.textContent = 'Subscription status unavailable. Reopen your account to retry.';
    show(status, true);
    if (error instanceof ApiError && (error.status===503 || explicitRetry&&error.status===0) && ordinarySubscriptionRetryCurrent(request,user)) {
      status.textContent = 'Subscription status unavailable.';
      const retry=element('button','Retry subscription status','studio-button');
      retry.id='subscription-retry';
      retry.type='button';
      status.after(retry);
      retry.onclick=()=>{
        if (!ordinarySubscriptionRetryCurrent(request,user)||!retry.isConnected) return;
        const focused=document.activeElement===retry;
        const next=++subscriptionRequest;
        status.textContent='Checking subscription status…';
        show(status,true);
        if(focused){status.tabIndex=-1;status.focus({preventScroll:true});}
        clearSubscriptionRetry();
        readAccountSubscription(next,user,status,true);
      };
    }
  });
}
function accountPanel(visible) {
  const request = ++subscriptionRequest;
  const user = state.user;
  clearSubscriptionRetry();
  resetOrders();
  historyPage=0;
  $('orders-load').textContent='View orders';
  if (!visible) {
    $('password-change').reset();
    $('password-change').closest('details').open=false;
  }
  show($('order-history'),Boolean(visible && user?.emailVerified && state.features.testSubscriptionsEnabled));
  const status = $('subscription-status');
  status.textContent = '';
  show(status, false);
  if (visible && user?.emailVerified && state.features.testSubscriptionsEnabled) {
    if(ordinaryVerifiedDashboard()&&!scopeMask&&!document.hidden&&state.user===user){
      status.textContent='Checking subscription status…';
      show(status,true);
    }
    readAccountSubscription(request,user,status);
  }
  show($('account'), visible);
  if (visible) $('account').focus();
  else $('show-account').focus();
}
let publishingReturn = null;
const hasPublishingReturn = () => state.features.catalogueConfirmed && !state.features.teamTestCheckoutOnly && publishingReturn && publishingReturn.inv === state.inv
  && publishingReturn.user === state.user && orderId(state.order) === returnedOrder && serverPaid(state.order);
function renderReturnedPublishingShortcut() {
  const visible = Boolean(hasPublishingReturn());
  const summary = $('returned-publishing-summary');
  const link = $('returned-publishing-link');
  const title = plain(state.inv?.draft.title).trim();
  const projection = visible ? ordinaryPaymentPresentation(state.order, state.inv, returnedOrder) : null;
  const heading = $('returned-publishing-heading');
  if (heading) heading.textContent = visible ? projection?.heading ?? 'Payment status unavailable' : 'Payment status';
  $('returned-publishing-note').textContent = visible
    ? (title ? 'For “' + title + '”. ' : '') + (projection?.kind==='confirmed' ? '' : (projection?.message ?? 'Payment status is unavailable. Check this order before paying.')+' ') + 'Go to publishing to see what happens next.'
    : '';
  show(summary, visible);
  show(link, visible);
}
function showReturnedPaymentPhase(phase, focus = false) {
  state.returnedPaymentPhase = phase;
  const panel = $('returned-payment-recovery');
  if (panel) {
    show(panel, Boolean(phase));
    panel.setAttribute('aria-busy', String(phase === 'checking'));
    $('returned-payment-note').textContent = phase === 'checking'
      ? 'Checking the payment you returned from…'
      : 'That payment couldn’t be checked yet. Check it again before starting another checkout.';
    const retry = $('retry-returned-payment');
    show(retry, phase === 'retry');
    // The button is disabled by the shared busy handler while its request runs.
    if (phase === 'retry' && focus) {
      if (retry.disabled) $('returned-payment-heading').focus();
      else retry.focus();
    }
  }
  if (state.inv) renderPublication();
}
async function checkReturnedPayment({ requested = false } = {}) {
  const signedInUser = state.user;
  if (!signedInUser?.emailVerified || !returnedOrder || state.returnedPaymentPhase === 'checking') return;
  if (!recognizedReturnedOrder) {
    tell('error', 'This payment link couldn’t be opened. Check the link and the account you used at checkout.');
    return;
  }
  const startingSelection = state.choosing;
  let expectedSelection = startingSelection;
  const sameSelection = () => state.choosing === expectedSelection;
  let opened = false;
  let focusMoved = false;
  const spontaneousFocus = (event) => {
    if (!$('returned-payment-recovery').contains(event.target)) focusMoved = true;
  };
  document.addEventListener('focusin', spontaneousFocus);
  showReturnedPaymentPhase('checking');
  try {
    const order = unwrap(await api(orderPath(returnedOrder)), 'order');
    if (state.user !== signedInUser) return;
    if (!sameSelection()) {
      showReturnedPaymentPhase('retry');
      return;
    }
    const invite = orderInviteId(order);
    if (orderId(order) !== returnedOrder || !invite) throw new ApiError(502, {});
    // The order endpoint verifies ownership, including invitations not in the recent list.
    const opening = selectInvitation(invite, { order, focusEditor: false });
    expectedSelection = state.choosing;
    await opening;
    if (state.user !== signedInUser) return;
    if (state.inv?.id !== invite || state.order !== order) {
      showReturnedPaymentPhase('retry');
      return;
    }
    opened = true;
    showReturnedPaymentPhase(null);
    if (!serverPaid(order) && state.features.paymentCheckEnabled) await refreshOrder(true);
    if (!sameSelection() || state.user !== signedInUser || state.inv?.id !== invite
        || orderId(state.order) !== returnedOrder || !serverPaid(state.order)) return;
    if (!state.features.catalogueConfirmed || state.features.teamTestCheckoutOnly) {
      if (!focusMoved) { $('payment-status').tabIndex = -1; $('payment-status').focus(); }
      return;
    }
    publishingReturn = { inv: state.inv, user: signedInUser };
    renderReturnedPublishingShortcut();
    if (!focusMoved) $('returned-publishing-heading').focus();
  } catch (error) {
    if (state.user !== signedInUser) return;
    if (opened) {
      if (sameSelection()) tell('error', publicError(error, 'This payment couldn’t be checked.'));
      return;
    }
    const transient = !(error instanceof ApiError) || error.status >= 500 || [408, 429].includes(error.status);
    if (transient) {
      showReturnedPaymentPhase('retry', sameSelection() && (!state.inv || requested));
    } else {
      showReturnedPaymentPhase(null);
      if (sameSelection()) {
        tell('error', error.status === 401 ? publicError(error) : 'This payment link couldn’t be opened. Check the link and the account you used at checkout.');
      }
    }
  } finally {
    document.removeEventListener('focusin', spontaneousFocus);
  }
}
let sessionLoadGeneration = 0;
async function loadSession(resolved, refreshCatalogue = false, initialCatalogue = null, reads = null) {
  const sessionLoad = ++sessionLoadGeneration;
  const priorOwner = state.user?.id;
  let result = resolved;
  if (resolved === undefined) {
    try { result = reads ? await readApiResponse('/api/auth/get-session',await reads.session) : await api('/api/auth/get-session'); }
    catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error; }
  }
  if (initialCatalogue) await initialCatalogue;
  if (sessionLoad !== sessionLoadGeneration) return;
  state.user = result?.user?.id ? result.user : null;
  // The cold dashboard has no previous owner to clear. Start its bounded
  // list read before building the template picker and account controls.
  const firstList = initialCatalogue && !priorOwner && verifiedOwner() ? loadInvites({reads}).catch(() => false) : null;
  const accountChanged = Boolean(priorOwner && priorOwner !== state.user?.id);
  if (refreshCatalogue || accountChanged || (priorOwner && state.user?.emailVerified !== true)) {
    ++catalogueRequest; catalogueStatus = 'idle'; createIntentAvailable = false; knownTeamContext = false;
    clearCatalogueCapabilities();
  }
  if (initialCatalogue || state.user?.id !== priorOwner || state.user?.emailVerified !== true) {
    // First boot has no previous owner view to dispose or editor to reset.
    if (!initialCatalogue || priorOwner || state.inv) clearCustomerDraftView();
    createNotice='';renderTemplateSelect();
    state.saveConflict = null;
    state.conflictRetained = null;
    renderSaveConflict();
    renderRetainedConflictText();
  }
  state.returnedPaymentPhase = null;
  publishingReturn = null;
  renderReturnedPublishingShortcut();
  show($('returned-payment-recovery'), false);
  // On a cold ordinary invitation link, avoid exposing the intermediate
  // dashboard/list before the selected editor is rendered. This is purely
  // presentation: identity and all saved-detail reads remain unchanged.
  const coldOwner = state.user;
  const coldInitial = Boolean(resolved === undefined && !refreshCatalogue && !priorOwner &&
    coldOwner?.emailVerified === true && initialInvite && !returnedOrder && !resetRequested &&
    !oauthError && !guestNaadu && !founderEntry && !studioEntry && !adminEntry &&
    !state.features.teamTestCheckoutOnly && !knownTeamContext && !state.inv && !scopeMask && !document.hidden);
  const initialChoice = state.choosing, initialScopeEpoch = scopeEpoch;
  let initialRevealPending = coldInitial, initialRevealTimer = null;
  const sameInitialSession = () => sessionLoad === sessionLoadGeneration && state.user === coldOwner &&
    verifiedOwner() === coldOwner?.id;
  const sameInitialScope = () => sameInitialSession() && !scopeMask && initialScopeEpoch === scopeEpoch &&
    !state.dirty && !state.flight && !createInFlight && !designSwitchLock && !state.uploading;
  const revealInitial = () => {
    if (!initialRevealPending) return sameInitialSession();
    if (!sameInitialSession()) return false;
    initialRevealPending = false;
    clearTimeout(initialRevealTimer);
    show($('studio-boot'), false);
    // Existing scopeMask visibility/inert still apply when an account check
    // is in progress. Never remove those protections here.
    show($('workspace'), true);
    return true;
  };
  // A quick first list can paint together with the desktop design picker.
  // Keep the normal loading and retry controls reachable on slow connections.
  if (firstList && matchMedia('(min-width: 761px)').matches) {
    let timer;
    try {
      await Promise.race([firstList, new Promise(resolve => { timer = setTimeout(resolve, 250); })]);
    } finally { clearTimeout(timer); }
    if (!sameInitialSession()) return;
  }
  if (coldInitial) {
    $('studio-boot').textContent = 'Opening your saved invitation…';
    show($('studio-boot'), true);
    // Do not indefinitely conceal the normal dashboard if a read stalls.
    initialRevealTimer = setTimeout(revealInitial, 10000);
  } else show($('studio-boot'), false);
  show($('show-account'), Boolean(state.user));
  show($('operator-mfa-entry'), false);
  show($('sign-out'), Boolean(state.user));
  show($('auth'), !state.user && (!guestNaadu || oauthError));
  show($('workspace'), Boolean(state.user?.emailVerified) && !coldInitial);
  renderPublicOffer();
  guestSession();
  if (!state.user) {
    clearPublicationExpiry();
    state.inv = null; state.invites = []; state.order = null; state.publication = null; state.publicationUncertain = false; state.dirty = false;
    state.paymentCheckNeedsRetry = false;
    accountPanel(false);
    show($('editor'), false);
    setAuthMode(resetRequested ? 'reset' : 'signin', false);
    if (oauthError) tell('error', 'Google sign-in couldn’t be completed. Try again or use email if available.');
    return;
  }
  $('account-email').textContent = plain(state.user.email);
  show(document.querySelector('[data-action="link-google"]'), state.auth.google);
  show(document.querySelector('[data-action="resend-account"]'), !state.user.emailVerified && state.auth.password);
  show($('password-change').closest('details'), state.auth.password);
  if (!state.user.emailVerified) {
    accountPanel(true);
    tell('error', 'Verify your email to create or edit invitations.');
    return;
  }
  // The founder Worker independently checks verified identity, immutable subject and live lease.
  // This navigation does not grant privileges, and has no dependence on operator MFA capability.
  if (founderEntry || studioEntry) {
    location.replace(founderEntry ? '/desk/founder-qa/' : '/desk/home/');
    return;
  }
  try {
  // Only a verified, provisioned owner receives this capability. A disabled/absent route is normal.
  const operatorRead = api('/api/auth/operator-capabilities').catch(() => null);
  if (!adminEntry && (refreshCatalogue || accountChanged)) await loadCatalogue();
  if (sessionLoad !== sessionLoadGeneration) return;
  // The verified owner's list is independent of optional operator navigation.
  // Keep the admin redirect free of invitation reads.
  const listRead = adminEntry ? null : firstList ?? loadInvites().catch(() => false);
  const operator = await operatorRead;
  if (sessionLoad !== sessionLoadGeneration) return;
  const ownerCapability = operator && ['canEnroll','enrollmentPending','enrolled','hasFreshAssurance'].every((key) => typeof operator[key] === 'boolean');
  show($('operator-mfa-entry'), ownerCapability);
  if (adminEntry) {
    // Fixed, allowlisted destinations only; sign-in never grants admin access.
    location.replace(ownerCapability && operator.hasFreshAssurance !== true ? '/app/operator-mfa/' : '/admin/');
    return;
  }
  accountPanel(false);
  await listRead; // Errors have an adjacent list retry.
  if (sessionLoad !== sessionLoadGeneration) return;
  if (returnedOrder) {
    await checkReturnedPayment();
  } else if (initialInvite) {
    if (coldInitial && (!sameInitialScope() || state.choosing !== initialChoice || state.inv)) return;
    // The recent list is bounded. The existing detail endpoint verifies ownership.
    const signedInUser = state.user;
    const nextSelection = state.choosing + 1;
    try {
      await selectInvitation(initialInvite, coldInitial ? {beforeEditorFocus:revealInitial,selectionGuard:sameInitialScope} : {});
    } catch {
      // Missing and other-account links are indistinguishable. A stale read must
      // not put an error on a different invitation or signed-in account.
      if (state.user === signedInUser && state.choosing === nextSelection) {
        tell('error', 'This invitation couldn’t be opened. Check the link or choose one from your list.');
      }
    }
  }
  } finally {
    clearTimeout(initialRevealTimer);
    if (coldInitial) revealInitial();
  }
}
function unwrap(data, key) { return data?.[key] ?? data; }
function cloneDraft(data) {
  const draft = clone(data || {});
  draft.sections = Array.isArray(draft.sections) ? draft.sections : [];
  if(draft.templateId==='naadu') draft.ceremonies=Array.isArray(draft.ceremonies)?draft.ceremonies:[];
  return draft;
}
// The browser stores only the opaque per-account/tab creation intent, not
// invitation content. The server remains the authority for idempotent replay.
const createIntentKey = owner => 'shv:invitation-create-intent:v1:' + encodeURIComponent(owner);
const createIntentId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const createMemory = new Map();
let catalogueStatus = 'idle', createIntentAvailable = false, createInFlight = false, createNotice = '', catalogueRequest = 0, knownTeamContext = false;
// Only an explicit current-owner design choice is retained in this mounted tab.
let catalogueChoice = null;
let inviteListStatus = 'idle', inviteListOwner = null, inviteListRequest = 0;
let inviteListCursor = null, inviteListPaged = false;
let inviteOpenState = null, inviteOpenRequest = 0;
let scopeMask=null, scopeCheck=null, scopeEpoch=0;
let pendingCustomerSignOut=null;
const verifiedOwner = () => state.user?.emailVerified === true ? state.user.id : null;
// On return to an ordinary signed-in dashboard, protect the previous account
// while checking the current cookie. A same-account return keeps unsaved input
// untouched; a changed account clears the old view before displaying anything.
function clearCustomerDraftView() {
  releaseDesignSwitchLock(designSwitchLock);designSwitchUI?.dispose();calendarReviewUI?.dispose();aliasReadbackUI?.dispose();aliasPublicationPending=null;
  clearGuestbookOwner();
  rsvpAggregateUI?.clear();
  clearPublicationExpiry();
  clearTimeout(state.timer);state.timer=null;state.choosing++;state.inv=null;state.invites=[];state.order=null;state.publication=null;state.previews=[];state.publicationUncertain=false;state.dirty=false;state.flight=null;state.saveConflict=null;state.conflictRetained=null;state.paymentCheckNeedsRetry=false;
  inviteListRequest++;inviteListStatus='idle';inviteListOwner=null;inviteListCursor=null;inviteListPaged=false;inviteOpenRequest++;inviteOpenState=null;
  $('draft-form').reset();$('section-list').replaceChildren();$('preview-list').replaceChildren();$('publication-link').replaceChildren();$('private-preview').removeAttribute('href');$('account-email').textContent='';
  accountPanel(false);renderInvites();renderEditor();
}
function scopeControls() {
  if(!$('customer-scope-check')){
    const box=element('div','','studio-notice');box.id='customer-scope-check';box.hidden=true;
    const note=element('p');note.id='customer-scope-status';note.setAttribute('role','status');box.append(note);
    const retry=element('button','Retry account check','studio-button');retry.type='button';retry.id='customer-scope-retry';retry.hidden=true;retry.addEventListener('click',()=>void revalidateDashboardScope({renew:true}));box.append(retry);$('studio-boot').after(box);
  }
  return {box:$('customer-scope-check'),note:$('customer-scope-status'),retry:$('customer-scope-retry')};
}
function maskCustomerScope() {
  clearGuestbookOwner();
  rsvpAggregateUI?.clear();
  if(!scopeMask){
    const parts=[$('workspace'),$('account')];scopeMask={focus:document.activeElement,parts:parts.map(el=>({el,visibility:el.style.visibility,inert:el.inert,aria:el.getAttribute('aria-hidden')}))};
    for(const {el} of scopeMask.parts){el.style.visibility='hidden';el.inert=true;el.setAttribute('aria-hidden','true');}
  }
  const {box,note,retry}=scopeControls();note.textContent=pendingCustomerSignOut?'Signing out…':'Checking your account…';retry.hidden=true;show(box,true);
  clearSuggestionStatus();
  renderOrdinaryPublicOffer();renderLocalOfferReview();
  designCopyUI?.render();designSwitchUI?.render();calendarReviewUI?.render();planningUI?.render();renderCustomerRegistration();aliasReadbackUI?.render();
}
function unmaskCustomerScope(restoreFocus=true) {
  if(scopeMask){const old=scopeMask;scopeMask=null;for(const {el,visibility,inert,aria} of old.parts){el.style.visibility=visibility;el.inert=inert;if(aria===null)el.removeAttribute('aria-hidden');else el.setAttribute('aria-hidden',aria);}
    if(restoreFocus&&old.focus?.isConnected&&(document.activeElement===document.body||document.activeElement?.id==='customer-scope-retry'))old.focus.focus({preventScroll:true});
  }
  show($('customer-scope-check'),false);
  renderOrdinaryPublicOffer();renderLocalOfferReview();
  designCopyUI?.render();designSwitchUI?.render();calendarReviewUI?.render();planningUI?.render();renderCustomerRegistration();aliasReadbackUI?.render();
  renderGuestbookOwner();rsvpAggregateUI?.render();
}
async function revalidateDashboardScope({renew=false}={}) {
  if(pendingCustomerSignOut)return false;
  const owner=verifiedOwner();if(!owner||guestNaadu||founderEntry||studioEntry||adminEntry)return true;
  if(renew)scopeEpoch++;
  const epoch=scopeEpoch;
  if(scopeCheck?.epoch===epoch)return scopeCheck.promise;
  maskCustomerScope();
  const current=()=>epoch===scopeEpoch&&verifiedOwner()===owner;
  const job=(async()=>{
    try{
      const result=await api('/api/auth/get-session');
      if(epoch!==scopeEpoch)return false;
      if(!current()){unmaskCustomerScope(false);return false;}
      if(result?.user?.id===owner&&result.user.emailVerified===true){unmaskCustomerScope(true);return true;}
      clearCustomerDraftView();show($('workspace'),false);unmaskCustomerScope(false);
      await loadSession(result??null);if(epoch===scopeEpoch)tell('status','Your account changed. Only the current account is shown.');return false;
    }catch(error){
      if(epoch!==scopeEpoch)return false;
      if(!current()){unmaskCustomerScope(false);return false;}
      if(error instanceof ApiError&&error.status===401){clearCustomerDraftView();show($('workspace'),false);unmaskCustomerScope(false);await loadSession(null);if(epoch===scopeEpoch)tell('status','Sign in again to continue.');return false;}
      const {box,note,retry}=scopeControls();note.textContent='Could not verify your account. Your previous work is kept hidden until the check succeeds.';retry.hidden=false;show(box,true);return false;
    }
  })();scopeCheck={epoch,promise:job};
  try{return await job;}finally{if(scopeCheck?.promise===job)scopeCheck=null;}
}
const ordinaryVerifiedDashboard=()=>verifiedOwner()&&!guestNaadu&&!founderEntry&&!studioEntry&&!adminEntry;
let customerGuestbookOwnerMount=null;
function localGuestbookOwnerPanel(){
  const panel=$('customer-guestbook-owner');
  return panel&&panel.dataset.localOrigin===location.origin&&/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin)?panel:null;
}
function guestbookOwnerContext(){
  const inv=state.inv,owner=verifiedOwner();
  if(!localGuestbookOwnerPanel()||!inv||!ordinaryVerifiedDashboard()||!owner||scopeMask||document.hidden||
    !state.features.catalogueConfirmed||catalogueStatus!=='ready'||state.features.teamTestCheckoutOnly||knownTeamContext||formalCandidate(inv)||inv.ordinaryCapabilityOwner!==owner||
    inv.ordinaryCapabilitySelection!==state.choosing||typeof inv.id!=='string'||!/^[-\w]+$/.test(inv.id))return null;
  // The saved detail's existing exact owner and selection provenance is not a
  // guestbook permission. The existing endpoint checks readiness, direct
  // ownership, current publication and policy. No ordinary capability inferred.
  return {inv,owner,epoch:scopeEpoch,selection:state.choosing};
}
function sameGuestbookOwnerContext(a,b){
  return Boolean(a&&b&&a.inv===b.inv&&a.owner===b.owner&&a.epoch===b.epoch&&a.selection===b.selection);
}
function clearGuestbookOwner(){
  const mounted=customerGuestbookOwnerMount;customerGuestbookOwnerMount=null;
  mounted?.dispose?.(); // clear increments request sequence; late data cannot render
  const panel=localGuestbookOwnerPanel();if(!panel)return;
  const content=$('customer-guestbook-content'),open=$('customer-guestbook-open');
  content.replaceChildren();content.hidden=true;
  open.setAttribute('aria-expanded','false');open.textContent='Show guestbook';
  $('customer-guestbook-status').textContent='';panel.hidden=true;
}
function renderGuestbookOwner(){
  const panel=localGuestbookOwnerPanel();if(!panel)return;
  const c=guestbookOwnerContext();
  if(customerGuestbookOwnerMount&&!sameGuestbookOwnerContext(c,customerGuestbookOwnerMount.context))clearGuestbookOwner();
  panel.hidden=!c;
}
function toggleGuestbookOwner(){
  const context=guestbookOwnerContext();if(!context){clearGuestbookOwner();return;}
  if(customerGuestbookOwnerMount){clearGuestbookOwner();renderGuestbookOwner();return;}
  const mount=globalThis.shubhaveleLocalOwnerGuestbookMount,content=$('customer-guestbook-content'),open=$('customer-guestbook-open');
  if(typeof mount!=='function'){$('customer-guestbook-status').textContent='Guestbook is unavailable. Refresh this page and try again.';return;}
  if(!sameGuestbookOwnerContext(context,guestbookOwnerContext()))return;
  try {
    const dispose=mount(content,{view:'owner',id:context.inv.id,account:context.owner,invitation:plain(context.inv.draft?.title)||'Untitled invitation',locale:'en',subscribe:()=>()=>{}});
    if(typeof dispose!=='function')throw Error('Local guestbook mount unavailable');
    customerGuestbookOwnerMount={context,dispose};
    $('customer-guestbook-status').textContent='';content.hidden=false;open.setAttribute('aria-expanded','true');open.textContent='Hide guestbook';
  } catch {clearGuestbookOwner();renderGuestbookOwner();$('customer-guestbook-status').textContent='Guestbook is unavailable. Refresh this page and try again.';}
}
function dashboardScopeEvent(){if(ordinaryVerifiedDashboard())void revalidateDashboardScope({renew:true});}
function dashboardScopePause(){if(ordinaryVerifiedDashboard()){scopeEpoch++;maskCustomerScope();}}
window.addEventListener('focus',dashboardScopeEvent);
window.addEventListener('pagehide',dashboardScopePause);
window.addEventListener('pageshow',event=>{if(event.persisted){if(pendingCustomerSignOut?.completed)pendingCustomerSignOut=null;dashboardScopeEvent();}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')dashboardScopeEvent();else dashboardScopePause();});
function newCreateIntentId() {
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
let suggestionStatusProjection = null, suggestionStatusLoading = false, suggestionStatusRevision = 0;
function captureSuggestionStatus(inv, marker, owner, selection, epoch, revision) {
  inv.suggestionStatus = marker != null && owner && ordinaryVerifiedDashboard() && !formalCandidate(inv) &&
    owner === verifiedOwner() && selection === state.choosing && epoch === scopeEpoch && revision === suggestionStatusRevision && !scopeMask
    ? {marker, owner, selection, epoch} : null;
}
function clearSuggestionStatus() {
  suggestionStatusRevision++;
  if (state.inv) state.inv.suggestionStatus = null;
  renderSuggestionStatus();
}
function renderSuggestionStatus() {
  const panel=$('customer-suggestion-status-panel'), heading=$('customer-suggestion-status-heading'), rows=$('customer-suggestion-status-rows');
  if (!panel || !heading || !rows) return;
  show(panel,false); heading.textContent=''; rows.replaceChildren();
  const inv=state.inv, owner=verifiedOwner(), status=inv?.suggestionStatus;
  if (!inv || !ordinaryVerifiedDashboard() || !owner || scopeMask || document.hidden || formalCandidate(inv) ||
      state.dirty || state.flight || state.saveConflict || state.uploading ||
      !status || status.owner!==owner || status.selection!==state.choosing || status.epoch!==scopeEpoch ||
      status.marker?.draftVersion!==inv.version) return;
  if (!suggestionStatusProjection) {
    if (!suggestionStatusLoading) {
      suggestionStatusLoading=true;
      // Optional static module: a missing cached counterpart must not block ordinary editor boot.
      import('./customer-suggestion-status.js').then(module=>{
        if (typeof module.projectCustomerSuggestionStatus !== 'function') return;
        suggestionStatusProjection=module.projectCustomerSuggestionStatus;
        renderSuggestionStatus();
      }).catch(()=>{});
    }
    return;
  }
  const view=suggestionStatusProjection(status.marker,inv.version);
  if (!view) return;
  heading.textContent=view.heading;
  for (const row of view.rows) rows.append(element('li',row.label+': '+row.status));
  show(panel,true);
}
function pendingCreate(owner = verifiedOwner()) {
  if (!owner) return null;
  if (createMemory.has(owner)) return createMemory.get(owner);
  let saved = null;
  try {
    const v = JSON.parse(sessionStorage.getItem(createIntentKey(owner)) || 'null');
    if (v && Object.keys(v).sort().join(',') === 'intentId,templateId' && typeof v.templateId === 'string' && v.templateId.length > 0 && v.templateId.length <= 100 && typeof v.intentId === 'string' && createIntentId.test(v.intentId)) saved = v;
  } catch { /* a new intent must be persisted before sending */ }
  createMemory.set(owner, saved); return saved;
}
function persistCreate(owner, intent) {
  // A reload must not silently allocate another ID after an ambiguous write.
  try { sessionStorage.setItem(createIntentKey(owner), JSON.stringify(intent)); }
  catch { return false; }
  createMemory.set(owner, intent); return true;
}
function clearCreate(owner) {
  createMemory.set(owner, null);
  try { sessionStorage.removeItem(createIntentKey(owner)); } catch { /* a residual marker only replays the same confirmed draft */ }
}
function createDashboardControls() {
  const form = $('create-invite');
  if (!$('create-intent-feedback')) {
    const note = element('p', '', 'studio-small'); note.id = 'create-intent-feedback'; note.setAttribute('role', 'status'); form.append(note);
    const retry = element('button', 'Retry loading designs', 'studio-button'); retry.id = 'catalogue-retry'; retry.type = 'button'; retry.hidden = true;
    retry.addEventListener('click', async () => { if (catalogueStatus === 'loading') return; await loadCatalogue(); if (catalogueStatus === 'ready' && retry.hidden) $('template-select').focus(); else retry.focus(); });
    form.append(retry); $('create-submit').setAttribute('aria-describedby', note.id);
  }
  return { note: $('create-intent-feedback'), retry: $('catalogue-retry') };
}
function renderTemplateSelect() {
  const selector = $('template-select'), submit = $('create-submit'), owner=verifiedOwner();
  if(catalogueChoice&&catalogueChoice.owner!==owner){catalogueChoice=null;selector.value='';}
  if(catalogueStatus==='ready'&&catalogueChoice&&!state.templates.some(t=>t.id===catalogueChoice.id))catalogueChoice=null;
  const selected=selector.value,pending=pendingCreate();
  const remembered=catalogueStatus==='ready'&&ordinaryVerifiedDashboard()&&!scopeMask&&catalogueChoice?.owner===owner?catalogueChoice.id:'';
  const { note, retry } = createDashboardControls();
  selector.replaceChildren();
  if (!state.templates.length) {
    const label = catalogueStatus === 'loading' ? 'Loading designs…' : catalogueStatus === 'error' ? 'Designs couldn’t be checked' : 'No designs available';
    const option = element('option', label); option.value = ''; selector.append(option);
  } else {
    const placeholder = element('option', 'Choose a design'); placeholder.value = ''; selector.append(placeholder);
    const labels={wedding:'Wedding',birthday:'Birthday',housewarming:'Housewarming','baby-shower':'Baby shower','new-year':'New Year'};
    const groups=new Map();
    for (const t of state.templates) {
      const category=Object.hasOwn(labels,t.category)?t.category:'other';
      if(!groups.has(category)){const group=element('optgroup');group.label=labels[category]||'Other designs';groups.set(category,group);selector.append(group);}
      const option = element('option', t.name || t.title || t.label || t.id); option.value = t.id;groups.get(category).append(option);
    }
    const choice = state.templates.some(t=>t.id===selected) ? selected : remembered||preferredTemplate;
    if (choice && state.templates.some(t=>t.id===choice)) selector.value = choice;
  }
  if (pending) {
    if (![...selector.options].some(o=>o.value===pending.templateId)) {const option=element('option', 'Pending selected design');option.value=pending.templateId;selector.append(option);}
    selector.value = pending.templateId;
  }
  selector.disabled = !!pending || catalogueStatus !== 'ready' || createInFlight;
  submit.textContent = createInFlight ? 'Checking draft…' : pending ? 'Check and open draft' : 'Create a draft';
  submit.disabled = createInFlight || catalogueStatus !== 'ready' || !createIntentAvailable || (!pending && !state.templates.length);
  retry.hidden = catalogueStatus === 'ready' && createIntentAvailable;
  retry.disabled = catalogueStatus === 'loading' || createInFlight;
  let text = createNotice;
  if (catalogueStatus === 'loading') text = 'Checking available designs…';
  else if (catalogueStatus === 'error') text = pending ? 'Could not load designs. Keep this pending draft attempt; retry the catalogue before checking it.' : 'Could not load designs. Retry the catalogue; no new draft was started.';
  else if (!createIntentAvailable) text = 'Draft creation can’t be confirmed by this service. Retry when the account service is ready.';
  else if (pending && !createInFlight) text = createNotice || 'A draft attempt is waiting for confirmation. Check and open that same draft; this will not start another.';
  note.textContent = text; show(note, Boolean(text));
}
// Optional local-only offer display. It is deliberately separate from
// updateCheckoutTerms and never sets checkout, payment or entitlement state.
let presentPublicOffer=null,publicOfferReceipt=null,samePublicOfferReceipt=null;
// This is disposable local readback state, never persisted or sent to payment.
let localOfferReview=null;
function localPublicOfferPanel(){
  const panel=$('customer-public-offer');
  return panel&&panel.dataset.localOrigin===location.origin&&/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin)?panel:null;
}
function renderLocalPublicOffer(){
  const panel=localPublicOfferPanel();if(!panel)return;
  const visible=state.user?.emailVerified===true&&!adminEntry&&!state.features.teamTestCheckoutOnly;
  show(panel,visible);
  const values=$('customer-public-offer-values'),status=$('customer-public-offer-status'),refresh=$('customer-public-offer-refresh');
  const model=visible&&state.features.catalogueConfirmed&&catalogueStatus==='ready'&&presentPublicOffer
    ?presentPublicOffer(state.features.publicInvitationOffer,globalThis.shubhavelePublicOfferFormatter):{state:'unavailable'};
  values.replaceChildren();show(values,model.state==='available');
  status.textContent=model.state==='available'?'Current invitation offer.':catalogueStatus==='loading'?'Checking invitation offer…':'Invitation offer unavailable.';
  refresh.disabled=catalogueStatus==='loading';
  if(model.state==='available')appendPublicOfferValues(values,model);
}
function appendPublicOfferValues(values,model){
  if(model.reference!==null){const reference=element('dd');reference.append(element('s',model.reference));values.append(element('dt','Reference price'),reference);}
  values.append(element('dt','Selling price'),element('dd',model.selling),element('dt','Hosting'),element('dd',model.term),element('dt','Tax'),element('dd',model.tax));
}
// The ordinary surface accepts only the current catalogue's strict offer DTO.
// It is entirely inert without it; it never derives price from a test quote,
// establishes publication authority or controls checkout.
function ordinaryPublicOfferPanel(){return $('customer-current-offer');}
function renderOrdinaryPublicOffer(){
  const panel=ordinaryPublicOfferPanel();if(!panel)return;
  const values=$('customer-current-offer-values');
  const localNote=$('customer-local-offer-display-note');
  if(localNote){localNote.textContent='Last displayed offer. Check again for updates; this is not a quote lock.';localNote.hidden=true;}
  values.replaceChildren();
  const eligible=ordinaryVerifiedDashboard()&&!scopeMask&&!state.features.teamTestCheckoutOnly&&
    state.features.catalogueConfirmed&&catalogueStatus==='ready'&&presentPublicOffer;
  const model=eligible?presentPublicOffer(state.features.publicInvitationOffer,globalThis.shubhavelePublicOfferFormatter):{state:'unavailable'};
  const visible=model.state==='available';
  show(values,visible);show(panel,visible);
  if(visible)appendPublicOfferValues(values,model);
  if(localNote&&localOfferReviewPanel())localNote.hidden=!visible;
}
function localOfferReviewPanel(){
  const panel=$('customer-local-offer-review');
  return panel?.dataset.localOrigin===location.origin&&/^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin)?panel:null;
}
function offerReviewScope(){
  const inv=state.inv,owner=verifiedOwner();
  if(!localOfferReviewPanel()||!inv||!owner||!ordinaryVerifiedDashboard()||scopeMask||document.hidden||
    state.features.teamTestCheckoutOnly||knownTeamContext||formalCandidate(inv)||inv.draft?.templateId!=='naadu'||
    inv.ordinaryCapabilityOwner!==owner||inv.ordinaryCapabilitySelection!==state.choosing||
    !Number.isSafeInteger(inv.version)||inv.version<1||state.dirty||state.flight||state.saveConflict||state.uploading||
    $('save-state')?.dataset.saveStatus!=='saved')return null;
  // Reuse the existing exact compiled/current native Naadu V1 descriptor.
  // The legacy empty draft may omit stored pins; mountedNaaduCapability
  // already holds malformed or mismatched pins. This is not eligibility.
  const capability=mountedNaaduCapability(inv);
  if(!capability)return null;
  return {inv,owner,epoch:scopeEpoch,selection:state.choosing,version:inv.version,
    draftJSON:JSON.stringify(inv.draft),capabilityJSON:JSON.stringify(capability)};
}
function sameOfferReviewScope(a,b){
  return Boolean(a&&b&&a.inv===b.inv&&a.owner===b.owner&&a.epoch===b.epoch&&a.selection===b.selection&&
    a.version===b.version&&a.draftJSON===b.draftJSON&&a.capabilityJSON===b.capabilityJSON);
}
function currentOfferReviewReceipt(){
  if(!state.features.customerOfferReview||!state.features.catalogueConfirmed||catalogueStatus!=='ready'||
    state.features.checkoutEnabled||state.features.paymentCheckEnabled||state.features.sandboxPrice!==null||
    typeof publicOfferReceipt!=='function'||typeof samePublicOfferReceipt!=='function')return null;
  return publicOfferReceipt(state.features.publicInvitationOffer,state.features.customerOfferReview,globalThis.shubhavelePublicOfferFormatter);
}
function renderLocalOfferReview(){
  const panel=localOfferReviewPanel();if(!panel)return;
  const scope=offerReviewScope(),receipt=currentOfferReviewReceipt(),review=localOfferReview;
  if(review&&(!sameOfferReviewScope(review.scope,scope)||review.catalogue!==catalogueRequest||
    (review.phase!=='pending'&&review.receipt&&!samePublicOfferReceipt?.(review.receipt,receipt))))localOfferReview=null;
  const phase=localOfferReview?.phase;
  const visible=Boolean(scope&&(receipt||phase==='pending'||phase==='unavailable'));
  show(panel,visible);
  $('customer-local-offer-review-check').disabled=!visible||!receipt||phase==='pending'||phase==='draft-changed';
  $('customer-local-offer-review-status').textContent=!visible?'':phase==='pending'?'Checking the current offer and saved draft…':
    phase==='checked'?'Offer checked for this saved draft. No payment is available here.':
    phase==='changed'?'The offer changed. Review the displayed terms, then check again.':
    phase==='draft-changed'?'The saved draft changed. Reload this draft before checking again.':
    phase==='unavailable'?'The current offer could not be confirmed. Reload this page and try again.':'';
}
async function readOfferReviewSession(){
  // This explicit check is read-only and bounded independently of payment.
  const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),10000);
  try{
    const res=await fetch('/api/auth/get-session',{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{Accept:'application/json'},signal:controller.signal});
    if(!res.ok){void res.body?.cancel().catch(()=>{});throw new ApiError(res.status,{});}
    const data=await res.json();if(controller.signal.aborted)throw new ApiError(0,{});
    return data?.user?.emailVerified===true?data.user.id:null;
  }finally{clearTimeout(deadline);}
}
async function checkCurrentLocalOffer(){
  const scope=offerReviewScope(),before=currentOfferReviewReceipt();
  if(!scope||!before||localOfferReview?.phase==='pending')return;
  const job={scope,receipt:before,catalogue:catalogueRequest,phase:'pending'};
  localOfferReview=job;renderLocalOfferReview();
  const current=()=>localOfferReview===job&&job.catalogue===catalogueRequest&&sameOfferReviewScope(scope,offerReviewScope());
  const finish=(phase,receipt=null)=>{
    if(!current())return;job.phase=phase;job.receipt=receipt;renderLocalOfferReview();
  };
  try{
    const firstOwner=await readOfferReviewSession();
    if(!current())return;
    if(firstOwner!==scope.owner){localOfferReview=null;renderLocalOfferReview();void revalidateDashboardScope({renew:true});return;}
    const detail=unwrap(await readOrdinaryDashboardInvitation(scope.inv.id,scope.owner),'invitation');
    if(!current())return;
    if(detail?.id!==scope.inv.id||detail.version!==scope.version||!detail.draft||
      JSON.stringify(cloneDraft(detail.draft))!==scope.draftJSON||
      JSON.stringify(detail.ordinaryCapability)!==scope.capabilityJSON)return finish('draft-changed',currentOfferReviewReceipt());
    if(await readOfferReviewSession()!==scope.owner){
      if(current()){localOfferReview=null;renderLocalOfferReview();void revalidateDashboardScope({renew:true});}return;
    }
    if(!current())return;
    // Read the public offer LAST, after the awaited native detail/owner checks.
    // This prevents an older offer observed before a long detail read from
    // being called checked after a newer publish/withdraw. No lifetime/lock.
    // This action owns exactly one fresh catalogue read.
    if(catalogueStatus==='loading')return finish('unavailable');
    job.catalogue=catalogueRequest+1;
    const refreshed=await loadCatalogue();
    if(!current())return;
    const after=currentOfferReviewReceipt();
    if(!refreshed||!after)return finish('unavailable');
    // No further awaited reads; the check describes this exact response only.
    finish(samePublicOfferReceipt(before,after)?'checked':'changed',after);
  }catch(error){
    if(!current())return;
    if(error instanceof ApiError&&[401,403].includes(error.status)){
      localOfferReview=null;renderLocalOfferReview();void revalidateDashboardScope({renew:true});return;
    }
    if(error instanceof ApiError&&error.status===404)return finish('draft-changed',currentOfferReviewReceipt());
    finish('unavailable');
  }
}
function renderPublicOffer(){renderLocalPublicOffer();renderOrdinaryPublicOffer();renderLocalOfferReview();}
function updateCheckoutTerms(data) {
    state.features.siteTest = data?.siteTest===true && location.origin==='https://shubhavele.life';
    state.features.sandboxPrice = sandboxQuote(data?.sandboxPrice);
    state.features.resumeOnly = data?.resumeOnly === true;
    state.features.testSubscriptionsEnabled = data?.testSubscriptionsEnabled === true;
    state.features.saleEndsAt = data?.saleEndsAt;
    state.features.hostingOffer = data?.hostingOffer;
    if (data?.hostingOffer) {
      const plan = $('hosting-plan');
      plan.replaceChildren(new Option('Choose a plan', ''), new Option(data.hostingOffer.months===12 && data.hostingOffer.starts==='first-publication'
        ? '12 calendar months from first successful publication (India time)'
        : data.hostingOffer.days + (Number(data.hostingOffer.days) === 1 ? ' day' : ' days') + ' from payment confirmation', data.hostingOffer.key));
    }
    state.features.checkoutEnabled = data?.checkoutEnabled === true && state.features.sandboxPrice !== null;
    state.features.paymentCheckEnabled = data?.paymentCheckEnabled === undefined
      ? state.features.checkoutEnabled : data.paymentCheckEnabled === true;
}
function clearCatalogueCapabilities() {
  // A stale account or failed catalogue is not authority to show payment/public actions.
  state.features.catalogueConfirmed = false;
  state.features.teamTestCheckoutOnly = false;
  state.features.sharedPreviewsEnabled = false;
  state.features.privateWoodlandChapterStudy = false;
  updateCheckoutTerms(null);
  delete state.features.publicInvitationOffer;
  delete state.features.customerOfferReview;
  clearGuestbookOwner();
  rsvpAggregateUI?.clear();
  renderPublicOffer();
}
async function loadCatalogue({boot = false, reads = null} = {}) {
  if (catalogueStatus === 'loading') return false;
  const request = ++catalogueRequest, owner = state.user?.id;
  const current = () => request === catalogueRequest && owner === state.user?.id;
  catalogueStatus = 'loading'; createIntentAvailable = false; clearCatalogueCapabilities();
  if (!boot) { renderTemplateSelect(); renderPublication(); renderPreviews(); renderReturnedPublishingShortcut(); }
  // Bound only this ordinary catalogue read, including the response body.
  const controller=reads?.controller ?? new AbortController();
  let timedOut=false;
  const deadline=setTimeout(()=>{timedOut=true;controller.abort();},10000);
  try {
    const siteOffer=location.origin==='https://shubhavele.life'
      ? fetch('/api/site-test/offer',{cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal})
        .then(r=>r.ok?r.json():null).catch(()=>null) : null;
    const res=reads ? await reads.catalogue : await fetch('/api/templates',{
      method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{Accept:'application/json'},signal:controller.signal
    });
    if(!res?.ok){
      void res?.body?.cancel().catch(()=>{});
      throw new ApiError(res?.status ?? 503,{});
    }
    const data=(res.headers.get('content-type')||'').includes('application/json')
      ? await res.json().catch(()=>null) : null;
    if (!current()) return false;
    if(timedOut || !data || typeof data !== 'object' || Array.isArray(data) ||
        !data.templates || typeof data.templates !== 'object') throw new ApiError(timedOut?0:502,{});
    if(siteOffer&&!data.checkoutEnabled&&!data.teamTestCheckoutOnly){
      const offer=(await siteOffer)?.hostingOffer;
      if(!current())return false;
      if(offer?.amountPaisa===199900&&offer.currency==='INR'&&offer.months===12&&offer.calendar==='Asia/Kolkata'&&offer.starts==='first-publication'){
        Object.assign(data,{siteTest:true,hostingOffer:offer,checkoutEnabled:true,paymentCheckEnabled:true,sandboxPrice:offer});
      }
    }
    // A previously established team context must not reinterpret an ordinary or malformed response as public authority for the same account.
    if (knownTeamContext && data.teamTestCheckoutOnly !== true) throw new ApiError(502, {});
    const all = data.templates;
    const list = Array.isArray(all) ? all : Object.entries(all || {}).map(([id, meta]) => ({ ...meta, id }));
    state.templates = list.map((t) => ({ ...t, id: plain(t.id || t.templateId || t.slug) })).filter((t) => t.id);
    createIntentAvailable = data?.invitationCreateIntentVersion === 1;
    state.features.privateWoodlandChapterStudy = data?.privateWoodlandChapterStudy === true;
    // Only a successful catalogue response supplies the server's verified team context.
    state.features.teamTestCheckoutOnly = data.teamTestCheckoutOnly === true;
    knownTeamContext = state.features.teamTestCheckoutOnly;
    state.features.sharedPreviewsEnabled = data?.sharedPreviewsEnabled === true;
    updateCheckoutTerms(data); state.features.catalogueConfirmed = true; catalogueStatus = 'ready';
    if((localPublicOfferPanel()||ordinaryPublicOfferPanel())&&!state.features.teamTestCheckoutOnly)state.features.publicInvitationOffer=data.publicInvitationOffer;
    if(localOfferReviewPanel()&&data.customerOfferReview&&data.checkoutEnabled===false&&data.sandboxPrice===null&&
      data.paymentCheckEnabled===false&&!['resumeOnly','hostingOffer','saleEndsAt','testSubscriptionsEnabled','teamTestCheckoutOnly'].some(key=>Object.hasOwn(data,key)))
      state.features.customerOfferReview=data.customerOfferReview;
  } catch (error) {
    if (!current()) return false;
    clearCatalogueCapabilities(); state.templates = []; catalogueStatus = 'error';
  } finally { clearTimeout(deadline); }
  if (!current()) return false;
  if (!boot) renderTemplateSelect();
  renderPublication(); renderPreviews(); renderReturnedPublishingShortcut();
  renderPublicOffer();
  renderGuestbookOwner();rsvpAggregateUI?.render();
  // Catalogue recovery changes only selected editor presentation, not the draft or form controls.
  const inv = state.inv;
  if (catalogueStatus === 'ready' && inv && ordinaryVerifiedDashboard() && inv.formalOwnerId === verifiedOwner() && !formalCandidate(inv)) renderEditorCategoryLabels(inv);
  return catalogueStatus === 'ready';
}
if(localPublicOfferPanel()||ordinaryPublicOfferPanel()){
  // Both the formatter and presenter may arrive in either order; rerender
  // always uses the latest successfully confirmed catalogue state.
  window.addEventListener('shubhavele-public-offer-formatter-ready',renderPublicOffer);
  import('./customer-public-offer.js').then(module=>{
    presentPublicOffer=module.presentCustomerPublicOffer;publicOfferReceipt=module.customerPublicOfferReviewReceipt;
    samePublicOfferReceipt=module.sameCustomerPublicOfferReceipt;renderPublicOffer();
  }).catch(()=>renderPublicOffer());
  if(localPublicOfferPanel())$('customer-public-offer-refresh').addEventListener('click',()=>void loadCatalogue());
  if(localOfferReviewPanel())$('customer-local-offer-review-check').addEventListener('click',()=>void checkCurrentLocalOffer());
  renderPublicOffer();
}
function invitationListControls() {
  if (!$('invite-list-feedback')) {
    const box = $('invite-list').parentElement, note=element('p','','studio-small');note.id='invite-list-feedback';note.setAttribute('role','status');box.append(note);
    const retry=element('button','Retry invitations','studio-button');retry.id='invite-list-retry';retry.type='button';retry.hidden=true;box.append(retry);
    const more=element('button','Load older saved drafts','studio-button');more.id='invite-list-more';more.type='button';more.hidden=true;box.append(more);
    const refresh=element('button','Refresh saved drafts','studio-button');refresh.id='invite-list-refresh';refresh.type='button';refresh.hidden=true;box.append(refresh);
    const openNote=element('p','','studio-small');openNote.id='invite-open-feedback';openNote.setAttribute('role','status');openNote.hidden=true;box.append(openNote);
    const openRetry=element('button','Retry opening draft','studio-button');openRetry.id='invite-open-retry';openRetry.type='button';openRetry.hidden=true;box.append(openRetry);
    const reopen=element('button','Reload selected draft','studio-button');reopen.id='invite-reopen';reopen.type='button';reopen.hidden=true;box.append(reopen);
    // Keep current-list recovery and selection status visible before a long
    // stack of records; older-page navigation belongs after those records.
    const actions=element('div','','studio-actions');actions.append(refresh,reopen,retry);
    $('invite-list').before(note,actions,openNote,openRetry);
    retry.addEventListener('click',async()=>{
      const owner=verifiedOwner(),focused=document.activeElement===retry;
      try{await loadInvites();}catch{/* inline retry state */}
      if(owner!==verifiedOwner()||!focused||![retry,document.body].includes(document.activeElement))return;
      if(retry.hidden){const list=$('invite-list');(list.querySelector('button')||$('invite-list-title')).focus();}else retry.focus();
    });
    // An explicit list read may disable its initiating button and blur it
    // to BODY. Only restore focus if the customer has not navigated away.
    function watchListReadNavigation(control){
      let moved=false;
      const watchFocus=event=>{if(![control,document.body].includes(event.target))moved=true;};
      const watchPointer=()=>{moved=true;};
      const watchKey=event=>{if(['Tab','PageUp','PageDown','Home','End','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(event.key))moved=true;};
      document.addEventListener('focusin',watchFocus);
      document.addEventListener('pointerdown',watchPointer,true);
      document.addEventListener('wheel',watchPointer,true);
      document.addEventListener('keydown',watchKey,true);
      return {moved:()=>moved,stop(){
        document.removeEventListener('focusin',watchFocus);
        document.removeEventListener('pointerdown',watchPointer,true);
        document.removeEventListener('wheel',watchPointer,true);
        document.removeEventListener('keydown',watchKey,true);
      }};
    }
    more.addEventListener('click',async()=>{
      const owner=verifiedOwner(),epoch=scopeEpoch,selection=state.choosing,request=inviteListRequest+1;
      const focused=document.activeElement===more,seen=new Set(state.invites.map(valueId));
      let loaded=false;
      const navigation=watchListReadNavigation(more);
      try{loaded=await loadInvites({more:true});}catch{/* keep the page and exact retry cursor */}
      finally{navigation.stop();}
      if(!focused||navigation.moved()||!owner||owner!==verifiedOwner()||epoch!==scopeEpoch||selection!==state.choosing||request!==inviteListRequest||scopeMask||![more,document.body].includes(document.activeElement))return;
      if(loaded){const first=[...$('invite-list').querySelectorAll('button[data-id]')].find(b=>!seen.has(b.dataset.id));(first||(!more.hidden?more:$('invite-list-title'))).focus();}
      else if(!more.hidden)more.focus();
    });
    refresh.addEventListener('click',async()=>{
      const owner=verifiedOwner(),epoch=scopeEpoch,selection=state.choosing,request=inviteListRequest+1;
      const focused=document.activeElement===refresh;
      let loaded=false;
      const navigation=watchListReadNavigation(refresh);
      try{loaded=await loadInvites();}catch{/* adjacent retry */}
      finally{navigation.stop();}
      if(!focused||navigation.moved()||!owner||owner!==verifiedOwner()||epoch!==scopeEpoch||selection!==state.choosing||request!==inviteListRequest||scopeMask||![refresh,document.body].includes(document.activeElement))return;
      const destination=loaded?refresh:inviteListStatus==='error'?retry:null;
      if(destination?.isConnected&&!destination.hidden&&!destination.disabled)destination.focus();
    });
    openRetry.addEventListener('click',async()=>{
      const t=inviteOpenState,owner=verifiedOwner(),focused=document.activeElement===openRetry;
      if(!owner||t?.owner!==owner)return;
      let moved=false;const watch=event=>{if(![openRetry,document.body].includes(event.target))moved=true;};
      document.addEventListener('focusin',watch);
      try{await openDashboardInvitation(t.id,{reload:t.reload});}
      finally{document.removeEventListener('focusin',watch);}
      if(focused&&!moved&&owner===verifiedOwner()&&inviteOpenState?.owner===owner&&inviteOpenState.id===t.id&&inviteOpenState.status==='error'&&[openRetry,document.body].includes(document.activeElement))openRetry.focus();
    });
    reopen.addEventListener('click',()=>{if(state.inv)void openDashboardInvitation(state.inv.id,{reload:true});});
    $('invite-list-title').tabIndex=-1;
  }
  return {note:$('invite-list-feedback'),retry:$('invite-list-retry'),more:$('invite-list-more'),refresh:$('invite-list-refresh'),
    openNote:$('invite-open-feedback'),openRetry:$('invite-open-retry'),reopen:$('invite-reopen')};
}
function inviteVersion(item){return Number.isSafeInteger(item?.version)&&item.version>0?item.version:null;}
const savedListTemplate=item=>isVerifiedInvitationListCard(item)?item.draftTemplateId:item?.draft?.templateId;
function newestVerifiedInvite(previous,item){
  return inviteVersion(previous)!==null&&inviteVersion(item)!==null&&previous.version>item.version?previous:item;
}
function upsertVerifiedInvite(item){
  const owner=verifiedOwner(),id=valueId(item);if(!owner||!id)return;
  if(inviteListOwner!==owner){state.invites=[];inviteListOwner=owner;}
  const at=state.invites.findIndex(record=>valueId(record)===id);
  if(at<0)state.invites.unshift(item);else state.invites[at]=newestVerifiedInvite(state.invites[at],item);
}
const validInviteCursor=value=>typeof value==='string'&&/^[0-9]{1,16}:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
async function loadInvites({more=false,reads=null}={}) {
  const owner=verifiedOwner(); if (!owner) return false;
  if(inviteListOwner!==owner){state.invites=[];inviteListOwner=owner;inviteListCursor=null;inviteListPaged=false;}
  if(more&&(!inviteListCursor||inviteListStatus==='loading'||inviteListStatus==='loading-more'))return false;
  if (!more) clearSuggestionStatus(); // List refresh is not an owned-detail status receipt.
  const before=more?inviteListCursor:null,generation=++inviteListRequest;
  inviteListStatus=more?'loading-more':'loading';renderInvites();
  // Bound only this saved-list read, including the response body.
  const controller=reads?.controller ?? new AbortController();
  let timedOut=false;
  const deadline=setTimeout(()=>{timedOut=true;controller.abort();},10000);
  try {
    const path='/api/invitations'+(before?'?before='+encodeURIComponent(before):'');
    const cards = reads && !more ? await reads.cards : null;
    const res = cards?.owner === owner && cards.view === INVITATION_CARDS_VIEW ? await cards.result : await fetch(path,{
      method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{Accept:'application/json','x-invitation-context':encodeURIComponent(owner),'x-invitation-list-view':INVITATION_CARDS_VIEW},signal:controller.signal
    });
    if(!res)throw new ApiError(503,{});
    if([401,403].includes(res.status)){
      void res.body?.cancel().catch(()=>{});
      throw new ApiError(res.status,{});
    }
    // Preserve structured errors such as invitation_account_changed.
    const data=(res.headers.get('content-type')||'').includes('application/json')
      ? await res.json().catch(()=>null) : null;
    if(!res.ok)throw new ApiError(res.status,data);
    if(timedOut||(data==null&&res.status!==204))throw new ApiError(timedOut?0:502,{});
    if(owner!==verifiedOwner()||generation!==inviteListRequest)return false;
    if(data?.ownerId!==owner){state.invites=[];inviteListCursor=null;inviteListPaged=false;throw new ApiError(409,{error:data?.ownerId?'invitation_account_changed':'invitation_list_receipt_missing'});}
    const parsed=parseInvitationListCards(data,owner,before);
    const items=parsed?.items;if(!Array.isArray(items))throw new ApiError(502,{});
    const paged=Object.hasOwn(data,'pageCursor')&&Object.hasOwn(data,'nextCursor');
    if((more&&!paged)||(paged&&(data.pageCursor!==before||(data.nextCursor!==null&&(!validInviteCursor(data.nextCursor)||data.nextCursor===before))||
      items.some(item=>!valueId(item)||inviteVersion(item)===null))))throw new ApiError(502,{});
    const previous=new Map(state.invites.map(item=>[valueId(item),item]));
    const next=more?[...state.invites]:[],seen=new Map(next.map((item,index)=>[valueId(item),index]));
    for(const item of items){
      const id=valueId(item);if(!id)continue;
      const verified=newestVerifiedInvite(previous.get(id),item),at=seen.get(id);
      if(at!==undefined)next[at]=newestVerifiedInvite(next[at],verified);else{seen.set(id,next.length);next.push(verified);}
    }
    // A specifically opened, verified older draft stays reachable when the
    // recent page is refreshed; never put this tab's unsaved edits in the list.
    const selected=state.inv&&previous.get(state.inv.id);
    if(!more&&selected&&!seen.has(state.inv.id))next.unshift(selected);
    state.invites=next;inviteListPaged=paged;inviteListCursor=paged?data.nextCursor:null;inviteListStatus='ready';renderInvites();return true;
  }catch(error){
    if(owner!==verifiedOwner()||generation!==inviteListRequest)return false;
    if(error?.data?.error==='invitation_account_changed'||[401,403].includes(error?.status)){
      state.invites=[];inviteListCursor=null;inviteListPaged=false;maskCustomerScope();void revalidateDashboardScope({renew:true});
    }
    inviteListStatus=more&&inviteListCursor?'more-error':'error';renderInvites();throw error;
  }finally{clearTimeout(deadline);}
}
function renderInviteOpenState(){
  const {openNote,openRetry,reopen}=invitationListControls(),active=inviteOpenState?.owner===verifiedOwner()?inviteOpenState:null;
  openNote.textContent=active?.status==='loading'?'Opening saved draft…':active?.message||'';
  const selected=state.inv;
  if(!active&&selected&&verifiedOwner()&&inviteListOwner===verifiedOwner()&&inviteListStatus==='ready'){
    const saved=inviteVersion(state.invites.find(item=>valueId(item)===selected.id));
    if(saved>selected.version){
      openNote.textContent='A newer draft is saved (version '+saved+'). This tab has version '+selected.version+'. '+
        (state.dirty||state.flight||state.saveConflict?'Resolve your local edits before reloading.':'Choose Reload selected draft to open the latest version.');
    }
  }
  show(openNote,Boolean(openNote.textContent));openRetry.hidden=active?.status!=='error';openRetry.disabled=active?.status==='loading';
  reopen.hidden=!verifiedOwner()||!state.inv;reopen.disabled=active?.status==='loading';
}
function renderInvites() {
  const list=$('invite-list'),{note,retry,more,refresh}=invitationListControls();
  const focusedId=document.activeElement?.closest('#invite-list button[data-id]')?.dataset.id;
  list.replaceChildren();
  const current=Boolean(verifiedOwner()&&inviteListOwner===verifiedOwner()),records=current?state.invites:[];
  const stale=current&&inviteListStatus==='error',moreError=current&&inviteListStatus==='more-error',loading=current&&['loading','loading-more'].includes(inviteListStatus);
  note.textContent=stale?(records.length?'Could not refresh saved invitations. Showing drafts already verified in this tab.':'Could not check saved invitations. Retry to load the list.'):
    moreError?'Could not check older drafts. Retry loading older drafts; previously checked drafts are still here.':
    loading?(inviteListStatus==='loading-more'?'Checking older saved drafts…':'Checking saved invitations…'):
    current&&inviteListStatus==='ready'&&records.length?(inviteListCursor?'More drafts are available.':!inviteListPaged&&records.length>=100?'Older drafts cannot be checked by this service.':''):'';
  show(note,Boolean(note.textContent));retry.hidden=!stale;retry.disabled=loading;
  more.hidden=!current||!inviteListCursor||stale;more.disabled=loading;more.textContent=moreError?'Retry loading older drafts':'Load older saved drafts';
  refresh.hidden=!current||inviteListStatus==='idle';refresh.disabled=loading;
  if(loading)list.setAttribute('aria-busy','true');else list.removeAttribute('aria-busy');
  if(!records.length){if(current&&inviteListStatus==='ready')list.append(element('li','No invitations yet.','studio-small'));renderInviteOpenState();return;}
  const titleFor=item=>plain(item.title||item.draft?.title)||'Untitled invitation';
  const contextFor=item=>{
    const design=plain(item.templateId||item.draft?.templateId),template=state.templates.find(t=>t.id===design);
    const name=plain(template?.name||template?.title||template?.label||design);
    const version=inviteVersion(item),updated=item.updatedAt;
    const date=Number.isSafeInteger(updated)&&updated>0&&Number.isFinite(new Date(updated).getTime())?new Date(updated).toLocaleString():'';
    return [name,version===null?'Saved version unavailable':'Saved draft version '+version,date?'Updated '+date:''].filter(Boolean).join(' · ');
  };
  const titleCounts=new Map(),contextCounts=new Map(),currentIds=[];
  for(const item of records){const id=valueId(item);if(!id)continue;const title=titleFor(item);titleCounts.set(title,(titleCounts.get(title)||0)+1);currentIds.push(id);}
  for(const item of records){
    const title=titleFor(item);
    if(!valueId(item)||!(titleCounts.get(title)>1))continue;
    const key=JSON.stringify([title,contextFor(item)]);
    contextCounts.set(key,(contextCounts.get(key)||0)+1);
  }
  const shortRef=id=>{let length=Math.min(8,id.length);while(length<id.length&&currentIds.some(other=>other!==id&&other.slice(0,length)===id.slice(0,length)))length++;return id.slice(0,length);};
  let restore=null;
  for(const item of records){
    const id=valueId(item);if(!id)continue;
    const title=titleFor(item),li=element('li'),b=element('button');
    b.append(element('span',title,'draft-title'));
    b.type='button';b.dataset.action='open-invite';b.dataset.id=id;
    const design = plain(item.templateId || item.draft?.templateId);
    if (design) b.dataset.design = design;
    if(state.inv?.id===id)b.setAttribute('aria-current','true');
    const edit=element('span','Edit invitation →','draft-action');
    edit.setAttribute('aria-hidden','true');
    b.append(edit);
    const v=inviteVersion(item),duplicate=titleCounts.get(title)>1;
    const context=duplicate?contextFor(item):v===null?'Saved version unavailable':'Saved draft version '+v;
    const sameContext=duplicate&&contextCounts.get(JSON.stringify([title,context]))>1;
    const meta=element('p',context+(sameContext?' · Ref '+shortRef(id):''),'studio-small');
    meta.id='invite-list-meta-'+list.childElementCount;b.setAttribute('aria-describedby',meta.id);
    li.append(b,meta);list.append(li);if(id===focusedId)restore=b;
  }
  if(restore&&!scopeMask&&document.activeElement===document.body)restore.focus({preventScroll:true});
  renderInviteOpenState();
}
async function openDashboardInvitation(id,{reload=false,resumeCard=null}={}){
  if(designSwitchLock||calendarReviewUI?.guardNavigation()===false)return;
  const owner=verifiedOwner(),request=++inviteOpenRequest;
  if(!owner)return;
  if(!reload&&state.inv?.id===id){
    const inv=state.inv;
    // Re-selecting the current draft cancels a pending dashboard selection,
    // without invalidating unrelated operations when no selection is pending.
    if(inviteOpenState?.owner===owner&&inviteOpenState.status==='loading'){state.choosing++;clearGuestbookOwner();rsvpAggregateUI?.clear();planningUI?.render();renderCustomerRegistration();calendarReviewUI?.render();aliasPublicationPending=null;aliasReadbackUI?.render();}
    inviteOpenState=null;renderInviteOpenState();
    // Only an explicit current-card activation resumes the already visible ordinary editor.
    const workspace=$('workspace'),editor=$('editor'),title=$('editor-title'),list=$('invite-list');
    if(resumeCard&&ordinaryVerifiedDashboard()&&!scopeMask&&!document.hidden&&owner===verifiedOwner()&&
      request===inviteOpenRequest&&state.inv===inv&&inv.formalOwnerId===owner&&!formalCandidate(inv)&&
      resumeCard.isConnected&&list?.contains(resumeCard)&&resumeCard.dataset.id===id&&
      resumeCard.getAttribute('aria-current')==='true'&&resumeCard.getClientRects().length&&
      !resumeCard.closest('[hidden],[inert],[aria-hidden="true"]')&&getComputedStyle(resumeCard).visibility==='visible'&&
      workspace&&!workspace.hidden&&!workspace.inert&&editor&&!editor.hidden&&!editor.inert&&title&&
      !title.closest('[hidden],[inert],[aria-hidden="true"]')&&editor.getClientRects().length&&title.getClientRects().length&&
      getComputedStyle(editor).visibility==='visible'&&getComputedStyle(title).visibility==='visible'&&
      [resumeCard,document.body].includes(document.activeElement)){
      title.focus({preventScroll:true});
      editor.scrollIntoView({block:'start',behavior:'instant'});
    }
    return;
  }
  const expectedPick=state.choosing+1;
  const current=()=>owner===verifiedOwner()&&request===inviteOpenRequest;
  inviteOpenState={owner,id,reload,status:'loading'};renderInviteOpenState();
  try{
    const boundedDashboardRead=canBoundOrdinaryDashboardDetail(id,owner);
    const opened=await selectInvitation(id,{reload,boundedDashboardRead,finishConfirmedOrdinaryOpen:boundedDashboardRead});
    if(!current())return;
    if(!opened&&state.choosing===expectedPick)inviteOpenState={owner,id,reload,status:'error',message:'The open draft could not be saved or switched. Finish saving or resolve the conflict, then retry this draft.'};
    else inviteOpenState=null;
  }catch(error){
    if(!current()||state.choosing!==expectedPick)return;
    const message=error?.data?.error==='invitation_read_stale'?'The draft changed while it was loading. Your current saved version is still here. Retry reloading.':
      error?.status===404?'This saved draft is unavailable. Refresh saved drafts or choose another.':
      'This saved draft could not be opened. Your current draft is still here. Check your account or connection and retry.';
    inviteOpenState={owner,id,reload,status:'error',message};
  }finally{if(current())renderInviteOpenState();}
}
// A technical bundle alone is not capability. Only a current verified own
// detail response with the exact local manifest and stored pins can edit.
const formalContract = () => globalThis.shubhaveleFormalV8Contract;
// Mirror the server's broad defensive formal-reference detection, not a
// release decision. Malformed/mixed formal references must not become V1/V4.
const formalCandidate = (inv = state.inv) => {
  const draft=inv?.draft;if(!draft||typeof draft!=='object')return false;
  const pins=draft._versions;
  return Object.hasOwn(draft,'formalBindings')||Object.hasOwn(draft,'_formalReview')||
    pins?.schema===2||pins?.schema==='2'||pins?.template===8||pins?.template==='8'||pins?.renderer===8||pins?.renderer==='8';
};
const formalContext = inv => ({projectId:inv.id,pins:inv.draft._versions,manifest:inv.formalManifest,localEnabled:Boolean(inv.formalManifest),draft:inv.draft});
// Cached pre-formal markup can run the newer stable editor script. A manifest
// and technical bridge do not make missing required controls editable.
const formalShellReady = () => Boolean(formalEditorAvailable && formalContract() && [
  'formal-editor-unavailable','formal-sections-panel','formal-review-panel','formal-review-status',
  'formal-review-check','formal-review-record','formal-sharing-panel','formal-share-controls',
  'formal-permanent-controls','formal-release-note'
].every(id=>$(id)));
const formalAvailable = (inv = state.inv) => Boolean(formalCandidate(inv) && state.inv === inv && !scopeMask && formalShellReady() &&
  verifiedOwner() && verifiedOwner() === inv.formalOwnerId && formalEditorAvailable(formalContext(inv),formalContract()));
let mountedFormal = {inv:null,items:[]}, formalPendingBefore = false, formalNeedsRefresh = false, formalReviewSeq = 0;
const formalPending = () => mountedFormal.inv === state.inv && mountedFormal.items.some(item => item.hasPendingEdits());
function disposeFormal() {
  for (const item of mountedFormal.items) item.dispose();
  mountedFormal = {inv:state.inv,items:[]}; formalPendingBefore=false; formalNeedsRefresh=false;
}
function formalGuard({write=true}={}) {
  if (formalPending()) { tell('status','Apply or cancel the inviting-person edit before continuing.'); return false; }
  if (write && formalCandidate() && !formalAvailable()) { tell('status','This formal version is not available for editing.'); return false; }
  return true;
}
function formalSection(id) {
  return formalCandidate() && Array.isArray(state.inv.draft.formalBindings) && state.inv.draft.formalBindings.some(b=>b?.sectionId===id);
}
function formalPlan(action, options) {
  const inv=state.inv;
  if (!formalAvailable(inv)) return null;
  try {
    const result=planFormalSectionChange(formalContext(inv),formalContract(),action,options);
    inv.draft.sections=result.sections; inv.draft.formalBindings=result.formalBindings;
    return result;
  } catch { tell('error','The formal section could not be changed. Check its inviting people and selected ceremonies. Your edit has not been applied.'); return null; }
}
function refreshFormalControls() {
  if (!formalCandidate()) return;
  if (formalPending()) formalNeedsRefresh=true;
  else renderSections();
}
function refreshFormalFunctionLabel(entry) {
  // The component's function checkbox is keyed by the canonical ceremony ID.
  // A title/visibility edit changes its label, not its selection or identity.
  // Updating just text preserves the next pointer target and staged person DOM.
  if(!formalAvailable())return;
  for(const input of $('section-list').querySelectorAll('[data-formal-function]')){
    if(input.dataset.formalFunction!==entry.id)continue;
    const label=input.nextElementSibling;
    if(label?.tagName==='SPAN')label.textContent=(entry.title||'Untitled function')+(entry.enabled?'':' (hidden)');
  }
}
function renderFormalReview() {
  const inv=state.inv, enabled=formalAvailable(inv), panel=$('formal-review-panel');
  show(panel, enabled);
  if (!enabled) return;
  const current=!state.dirty&&!state.flight&&!state.saveConflict&&!formalPending();
  const result=inv.formalReview?.version===inv.version ? inv.formalReview : null;
  const phase=current ? result?.state : 'unsaved';
  const messages={unsaved:'Save and apply your edits before reviewing this version.',checking:'Checking the saved version…',
    recording:'Recording your review…',reviewed:'Review recorded for this saved version. Later edits need another review.',
    'needs-review':'Review needed for this saved version.', 'needs-edit':'Complete the visible formal invitation details before recording a review.',
    'not-required':'No visible formal invitation requires review in this saved version.',
    stale:'The saved version changed. Use Reload selected draft before reviewing.', unavailable:'Review status is unavailable. Check again when ready.'};
  const message=messages[phase] || 'Check review status for this saved version.';
  if($('formal-review-status').textContent!==message)$('formal-review-status').textContent=message;
  $('formal-review-check').disabled=!current||phase==='checking'||phase==='recording'||phase==='stale'||Boolean(inv.formalReviewFlight);
  $('formal-review-record').disabled=!current||phase!=='needs-review'||Boolean(inv.formalReviewFlight);
}
const formalReviewPath=(inv)=>invitePath(inv.id)+'/formal-review';
async function refreshFormalReview(record=false) {
  const inv=state.inv, version=inv?.version;
  if (!formalAvailable(inv)||state.dirty||state.flight||state.saveConflict||formalPending()||!Number.isSafeInteger(version)||version<1) return;
  if(inv.formalReviewFlight) return;
  if (record && (inv.formalReview?.version!==version||inv.formalReview.state!=='needs-review')) return;
  const epoch=scopeEpoch, seq=++formalReviewSeq, current=()=>epoch===scopeEpoch&&formalAvailable(inv)&&inv.version===version&&seq===formalReviewSeq&&!state.dirty&&!state.flight&&!state.saveConflict&&!formalPending();
  const attempt={version,state:record?'recording':'checking'}; inv.formalReview=attempt; inv.formalReviewFlight=attempt; renderFormalReview();
  try {
    const data=await api(formalReviewPath(inv)+(record?'':'?draftVersion='+version),record?{method:'POST',json:{draftVersion:version}}:undefined);
    if (!current()) return;
    const shape=data&&typeof data==='object'&&!Array.isArray(data)?Object.keys(data).sort().join(','):'';
    const simple=shape==='draftVersion,state';
    const valid=data?.draftVersion===version && (record
      ? (simple&&['not-required','needs-edit'].includes(data.state) ||
        shape==='draftVersion,receiptId,replayed,state'&&data.state==='review-recorded'&&typeof data.receiptId==='string'&&createIntentId.test(data.receiptId)&&typeof data.replayed==='boolean')
      : simple&&['reviewed','needs-review','not-required','needs-edit'].includes(data.state));
    inv.formalReview={version,state:valid?(data.state==='review-recorded'?'reviewed':data.state):'unavailable'};
  } catch(error) { if(current()) inv.formalReview={version,state:error instanceof ApiError&&error.status===409?'stale':'unavailable'}; }
  finally {
    if(inv.formalReviewFlight===attempt)inv.formalReviewFlight=null;
    if(state.inv===inv&&inv.formalReview===attempt&&!current()) inv.formalReview=null;
    if(state.inv===inv)renderFormalReview();
  }
}
function renderFormalAvailability() {
  const candidate=formalCandidate(), editable=formalAvailable(), unavailable=candidate&&!editable;
  const notice=$('formal-editor-unavailable');
  let cacheNotice=$('formal-editor-cache-unavailable');
  if(unavailable&&!notice&&!cacheNotice){
    cacheNotice=element('p','This formal invitation is unavailable in this editor version. Your saved draft has not been changed. Reload the page to use the current editor.','studio-notice');
    cacheNotice.id='formal-editor-cache-unavailable';cacheNotice.setAttribute('role','status');
    $('draft-form').before(cacheNotice);
  }
  show(notice,unavailable);show(cacheNotice,unavailable&&!notice);
  show($('draft-form'),!candidate||editable);
  show($('customer-edit-actions'),!candidate||editable);
  // The actual older shell has the same two cards and heading associations,
  // but not the new IDs. Hide only those corresponding cards for unreadable
  // formal drafts; ordinary selections restore their existing rendering.
  const sections=$('formal-sections-panel')||$('sections-title')?.closest('section[aria-labelledby="sections-title"]');
  const sharing=$('formal-sharing-panel')||$('sharing-title')?.closest('section[aria-labelledby="sharing-title"]');
  show(sections,!candidate||editable);show(sharing,!candidate||editable);
  if(unavailable) {
    show($('owner-ceremony-panel'),false);$('private-preview').removeAttribute('href');
    const version=inviteVersion(state.inv),versionNote=$('editor-draft-version');
    if(version!==null&&versionNote)versionNote.textContent='Saved draft version '+version+' · Read-only here. Guest-link status is separate.';
  }
  show($('formal-share-controls'),!candidate);show($('formal-permanent-controls'),!candidate);
  // Explicitly suppress old status/action controls if their new wrapper does
  // not exist. The ordinary renderers own their visibility again on selection.
  if(candidate&&!$('formal-share-controls'))show($('share-preview'),false);
  if(candidate&&!$('formal-permanent-controls'))for(const id of ['checkout','refresh-payment','publish','refresh-publication','publication-correction','review-publication-correction'])show($(id),false);
  show($('formal-release-note'),candidate&&editable);
  show($('private-preview-controls'),!candidate||editable);
  renderFormalReview();
}
function canBoundOrdinaryDashboardDetail(id,owner){
  const target=inviteListOwner===owner?state.invites.find(item=>valueId(item)===id):null;
  return Boolean(owner&&owner===verifiedOwner()&&ordinaryVerifiedDashboard()&&!scopeMask&&!formalCandidate()&&
    (isVerifiedInvitationListCard(target)?target.formalCandidate===false:
      target?.draft&&typeof target.draft==='object'&&!formalCandidate(target)));
}
// Bound only known ordinary dashboard saved-detail reads, including the
// confirmed-create handoff after a current list receipt. The global API,
// initial-entry, returned-order and formal candidate paths are unchanged.
async function readOrdinaryDashboardInvitation(id,owner){
  const controller=new AbortController();
  let timedOut=false;
  const deadline=setTimeout(()=>{timedOut=true;controller.abort();},10000);
  try {
    const res=await fetch(invitePath(id),{
      method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',
      headers:{Accept:'application/json','x-invitation-context':encodeURIComponent(owner)},signal:controller.signal
    });
    const data=(res.headers.get('content-type')||'').includes('application/json')
      ? await res.json().catch(()=>null) : null;
    if(!res.ok)throw new ApiError(res.status,data);
    if(timedOut||(data==null&&res.status!==204))throw new ApiError(timedOut?0:502,{});
    return data;
  }catch(error){
    if(timedOut&&!(error instanceof ApiError))throw new ApiError(0,{});
    throw error;
  }finally{clearTimeout(deadline);}
}
async function selectInvitation(id,{order=null,force=false,focusEditor=!force,reload=false,registrationLeave=null,boundedDashboardRead=false,designSwitchReceipt=null,beforeEditorFocus=null,selectionGuard=null,finishConfirmedOrdinaryCreate=false,finishConfirmedOrdinaryOpen=false}={}){
  const switchLock=designSwitchLock;
  if(switchLock&&(!designSwitchReceipt||designSwitchReceipt.token!==switchLock.token||designSwitchReceipt.result?.invitationId!==id||!force||!reload||focusEditor||state.inv!==switchLock.context.inv))return false;
  if(designSwitchReceipt&&!switchLock)return false;
  if(state.uploading){tell('status','Wait for the image upload to finish.');return false;}
  if(!force&&!reload&&state.inv?.id===id&&!order)return true;
  if(!formalGuard({write:false}))return false;
  if(registrationUI&&!registrationUI.guardNavigation(registrationLeave))return false;
  if(planningUI&&!planningUI.guardNavigation())return false;
  if(calendarReviewUI?.guardNavigation()===false)return false;
  const owner=verifiedOwner(),pick=++state.choosing,current=()=>owner===verifiedOwner()&&pick===state.choosing&&(!selectionGuard||selectionGuard());
  aliasPublicationPending=null;
  clearGuestbookOwner();
  rsvpAggregateUI?.clear();
  renderLocalOfferReview();
  clearSuggestionStatus();
  designCopyUI?.render();designSwitchUI?.render();calendarReviewUI?.render();planningUI?.render();renderCustomerRegistration();aliasReadbackUI?.render();
  const initialFocus=document.activeElement;let moved=false;
  const watchFocus=event=>{if(event.target!==initialFocus&&event.target!==document.body)moved=true;};
  document.addEventListener('focusin',watchFocus);
  try{
    if(!force&&state.inv&&!(await ensureSaved()))return false;
    if(!current())return false;
    const suggestionEpoch=scopeEpoch, suggestionRevision=suggestionStatusRevision;
    const boundedOrdinaryDetail=boundedDashboardRead&&canBoundOrdinaryDashboardDetail(id,owner);
    let item;try{item=unwrap(boundedOrdinaryDetail
      ?await readOrdinaryDashboardInvitation(id,owner)
      :await api(invitePath(id),{headers:owner?{'x-invitation-context':encodeURIComponent(owner)}:{}}),'invitation');}catch(error){if(!current())return false;throw error;}
    if(!current())return false;
    // Resolve optional editor tools only on an owned detail. Recheck scope and
    // pending edits after imports just as after the detail response.
    if (formalCandidate(item) && !formalEditorAvailable) {
      ({formalEditorAvailable, planFormalSectionChange, createFormalInvitationEditor} = await import('./formal-invitation-editor.js'));
    }
    if (current() && (item?.designCopy || item?.designSwitch)) await loadDesignCopy();
    if(!current())return false;
    if(!force&&state.inv&&!(await ensureSaved()))return false;
    if(!current())return false;
    if(item?.id!==id||!Number.isInteger(Number(item.version))||!item.draft)throw new ApiError(502,{});
    if(designSwitchReceipt&&(!designSwitchLock||designSwitchLock!==switchLock||scopeMask||document.hidden||scopeEpoch!==switchLock.context.epoch||state.inv!==switchLock.context.inv||state.dirty||state.flight||state.saveConflict||state.uploading||
      Number(item.version)!==designSwitchReceipt.result.version||item.draft.templateId!==designSwitchReceipt.result.templateId))return false;
    // Reload is also a selection: a delayed read of this same draft cannot
    // replace a newer version acknowledged while the read was in flight.
    if(reload&&state.inv?.id===id&&Number(item.version)<Math.max(state.inv.version,
        owner&&inviteListOwner===owner?inviteVersion(state.invites.find(row=>valueId(row)===id))??0:0))throw new ApiError(409,{error:'invitation_read_stale'});
    if(!formalGuard({write:false}))return false;
    state.inv={id,version:Number(item.version),draft:cloneDraft(item.draft),formalManifest:item.formalManifest??null,formalOwnerId:owner,ordinaryCapability:item.ordinaryCapability??null,ordinaryCapabilityOwner:owner,ordinaryCapabilitySelection:pick,designCopy:item.designCopy??null,designCopyOwner:owner,designCopySelection:pick,designSwitch:normalizeCustomerTemplateSwitchMarker(item.designSwitch),designSwitchOwner:owner,designSwitchSelection:pick,planning:item.planning??null,planningOwner:owner,planningSelection:pick,registrationDraft:item.registrationDraft??null,registrationOwner:owner,registrationSelection:pick};
    state.inv.calendarReview=normalizeCalendarReviewMarker(item.calendarReview,id,Number(item.version));
    state.inv.calendarReviewOwner=owner;state.inv.calendarReviewSelection=pick;
    rememberOwnerTiming(state.inv,item.draft);
    captureSuggestionStatus(state.inv,item.suggestionStatus,owner,pick,suggestionEpoch,suggestionRevision);
    publishingReturn=null;
    renderReturnedPublishingShortcut();
    setCheckoutPhoneError();
    state.dirty=false;
    state.saveConflict=null;
    state.conflictRetained=null;
    state.previewKey=null;
    $('share-preview')?.reset();
    state.publishKey=null;
    state.previews=[];
    clearPublicationExpiry();
    state.publication=null;
    state.publicationUncertain=false;
    state.order=order;
    state.orderChecked=Boolean(order);
    state.paymentCheckNeedsRetry=Boolean(order&&!serverPaid(order)&&state.features.paymentCheckEnabled);
    upsertVerifiedInvite(item);
    const shouldFocus=focusEditor&&!moved;
    renderInvites();
    if(beforeEditorFocus){
      // Render selected data synchronously. On the cold owned-link path the
      // existing collection observer is queued by the saved-list redraw.
      // Let it decorate before revealing and scrolling the hidden workspace.
      renderEditor({focus:false});
      await Promise.resolve();
      if(!current())return false;
      const mayFocus=beforeEditorFocus()&&!scopeMask&&!document.hidden;
      if(shouldFocus&&!moved&&mayFocus){
        $('editor-title').focus({preventScroll:true});
        $('editor').scrollIntoView({block:'start',behavior:'instant'});
      }
    }else renderEditor({focus:shouldFocus,beforeFocus:beforeEditorFocus});
    // Existing preview, publication and checkout interfaces remain read-only here.
    if(formalCandidate()) void refreshFormalReview();
    else {
      const ancillary=Promise.all([refreshPreviews(false),refreshPublication(false),order?undefined:refreshCheckout(false)]);
      // Only the exact known ordinary creation or saved-card/reload path
      // has already mounted its verified own detail. Ancillary status may
      // remain unavailable without holding that draft operation.
      const confirmedMountedDraft=(finishConfirmedOrdinaryOpen||(finishConfirmedOrdinaryCreate&&!reload))&&boundedOrdinaryDetail&&!order&&!force&&
        current()&&ordinaryVerifiedDashboard()&&state.inv?.id===id&&state.inv.formalOwnerId===owner&&!$('editor').hidden&&!scopeMask&&!document.hidden;
      if(confirmedMountedDraft)void ancillary.catch(()=>{});
      else await ancillary;
    }
    return current();
  }finally{document.removeEventListener('focusin',watchFocus);}
}
async function createInvite(event) {
  if(designSwitchLock){event.preventDefault();return;}
  event.preventDefault();
  const owner=verifiedOwner();if(!owner||createInFlight||catalogueStatus!=='ready'||!createIntentAvailable)return;
  const sameOwner=()=>verifiedOwner()===owner;
  let pending=pendingCreate(owner), firstSend=false, firstNoWrite=false, postError=null;
  const templateId=pending?.templateId||plain(getForm(event.currentTarget).templateId);
  if(!pending&&!state.templates.some(t=>t.id===templateId))return;
  const registrationLeave=registrationUI?.prepareLeave();if(registrationLeave===false)return;
  if(planningUI&&!planningUI.guardNavigation())return;
  if(calendarReviewUI?.guardNavigation()===false)return;
  const createFocused=document.activeElement===$('create-submit');
  createInFlight=true;createNotice='Checking this draft attempt…';clearNotices();renderTemplateSelect();
  try {
    if(state.uploading||!(await ensureSaved())||!sameOwner()){createNotice=pending?'Finish saving the open invitation, then check this same draft attempt.':'Finish saving the open invitation before starting a new draft.';return;}
    const selectionAtStart=state.choosing;
    if(!pending){
      pending={intentId:newCreateIntentId(),templateId};
      if(!persistCreate(owner,pending)){createNotice='A new draft was not started. This tab could not keep a retry reference. Enable browser session storage and try again.';return;}
      firstSend=true;
    }
    // This new route cannot fall back to the legacy non-idempotent creation
    // endpoint. Partial deployments and network failures remain unresolved.
    let receipt;
    try{receipt=await api('/api/invitations/create-intent',{method:'POST',json:{templateId:pending.templateId,createIntentId:pending.intentId,expectedOwnerId:owner}});}
    catch(error){postError=error;throw error;}
    const result=unwrap(receipt,'invitation');
    if(!sameOwner())return;
    const id=valueId(result);
    if(!id||result.createIntentId!==pending.intentId||result.templateId!==pending.templateId)throw new ApiError(502,{});
    let fresh=false;
    try{fresh=await loadInvites();}catch{/* explicit list recovery remains visible */}
    if(!sameOwner())return;
    if(state.choosing!==selectionAtStart){createNotice='This draft is confirmed. Check and open it when you are ready.';return;}
    const knownCreated=fresh&&inviteListOwner===owner?state.invites.find(item=>valueId(item)===id):null;
    const boundedDashboardRead=Boolean(savedListTemplate(knownCreated)===pending.templateId&&canBoundOrdinaryDashboardDetail(id,owner));
    await selectInvitation(id,{registrationLeave,boundedDashboardRead,finishConfirmedOrdinaryCreate:boundedDashboardRead});
    if(!sameOwner()||state.inv?.id!==id)return;
    clearCreate(owner);createNotice='';
    if(!fresh)tell('status','Your draft is open. Retry the invitation list to refresh the other saved drafts.');
  }catch(error){
    if(!sameOwner())return;
    // A readback may refresh the list, but never guess which draft belongs to
    // this attempt. Only a receipt for the same stable intent resolves it.
    if(pending){const verified=await revalidateDashboardScope({renew:true});if(verified&&sameOwner()){try{await loadInvites();}catch{/* inline list retry */}}}
    if(!sameOwner())return;
    const code=plain(error?.data?.error), data=error?.data;
    const noWrite=error===postError&&error instanceof ApiError&&error.status===400&&
      code==='create_intent_template_unavailable'&&data.noWrite===true&&data.ownerId===owner&&
      data.templateId===pending?.templateId&&data.createIntentId===pending?.intentId;
    if(noWrite&&firstSend){
      // Only this tab's first send and an exact authenticated no-write receipt
      // permit reselection. Never discard a transport-uncertain prior intent.
      clearCreate(owner);firstNoWrite=true;
      createNotice='That design is no longer available. No draft was started. Choose an available design.';
      await loadCatalogue();
    }else if(noWrite){
      createNotice='That design is no longer available. An earlier draft attempt is still unconfirmed. This check did not start a draft; keep the retry reference and contact support if it cannot be recovered.';
    }else createNotice=code==='create_account_changed'||error?.status===401||error?.status===403
      ?'This draft attempt could not be confirmed. Sign in to the same verified account, then check it again.'
      :'This draft attempt could not be confirmed. Check and open the same draft to recover it; this will not start another.';
  }finally{
    createInFlight=false;
    if(sameOwner()){if(pendingCreate(owner)&&(!createNotice||createNotice==='Checking this draft attempt…'))createNotice='Check and open the same draft to confirm this attempt.';renderTemplateSelect();if(createFocused&&(document.activeElement===document.body||document.activeElement===$('create-submit'))){if(firstNoWrite&&!$('template-select').disabled)$('template-select').focus({preventScroll:true});else if(pendingCreate(owner)&&!$('create-submit').disabled)$('create-submit').focus({preventScroll:true});}}
    else {createNotice='';renderTemplateSelect();}
  }
}
function renderCheckoutPrice(inv, resume, selectPlan) {
  const price = resume ? sandboxQuote(state.order) : state.features.sandboxPrice;
  $('sandbox-price').textContent = price
    ? (resume ? 'Existing checkout: ' : 'Sandbox test only: ') + new Intl.NumberFormat('en-IN', { style: 'currency', currency: price.currency }).format(price.amountPaisa / 100) + '. No real charge.'
    : resume ? 'The saved price is unavailable. Check payment status before paying.' : '';
  const term=resume?state.order?.hostingOffer:state.features.hostingOffer;
  if(price && term?.months===12 && term.calendar==='Asia/Kolkata' && term.starts==='first-publication' &&
      term.amountPaisa===price.amountPaisa && term.currency===price.currency){
    $('sandbox-price').textContent += ' Hosting begins on first successful publication and lasts 12 calendar months (India time).';
  }
  if (selectPlan && !state.features.siteTest && price && inv && Number.isSafeInteger(inv.version)) {
    $('sandbox-price').textContent += ' This order covers one invitation, saved version ' + inv.version +
      '. Payment confirmation queues that version for publication. Later edits stay private until you republish.';
  }
  if(state.features.siteTest&&selectPlan)$('sandbox-price').textContent+=' Only the checkout version will be public.';
  if (selectPlan && state.features.saleEndsAt) {
    $('sandbox-price').textContent += ' New orders close ' + formatTime(state.features.saleEndsAt) + '.';
  }
}
function renderSavedDraftVersion(){
  let node=$('editor-draft-version');
  if(!node){node=element('p','','studio-small');node.id='editor-draft-version';$('save-state').parentElement.after(node);}
  const version=inviteVersion(state.inv);node.textContent=version===null?'Saved draft version unavailable':'Saved draft version '+version+' · Saving won’t publish changes.';
  show(node,Boolean(state.inv));
}
function renderEditorCategoryLabels(inv) {
  const t = state.templates.find((x) => x.id === inv.draft.templateId);
  const name = t?.name || t?.title || t?.label || inv.draft.templateId || 'Your design';
  const housewarming = t?.category === 'housewarming';
  const occasion = housewarming ? 'Housewarming' : t?.category === 'baby-shower' ? 'Baby shower' : '';
  $('chosen-template').textContent = occasion ? name + ' · ' + occasion : name;
  const celebrationsLabel = $('draft-celebrants-label');
  if (celebrationsLabel) celebrationsLabel.textContent = housewarming ? 'Housewarming host names (optional)' : 'Who are we celebrating?';
}
function readRegistrationContext(){
  const inv=state.inv,owner=verifiedOwner();
  if(!inv||!ordinaryVerifiedDashboard()||!owner||formalCandidate(inv)||inv.registrationOwner!==owner||inv.registrationSelection!==state.choosing)return null;
  return {inv,ownerId:owner,invitationId:inv.id,marker:inv.registrationDraft,epoch:scopeEpoch,selection:state.choosing,ready:!scopeMask&&!document.hidden};
}
function currentRegistrationLoadContext(){
  const c=readRegistrationContext(),validate=customerRegistrationPresentation.isRegistrationDraftCapability;
  return c?.ready&&typeof validate==='function'&&validate(c.marker)?c:null;
}
function renderCustomerRegistration(){
  // The original controller owns scoped records, marker revalidation,
  // every navigation/write guard and the actual existing registration panel.
  if(registrationUI){
    try{
      registrationUI.render();
      registrationLoadState='ready';
      show($('customer-registration-load'),false);
      return;
    }catch{
      // Keep the one controller alive (including staged-input/leave guards).
      // Do not remount listeners after an unexpected presentation failure.
      registrationLoadState='reload';
    }
  }
  const c=currentRegistrationLoadContext();
  const panel=$('customer-registration-load'),status=$('registration-load-status'),retry=$('registration-load-retry');
  // Never make actual controls visible until the original controller mounts.
  show($('customer-registration-panel'),false);
  show(panel,Boolean(c));
  if(status)status.textContent=c?(registrationLoadState==='failed'?'Registration drafts couldn’t be loaded. Try again, or save invitation changes before refreshing.':registrationLoadState==='reload'?'Registration drafts couldn’t be displayed. Save any changes and refresh this page.':'Loading private registration drafts…'):'';
  show(retry,Boolean(c&&registrationLoadState==='failed'));
  if(c&&registrationLoadState==='idle')startRegistrationController();
}
function startRegistrationController(){
  if(registrationUI||registrationLoadState==='loading')return;
  registrationLoadState='loading';
  renderCustomerRegistration();
  // Literal same-origin existing optional module. No scope or data captured
  // by this pending resource, and no registration route is called here.
  import('./customer-registration-drafts.js').then(module=>{
    try{
      if(typeof module.createCustomerRegistrationDraftController!=='function')throw Error('Registration drafts controller unavailable');
      const controller=module.createCustomerRegistrationDraftController({readContext:readRegistrationContext,api});
      if(!controller||!['render','prepareLeave','guardNavigation','hasPending'].every(key=>typeof controller[key]==='function'))throw Error('Registration drafts controls unavailable');
      registrationUI=controller;
      registrationLoadState='ready';
    }catch{
      // A factory could have attached some listeners before failing. Never
      // instantiate it a second time in this document; require a reload.
      registrationLoadState='reload';
    }
    renderCustomerRegistration();
  },()=>{
    registrationLoadState='failed';
    // Do not auto-loop a failed import. An explicit user retry may be
    // satisfied by transport; some browsers require a fresh document.
    renderCustomerRegistration();
  });
}

function renderEditor({ focus = false, beforeFocus = null } = {}) {
  setDraftSaveFailure();
  setPrivatePreviewFeedback();
  setPrivatePreviewTitleGuidance(false);
  const inv = state.inv;
  if (inv?.planning) loadPlanning();
  if (formalCandidate(inv) && !formalContract()) window.dispatchEvent(new Event('studio-formal-request'));
  show($('editor'), Boolean(inv));
  show($('empty-editor'), !inv);
  const capability=mountedNaaduCapability(inv);
  const editor=$('editor');if(editor){if(capability)editor.dataset.ordinaryCapability='naadu-v1';else delete editor.dataset.ordinaryCapability;}
  if(capability){
    const form=$('draft-form');
    for(const [name,limit] of Object.entries(capability.fieldLimits)){
      const field=form?.elements.namedItem(name);
      if(field&&(field.tagName==='TEXTAREA'||['text','url'].includes(field.type)))field.maxLength=limit;
    }
  }
  renderSavedDraftVersion();
  renderLocalOfferReview();
  renderSuggestionStatus();
  renderGuestbookOwner();rsvpAggregateUI?.render();
  renderOwnerCeremonies();
  if (!inv) { disposeFormal(); designCopyUI?.render(); designSwitchUI?.render();calendarReviewUI?.render(); planningUI?.render(); renderCustomerRegistration(); aliasReadbackUI?.render(); return; }
  // Only ordinary drafts get the auxiliary wording proof.
  $('chosen-template').dataset.design = formalCandidate(inv) ? '' : plain(inv.draft.templateId);
  renderEditorCategoryLabels(inv);
  for (const field of formFields) $('draft-form').elements.namedItem(field).value = plain(inv.draft[field]);
  ownerDateReady();
  ownerTimeReady();
  ownerMapReady();
  $('cover-file').value = '';
  $('private-preview').href = '/preview/' + encodeURIComponent(inv.id) + '/';
  const chapterStudy = state.features.privateWoodlandChapterStudy && inv.draft.templateId === 'woodland-birthday';
  show($('chapter-study-control'), Boolean(chapterStudy));
  if (chapterStudy && $('chapter-study')) $('chapter-study').href = $('private-preview').href + 'woodland-storybook/chapters/settings/';
  else $('chapter-study')?.removeAttribute('href');
  renderCover();
  renderSections({ resetUndo: true });
  renderPublication();
  renderPreviews();
  renderSaveConflict();
  renderRetainedConflictText();
  renderFormalAvailability();
  designCopyUI?.render();designSwitchUI?.render();calendarReviewUI?.render();planningUI?.render();renderCustomerRegistration();aliasReadbackUI?.render();
  setSave(state.saveConflict ? 'Resolve conflict' : state.dirty ? 'Unsaved changes' : 'Saved');
  const mayFocus = !beforeFocus || (beforeFocus() && !scopeMask && !document.hidden);
  if (focus && mayFocus) {
    $('editor-title').focus({ preventScroll: true });
    $('editor').scrollIntoView({ block: 'start', behavior: 'instant' });
  }
}
function touch() {
  if(designSwitchLock)return;
  if (!state.inv || (formalCandidate()&&!formalAvailable())) return;
  if(formalCandidate()) { formalReviewSeq++; state.inv.formalReview=null; }
  if (state.correctionReview) {
    state.correctionReview = null;
    renderPublicationCorrection();
  }
  state.dirty = true;
  clearSuggestionStatus();
  designCopyUI?.render();designSwitchUI?.render();calendarReviewUI?.render();
  if(formalCandidate())renderFormalReview();
  if (boundSaveConflict()) renderSaveConflict();
  setSave(state.saveConflict ? 'Resolve conflict' : 'Unsaved changes');
  clearTimeout(state.timer);
  if (!state.saveConflict) state.timer = setTimeout(() => { void flushDraft(); }, 650);
}
// Keep pending edits in this tab. A new selection gets a new invitation object.
window.addEventListener('online', () => {
  const inv = state.inv;
  if (inv?.retryOwner && inv.retryOwner === state.user?.id && state.user.emailVerified &&
      state.dirty && !state.flight && !state.saveConflict) void flushDraft();
});
// A successful HTTP status and next version alone do not acknowledge an
// ordinary Save. The existing Worker returns complete canonical content,
// preserving row identities/order while normalizing text and media fields.
function ordinarySaveReceiptMatches(draft,sent) {
  const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  const strings=(value,keys)=>object(value)&&keys.every(key=>typeof value[key]==='string');
  const sameRows=(rows,original,check)=>Array.isArray(rows)&&Array.isArray(original)&&rows.length===original.length&&rows.every((row,index)=>check(row,original[index]));
  // Compare only canonical receipt fields. Match the existing Worker
  // normalizeInvitation string/mapAddress representation (LF, trim and URL
  // href); do not introduce a different validation policy in the editor.
  const canonicalText=value=>plain(value).replace(/\r\n?/g,'\n').trim();
  const sameText=(value,original,keys)=>keys.every(key=>value[key]===canonicalText(original[key]));
  if(!strings(draft,['templateId','coverImageAssetId',...formFields])||draft.templateId!==sent.templateId||draft.coverImageAssetId!==canonicalText(sent.coverImageAssetId))return false;
  if(!sameText(draft,sent,formFields.filter(key=>key!=='mapUrl')))return false;
  const map=canonicalText(sent.mapUrl);
  try { if(draft.mapUrl!==(map?new URL(map).href:''))return false; }
  catch { return false; }
  // Ordinary PUT retains only the server-stored renderer pin. A legacy
  // unpinned draft stays unpinned; the response cannot choose a new renderer.
  if(Object.hasOwn(draft,'_versions')!==Object.hasOwn(sent,'_versions'))return false;
  if(Object.hasOwn(sent,'_versions')&&(!object(draft._versions)||!object(sent._versions)||
    Object.keys(draft._versions).length!==3||
    !['schema','template','renderer'].every(key=>Number.isSafeInteger(draft._versions[key])&&draft._versions[key]===sent._versions[key])))return false;
  if(!sameRows(draft.sections,sent.sections,(row,old)=>
    strings(row,['id','type','title','text','imageAssetId','imageAlt'])&&typeof row.enabled==='boolean'&&
    row.id===old.id&&row.type===old.type&&row.enabled===(old.enabled??true)&&row.imageAssetId===canonicalText(old.imageAssetId)&&
    sameText(row,old,['title','text','imageAlt'])&&
    sameRows(row.images,old.images??[],(photo,prior)=>strings(photo,['assetId','alt'])&&photo.assetId===canonicalText(prior.assetId)&&sameText(photo,prior,['alt']))))return false;
  return draft.templateId!=='naadu'||sameRows(draft.ceremonies,sent.ceremonies??[],(row,old)=>
    strings(row,['id','title','date','time','timeZone','venue'])&&typeof row.enabled==='boolean'&&row.id===old.id&&row.enabled===old.enabled&&
    sameText(row,old,['title','date','time','timeZone','venue']));
}
async function flushDraft() {
  clearTimeout(state.timer);
  if(designSwitchLock)return !state.dirty&&!state.flight&&!state.saveConflict;
  if (!state.inv) return true;
  if (!formalGuard({write:state.dirty})) return false;
  if (state.saveConflict) return false;
  if (state.flight) {
    const ok = await state.flight;
    return ok && (!state.dirty || await flushDraft());
  }
  if (!state.dirty) return true;
  if (!ownerDateReady() || !ownerTimeReady() || !ownerMapReady() || !ownerCeremonyReady()) { setSave('Not saved'); return false; }
  const inv = state.inv, owner = state.user?.id;
  if (!navigator.onLine) {
    inv.retryOwner = owner;
    setSave('Not saved', { sectionRetry: true });
    setDraftSaveFailure('You’re offline. Keep this tab open. We’ll retry when you reconnect.');
    return false;
  }
  const retrying = inv.retryOwner === owner && Boolean(owner);
  delete inv.retryOwner;
  const sent = clone(inv.draft);
  const sentJSON = JSON.stringify(sent);
  const retry = $('draft-save-retry');
  if (retry) retry.disabled = true;
  setSave('Saving…');
  const job = (async () => {
    try {
      let updated;
      try {
        updated = unwrap(await api(invitePath(inv.id), { method: 'PUT', json: { version: inv.version, draft: sent } }), 'invitation');
      } catch (error) {
        // The original PUT may have committed just before the connection dropped.
        // Only the same next server revision can acknowledge this retry.
        // Ordinary saves use the already-required canonical receipt comparison
        // (e.g. trimmed text and URL href); keep formal exact raw equality.
        const current = error instanceof ApiError && error.status === 409 && error.data;
        if (!retrying || current?.error !== 'version_conflict' || current.id !== inv.id ||
            current.version !== inv.version + 1 ||
            (JSON.stringify(current.draft) !== sentJSON &&
             (formalCandidate(inv) || !ordinarySaveReceiptMatches(current.draft,sent)))) throw error;
        updated = current;
      }
      if (updated?.id !== inv.id || !Number.isSafeInteger(updated.version) || updated.version !== inv.version + 1) throw new ApiError(502, {});
      if (!formalCandidate(inv) && !ordinarySaveReceiptMatches(updated.draft,sent)) throw new ApiError(502, {});
      if (state.inv !== inv) return true;
      inv.version = Number(updated.version);
      // A segmented date/time can be incomplete without changing the
      // retained draft value. An older ACK must not acknowledge that input.
      const incompleteOrdinaryTiming=!formalCandidate(inv)&&[...document.querySelectorAll(
        '#draft-form input[type="date"],#draft-form input[type="time"],#owner-ceremony-list input[type="date"],#owner-ceremony-list input[type="time"]'
      )].some(input=>input.validity.badInput);
      const changedDuringSave = JSON.stringify(inv.draft) !== sentJSON || incompleteOrdinaryTiming;
      state.dirty = changedDuringSave;
      if (updated.draft && !changedDuringSave) inv.draft = cloneDraft(updated.draft);
      const acknowledgedDraft=updated.draft&&typeof updated.draft==='object'?updated.draft:sent;
      rememberOwnerTiming(inv,acknowledgedDraft);
      if(mountedNaaduCapability(inv))ownerDateReady();
      upsertVerifiedInvite({...updated,id:inv.id,version:inv.version,draft:acknowledgedDraft,title:plain(acknowledgedDraft.title)});
      renderInvites();renderSavedDraftVersion();
      if (!state.order && state.features.hostingOffer) renderCheckoutPrice(inv, false, true);
      setDraftSaveFailure();
      setSave(state.dirty ? 'Unsaved changes' : 'Saved');
      // A confirmed repair may obsolete only the previous ordinary preview field instruction.
      const feedback=$('private-preview-feedback');
      if(state.flight===job&&state.inv===inv&&owner&&ordinaryVerifiedDashboard()&&verifiedOwner()===owner&&
        inv.formalOwnerId===owner&&!formalCandidate(inv)&&state.choosing===selection&&scopeEpoch===epoch&&
        !scopeMask&&!document.hidden&&!state.dirty&&!state.saveConflict&&!state.uploading&&
        feedback&&!feedback.hidden&&feedback.textContent==='Preview didn’t open. Correct the highlighted field before trying again.'&&
        !document.querySelector('#draft-form [aria-invalid="true"],#owner-ceremony-list [aria-invalid="true"]')&&
        ![...document.querySelectorAll('#draft-form input[type="date"],#draft-form input[type="time"],#owner-ceremony-list input[type="date"],#owner-ceremony-list input[type="time"]')].some(input=>input.validity.badInput)){
        setPrivatePreviewFeedback();
      }
      if (state.dirty) state.timer = setTimeout(() => { void flushDraft(); }, 400);
      return true;
    } catch (error) {
      if (state.inv !== inv || state.user?.id !== owner) return false;
      if (error instanceof ApiError && error.status === 409 && error.data?.error === 'version_conflict') {
        const sameDraft = error.data.id === inv.id;
        state.saveConflict = { inv, owner, field: conflictFieldAt(document.activeElement),
          version: sameDraft || error.data.id == null ? Number(error.data.version) : NaN,
          draft: sameDraft && error.data.draft?.templateId === inv.draft.templateId ? error.data.draft : null };
        setDraftSaveFailure();
        renderSaveConflict({ placeCue: true });
        setSave('Resolve conflict');
      } else {
        const status = error instanceof ApiError ? error.status : 0;
        // Only transient failures can be retried here; validation, access and rate limits need a different action.
        const transient = status === 0 || status === 408 || (status >= 500 && status <= 599);
        if (transient) inv.retryOwner = owner;
        setSave('Not saved', { sectionRetry: transient });
        const message = status === 400 || status === 422
          ? 'Changes couldn’t be saved. Check the invitation fields and try again.'
          : [401, 403, 429].includes(status) ? publicError(error) : 'Changes couldn’t be saved. Try again.';
        setDraftSaveFailure(message + ' Your edits are still in this tab.');
      }
      return false;
    }
  })();
  state.flight = job;
  const selection=state.choosing, epoch=scopeEpoch;
  // This timer changes only the existing receipt copy, never the pending PUT.
  const pendingNotice=ordinaryVerifiedDashboard()&&!formalCandidate(inv)?setTimeout(()=>{
    const receipt=$('save-state');
    if(state.flight===job&&state.inv===inv&&owner&&verifiedOwner()===owner&&
      state.choosing===selection&&scopeEpoch===epoch&&!scopeMask&&!document.hidden&&
      receipt?.dataset.saveStatus==='saving'&&receipt.textContent==='Saving…')
      receipt.textContent='Still saving. Keep this tab open until the save is confirmed.';
  },10000):null;
  try { return await job; }
  finally {
    if(pendingNotice!==null)clearTimeout(pendingNotice);
    if (state.flight === job) {
      state.flight = null;
      renderLocalOfferReview();
      if (retry) retry.disabled = false;
      if(state.inv===inv&&formalCandidate(inv)) { renderFormalReview(); void refreshFormalReview(); }
      if(state.inv===inv){designCopyUI?.render();designSwitchUI?.render();calendarReviewUI?.render();}
    }
  }
}
async function ensureSaved() {
  if(!formalGuard({write:state.dirty}))return false;
  if (!ownerDateReady() || !ownerTimeReady() || (!formalCandidate() && !ownerCeremonyReady())) { setSave('Not saved'); return false; }
  if (state.uploading) { tell('status', 'Wait for image uploads to finish.'); return false; }
  while (state.inv && (state.dirty || state.flight)) {
    if (!(await flushDraft())) return false;
  }
  return !state.saveConflict && formalGuard({write:state.dirty});
}
// Last accepted timing values belong only to the selected invitation object.
// Existing inherited time-only Naadu drafts remain editable under the same
// rule as their ordinary save endpoint; no draft rewrite is implied.
const acknowledgedOwnerTiming = new WeakMap();
function rememberOwnerTiming(inv, draft) {
  acknowledgedOwnerTiming.set(inv, { version: inv.version, date: plain(draft?.eventDate), time: plain(draft?.eventTime) });
}
function ownerDateReady({ focus = false } = {}) {
  const input = $('draft-form')?.elements.namedItem('eventDate'), notice = $('event-date-error');
  const value = plain(state.inv?.draft.eventDate);
  const dateValid = !input?.validity.badInput && (!value || /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000-') && Number.isFinite(Date.parse(value)) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value);
  const time = plain(state.inv?.draft.eventTime), prior = acknowledgedOwnerTiming.get(state.inv);
  const timeInput = $('draft-form')?.elements.namedItem('eventTime');
  const pairInvalid = dateValid && !value && Boolean(time) && ordinaryTimeValid(time,timeInput) && Boolean(prior && prior.version===state.inv?.version && mountedNaaduCapability() && (prior.date || prior.time!==time));
  const valid = dateValid && !pairInvalid;
  if (notice) {
    const message = !dateValid ? 'Enter a valid date with a four-digit year (0001–9999), or leave it blank.' : pairInvalid ? 'Choose a date for this time, or clear the time.' : '';
    show(notice, !valid);
    if (notice.textContent !== message) notice.textContent = message;
  }
  if (input) {
    if (valid) input.removeAttribute('aria-invalid');
    else {
      input.setAttribute('aria-invalid', 'true');
      if (focus) input.focus();
    }
  }
  return valid;
}
// A segmented native time can expose an empty value while incomplete. Keep
// this distinct from an intentionally cleared optional time, just as dates.
function ordinaryTimeValid(value, input) {
  return !input?.validity.badInput && (!value || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));
}
function ownerTimeReady({ focus = false } = {}) {
  const input = $('draft-form')?.elements.namedItem('eventTime'), notice = $('event-time-error');
  const valid = formalCandidate() || ordinaryTimeValid(plain(state.inv?.draft.eventTime), input);
  if (notice) {
    const message = valid ? '' : 'Enter a complete valid time, or clear the time.';
    show(notice, !valid);
    if (notice.textContent !== message) notice.textContent = message;
  }
  if (input) {
    if (valid) input.removeAttribute('aria-invalid');
    else {
      input.setAttribute('aria-invalid', 'true');
      if (focus) input.focus();
    }
  }
  return valid;
}
function optionalMapLinkValid(raw) {
  // Mirror the canonical map address contract before autosave; the Worker stays authoritative.
  if (raw.length > 2048 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw)) return false;
  const value = raw.trim();
  if (!value) return true;
  if (/[\s\\]/u.test(value) || !/^https:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && url.href.length <= 2048;
  } catch { return false; }
}
function ownerMapReady({ focus = false } = {}) {
  const input = $('draft-form')?.elements.namedItem('mapUrl'), notice = $('map-link-error');
  const valid = optionalMapLinkValid(plain(state.inv?.draft.mapUrl));
  if (notice) {
    const message = valid ? '' : 'Enter a valid HTTPS map link without a username or password. Paste the full link, or leave it blank.';
    show(notice, !valid);
    if (notice.textContent !== message) notice.textContent = message;
  }
  if (input) {
    if (valid) input.removeAttribute('aria-invalid');
    else {
      input.setAttribute('aria-invalid', 'true');
      if (focus) input.focus();
    }
  }
  return valid;
}
function formChange(event) {
  if(designSwitchLock)return;
  const input = event.target;
  if (!state.inv || !formFields.includes(input.name) || formalCandidate()&&!formalAvailable()) return;
  const next = input.value;
  // An incomplete native time is not a valid empty draft value. Retain the
  // last complete value in case some other action redraws this form.
  if (input.name === 'eventTime' && !formalCandidate() && input.validity.badInput) {
    ownerTimeReady(); if(mountedNaaduCapability())ownerDateReady(); touch(); return;
  }
  if (input.name === 'title' && plain(next).trim()) setPrivatePreviewTitleGuidance(false);
  const changed = state.inv.draft[input.name] !== next;
  const timingReady = input.name === 'eventDate' ? ownerDateReady : input.name === 'eventTime' && !formalCandidate() ? ownerTimeReady : null;
  const recoveringTiming = timingReady && input.getAttribute('aria-invalid') === 'true';
  state.inv.draft[input.name] = next;
  const ready = !timingReady || timingReady();
  if(input.name==='eventTime'&&mountedNaaduCapability())ownerDateReady();
  if (!changed && ready && !(recoveringTiming && state.dirty)) return;
  if (input.name === 'mapUrl') ownerMapReady();
  touch();
}

function boundSaveConflict() {
  const item = state.saveConflict;
  return item && item.inv === state.inv && state.user?.emailVerified === true && item.owner === state.user.id ? item : null;
}
function conflictFieldAt(control) {
  if (!(control instanceof HTMLElement)) return '';
  const row = control.closest('[data-section], [data-ceremony]');
  if (row?.dataset.section) return 'section:' + row.dataset.section + ':' + control.dataset.field;
  if (row?.dataset.ceremony) return 'ceremony:' + row.dataset.ceremony + ':' + control.dataset.field;
  return control.getAttribute('name') || '';
}
function conflictTextChoices(item) {
  if (!item?.draft) return [];
  const options = [], mine = item.inv.draft, saved = item.draft;
  const add = (key, label, a, b) => {
    if (plain(a) !== plain(b)) options.push({ key, label, mine: plain(a), saved: plain(b) });
  };
  for (const [key, label] of [['title','Invitation title'], ['celebrants','Names'], ['description','Invitation message'],
    ['venue','Venue'], ['address','Address']]) add(key, label, mine[key], saved[key]);
  for (const [group, kind, label, fields] of [
    ['sections','section','Section',[['title','title'],['text','text']]],
    ['ceremonies','ceremony','Ceremony',[['title','name'],['venue','venue']]],
  ]) {
    const former = new Map((Array.isArray(saved[group]) ? saved[group] : []).map(row => [row.id, row]));
    for (const [i, row] of (mine[group] || []).entries()) {
      const other = former.get(row.id);
      if (!other) continue; // Do not compare against a different or deleted row.
      for (const [key, name] of fields) add(kind + ':' + row.id + ':' + key, label + ' ' + (i + 1) + ' ' + name, row[key], other[key]);
    }
  }
  return options;
}
function selectedConflictText(item = boundSaveConflict()) {
  return conflictTextChoices(item).find(row => row.key === $('conflict-field')?.value);
}
function renderConflictText() {
  const mine = $('conflict-my-text'), saved = $('conflict-saved-text'), keep = $('conflict-keep-text');
  if (!mine || !saved || !keep) return;
  const choice = selectedConflictText();
  mine.value = choice?.mine || '';
  saved.value = choice?.saved || '';
  keep.disabled = !choice?.mine;
  if (keep.disabled) keep.checked = false;
}
function placeSaveConflictCue(focused) {
  if (!saveConflictCue || !(focused instanceof HTMLElement) || !focused.matches('input,textarea,select,button[type="submit"]') ||
    !focused.closest('#draft-form, #section-list, #owner-ceremony-list')) return;
  (focused.closest('label') || focused).after(saveConflictCue);
  show(saveConflictCue);
}
function renderSaveConflict({ placeCue = false } = {}) {
  const item = boundSaveConflict(), field = $('conflict-field'), keep = $('conflict-keep-text');
  if (conflictReloadFeedback && conflictReloadFeedback.conflict !== item) {
    conflictReloadFeedback.node.remove();
    conflictReloadFeedback = null;
  }
  show($('conflict'), Boolean(item));
  // Older cached editor markup can still use its explicit reload and overwrite controls.
  if (!field || !keep || !saveConflictCue) return;
  const choices = conflictTextChoices(item), selection = field.value;
  field.replaceChildren(...choices.map(choice => new Option(choice.label, choice.key)));
  const chosen = choices.find(row => row.key === selection) || choices.find(row => row.key === item?.field) || choices[0];
  if (chosen) field.value = chosen.key;
  if (!chosen || field.value !== selection) keep.checked = false;
  show($('conflict-comparison'), Boolean(chosen));
  show($('conflict-no-text'), Boolean(item && !chosen));
  renderConflictText();
  if (placeCue && item) {
    placeSaveConflictCue(document.activeElement);
  } else if (!item) {
    show(saveConflictCue, false);
    $('conflict-cue-home')?.append(saveConflictCue);
  }
}
function renderRetainedConflictText() {
  const retained = state.conflictRetained;
  const item = retained?.inv === state.inv && state.user?.emailVerified === true && retained.owner === state.user.id ? retained : null;
  const label = $('conflict-retained-label'), text = $('conflict-retained-text');
  if (!label || !text) return;
  label.textContent = item?.label || '';
  text.value = item?.mine || '';
  show($('conflict-retained'), Boolean(item));
}

async function resolveConflict(action, initiatingControl = null) {
  const inv = state.inv;
  const conflict = boundSaveConflict();
  if (!inv || !conflict || !formalGuard()) return;
  if (action === 'overwrite') {
    if (!Number.isInteger(conflict.version)) {
      tell('error', 'The saved version couldn’t be read. Use saved version to reload.');
      return;
    }
    if (!window.confirm('Replace the newer saved draft with the edits from this tab? This replaces the whole invitation, including other changes.')) return;
    // The actual invoking choice is about to be hidden by the existing CAS flow.
    // A keyboard handoff is presentation only and cannot authorize another save.
    const owner=verifiedOwner(), selection=state.choosing, epoch=scopeEpoch;
    const current=()=>Boolean(owner && owner===conflict.owner && verifiedOwner()===owner && state.inv===inv
      && state.choosing===selection && scopeEpoch===epoch && !scopeMask && !document.hidden);
    const invokingFocus=Boolean(initiatingControl?.isConnected && (document.activeElement===initiatingControl || document.activeElement===document.body));
    const visible=target=>Boolean(target?.isConnected && target.getClientRects().length && getComputedStyle(target).visibility==='visible' && !target.closest('[inert]'));
    inv.version = conflict.version;
    state.saveConflict = null;
    renderSaveConflict();
    state.dirty = true;
    const receipt=$('save-state');
    let handedOff=false, moved=false;
    const watchFocus=event=>{if(event.target!==receipt)moved=true;};
    if(invokingFocus && current() && visible(receipt)){
      receipt.focus();
      handedOff=document.activeElement===receipt;
      if(handedOff)document.addEventListener('focusin',watchFocus);
    }
    try {
      await ensureSaved();
      const heading=$('conflict-title');
      // A repeated conflict needs a new deliberate choice, not another write.
      // Move focus only if this handoff remains current and the user stayed there.
      if(handedOff && !moved && current() && document.activeElement===receipt && boundSaveConflict() && visible(heading))heading.focus();
    } finally {
      if(handedOff)document.removeEventListener('focusin',watchFocus);
    }
  } else {
    if (state.uploading) { tell('status', 'Wait for the image upload to finish before using the saved version.'); return; }
    const kept = $('conflict-keep-text')?.checked ? selectedConflictText(conflict) : null;
    const warning = kept?.mine ? ' Only the selected text will be kept in this tab for copying.' : '';
    if (!window.confirm('Discard the unsaved edits from this tab and reload the saved draft?' + warning)) return;
    const confirmedDraft = JSON.stringify(inv.draft);
    const isCurrent = () => state.inv === inv && boundSaveConflict() === conflict;
    const suggestionEpoch=scopeEpoch, suggestionSelection=state.choosing, suggestionOwner=verifiedOwner(), suggestionRevision=suggestionStatusRevision;
    let feedback = null;
    if (ordinaryVerifiedDashboard() && !formalCandidate(inv) && !scopeMask && !document.hidden && isCurrent()) {
      // Keep this receipt with the conflict, not the global notices or save state.
      feedback = element('p', '', 'studio-small');
      feedback.id = 'conflict-reload-status';
      feedback.setAttribute('role', 'status');
      $('conflict').append(feedback);
      feedback.textContent = 'Checking the saved version…';
      conflictReloadFeedback = { conflict, node: feedback };
    }
    let remote;
    try { remote = unwrap(await api(invitePath(inv.id),{headers:suggestionOwner?{'x-invitation-context':encodeURIComponent(suggestionOwner)}:{}}), 'invitation'); }
    catch (error) { if (!isCurrent()) return; throw error; }
    finally {
      feedback?.remove();
      if (conflictReloadFeedback?.node === feedback) conflictReloadFeedback = null;
    }
    // A slow read can no longer act on this draft after another choice or more edits.
    if (!isCurrent()) return;
    if (remote?.designCopy || remote?.designSwitch) await loadDesignCopy();
    if (!isCurrent()) return;
    if (state.uploading || JSON.stringify(inv.draft) !== confirmedDraft) {
      tell('error', state.uploading
        ? 'An image upload is still in progress. Your edits are still here. Wait for the upload and choose again.'
        : 'You made more changes while the saved draft was loading. Your edits are still here. Choose again when ready.');
      return;
    }
    if (!remote?.draft || remote.id !== inv.id || !Number.isInteger(Number(remote.version))) throw new ApiError(502, {});
    if(!formalGuard())return;
    inv.formalManifest=remote.formalManifest??null; inv.formalOwnerId=verifiedOwner(); inv.formalReview=null; formalReviewSeq++;
    inv.ordinaryCapability=remote.ordinaryCapability??null;inv.ordinaryCapabilityOwner=verifiedOwner();inv.ordinaryCapabilitySelection=state.choosing;
    inv.designCopy=remote.designCopy??null;inv.designCopyOwner=verifiedOwner();inv.designCopySelection=state.choosing;
    inv.designSwitch=normalizeCustomerTemplateSwitchMarker(remote.designSwitch);inv.designSwitchOwner=verifiedOwner();inv.designSwitchSelection=state.choosing;
    inv.calendarReview=normalizeCalendarReviewMarker(remote.calendarReview,inv.id,Number(remote.version));
    inv.calendarReviewOwner=verifiedOwner();inv.calendarReviewSelection=state.choosing;
    inv.planning=remote.planning??null;inv.planningOwner=verifiedOwner();inv.planningSelection=state.choosing;
    inv.registrationDraft=remote.registrationDraft??null;inv.registrationOwner=verifiedOwner();inv.registrationSelection=state.choosing;
    inv.draft = cloneDraft(remote.draft);
    inv.version = Number(remote.version);
    rememberOwnerTiming(inv,remote.draft);
    captureSuggestionStatus(inv,remote.suggestionStatus,suggestionOwner,suggestionSelection,suggestionEpoch,suggestionRevision);
    state.dirty = false;
    state.saveConflict = null;
    if (kept?.mine) state.conflictRetained = { inv, owner: conflict.owner, label: kept.label, mine: kept.mine };
    upsertVerifiedInvite(remote);renderInvites();renderEditor();void refreshFormalReview();
    (kept?.mine ? $('conflict-retained-heading') : $('editor-title')).focus();
  }
}

function sectionButton(label, action, id) {
  const b = element('button', label, 'studio-button');
  b.type = 'button';
  b.dataset.action = action;
  b.dataset.id = id;
  return b;
}
function labeledInput(labelText, value, { multiline = false, field = '', type = 'text', limit = 160 } = {}) {
  const label = element('label', labelText);
  const input = element(multiline ? 'textarea' : 'input');
  if (!multiline) input.type = type;
  else input.rows = 3;
  if (field) input.dataset.field = field;
  input.value = plain(value);
  input.maxLength = limit;
  label.append(input);
  return [label, input];
}
function ownerCeremonies() {
  return state.inv?.draft.templateId === 'naadu' ? state.inv.draft.ceremonies : null;
}
function ownerCeremonyIssue(ceremony, dateInput, timeInput) {
  const date=plain(ceremony.date);
  if(!formalCandidate()&&(dateInput?.validity.badInput||date&&
    (!/^\d{4}-\d{2}-\d{2}$/.test(date)||date.startsWith('0000-')||
     !Number.isFinite(Date.parse(date))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)))
    return ['date','Enter a valid date with a four-digit year (0001–9999), or leave it blank.'];
  if(!formalCandidate()&&!ordinaryTimeValid(plain(ceremony.time),timeInput))return ['time','Enter a complete valid time, or clear the time.'];
  const zone=plain(ceremony.timeZone).trim();
  if(ceremony.time&&!ceremony.date)return ['date','Choose a date before saving this time.'];
  if(ceremony.time&&!zone)return ['timeZone','Choose a time zone for this time, such as Asia/Kolkata or UTC.'];
  if(zone){
    // Match the canonical ceremony contract; freeform abbreviations and offsets are not named zones.
    const invalid=['timeZone','Enter a named time zone, such as Asia/Kolkata or UTC.'];
    if(!/^(?:UTC|[A-Za-z_][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+)$/.test(zone))return invalid;
    try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{return invalid;}
  }
  return null;
}
function ownerCeremonyReady({focus=false}={}) {
  const box=$('owner-ceremony-error');
  const items=ownerCeremonies()||[];
  const rows=$('owner-ceremony-list')?.children;
  let firstInvalid=null, invalid=false;
  for(const [index,ceremony] of items.entries()){
    const row=rows?.[index],issue=ownerCeremonyIssue(ceremony,row?.querySelector('[data-field="date"]'),row?.querySelector('[data-field="time"]'));
    if(issue)invalid=true;
    const notice=row?.querySelector('[data-ceremony-issue]');
    if(!notice)continue;
    const message=issue?.[1]||'';
    if(notice.textContent!==message)notice.textContent=message;
    show(notice,Boolean(issue));
    for(const field of ['date','time','timeZone']){
      const input=row.querySelector('[data-field="'+field+'"]');
      if(!input)continue;
      if(issue?.[0]===field){
        input.setAttribute('aria-invalid','true');
        input.setAttribute('aria-describedby',notice.id);
        firstInvalid??=input;
      }else{
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
    }
  }
  if(box){
    const message=invalid?'Check the messages in your ceremony list before saving.':'';
    if(box.textContent!==message)box.textContent=message;
    show(box,invalid);
  }
  // Autosave may report a problem but should not interrupt typing elsewhere.
  if(focus)firstInvalid?.focus();
  return !invalid;
}
function renderOwnerCeremonies(focusId) {
  const panel=$('owner-ceremony-panel'),list=$('owner-ceremony-list'),add=$('owner-add-ceremony');
  if(!panel||!list||!add)return;
  const movement=$('owner-ceremony-move-status');
  if(movement)movement.textContent='';
  const items=ownerCeremonies();
  show(panel,Boolean(items));list.replaceChildren();
  if(!items){ownerCeremonyReady();return;}
  const capability=mountedNaaduCapability();
  const limit=capability?.ceremonyLimit??Number(panel.dataset.limit);
  add.disabled=!Number.isSafeInteger(limit)||limit<1||items.length>=limit;
  for(const [index,entry] of items.entries()){
    const n=index+1,row=element('li');row.dataset.ceremony=entry.id;
    const field=(label,key,type='text',limit=160)=>labeledInput('Ceremony '+n+' '+label,entry[key],{field:key,type,limit:capability?.ceremonyFieldLimits[key]??limit})[0];
    const zone=field('time zone','timeZone','text',64);zone.querySelector('input').placeholder='e.g. Asia/Kolkata';
    const toggle=element('label',null,'studio-check'), check=element('input');
    check.type='checkbox';check.checked=entry.enabled===true;check.dataset.field='enabled';
    toggle.append(check,document.createTextNode('Show ceremony '+n));
    const actions=element('div',null,'studio-actions');
    const btn=(label,action,disabled=false)=>{
      const b=element('button',label,'studio-button');b.type='button';b.dataset.ceremonyAction=action;b.disabled=disabled;b.setAttribute('aria-label',label+' ceremony '+n);actions.append(b);
    };
    btn('Move up','up',index===0);btn('Move down','down',index===items.length-1);btn('Remove','remove');
    const issue=element('p',null,'studio-notice studio-error');
    issue.id='owner-ceremony-issue-'+n;issue.dataset.ceremonyIssue='';issue.hidden=true;
    row.append(field('name','title'),field('date','date','date'),zone,field('time','time','time'),field('venue','venue','text',260),toggle,issue,actions);
    list.append(row);
  }
  if(!items.length)list.append(element('li','No ceremonies yet.','studio-small'));
  ownerCeremonyReady();
  if(focusId!==undefined)([...list.children].find(li=>li.dataset.ceremony===focusId)?.querySelector('[data-field="title"]')||add).focus();
}
function ownerCeremonyChange(event) {
  if(designSwitchLock)return;
  if(formalCandidate()&&!formalAvailable())return;
  const input=event.target, row=input.closest('[data-ceremony]'), field=input.dataset.field;
  const entry=ownerCeremonies()?.find(c=>c.id===row?.dataset.ceremony);
  if(!entry||!['title','date','time','timeZone','venue','enabled'].includes(field))return;
  const value=field==='enabled'?input.checked:input.value;
  // Preserve the last complete date/time value across any list redraw.
  if((field==='date'||field==='time')&&!formalCandidate()&&input.validity.badInput){ownerCeremonyReady();touch();return;}
  const ordinaryTiming=(field==='date'||field==='time')&&!formalCandidate();
  const recoveringTiming=ordinaryTiming&&input.getAttribute('aria-invalid')==='true';
  const changed=entry[field]!==value;
  if(changed)entry[field]=value;
  const timingReady=!ordinaryTiming||ownerCeremonyReady();
  if(changed||recoveringTiming&&timingReady&&state.dirty){
    if(!ordinaryTiming)ownerCeremonyReady();
    touch();
    if(field==='title'||field==='enabled')refreshFormalFunctionLabel(entry);
  }
}
// Structural list actions redraw native inputs. Do not discard an incomplete
// date/time segment; the user can complete it or deliberately clear it first.
function ownerCeremonyStructureReady() {
  if(formalCandidate())return true;
  if(![...($('owner-ceremony-list')?.querySelectorAll('input[data-field="date"],input[data-field="time"]')??[])].some(input=>input.validity.badInput))return true;
  ownerCeremonyReady({focus:true});setSave('Not saved');return false;
}
function ownerCeremonyAction(event) {
  if(designSwitchLock)return;
  const button=event.target.closest('button[data-ceremony-action]'), items=ownerCeremonies();
  if(!button||button.disabled||!items||!formalGuard()||!ownerCeremonyStructureReady())return;
  const id=button.closest('[data-ceremony]')?.dataset.ceremony, index=items.findIndex(x=>x.id===id);
  if(index<0)return;
  const action=button.dataset.ceremonyAction;
  let focus=id;
  if(action==='remove'){
    if(!window.confirm('Remove this ceremony from your draft?'))return;
    items.splice(index,1);focus=items[Math.min(index,items.length-1)]?.id||'';
  }else if(action==='up'||action==='down'){
    const next=index+(action==='up'?-1:1);
    if(next<0||next>=items.length)return;
    [items[index],items[next]]=[items[next],items[index]];
    touch();renderOwnerCeremonies();refreshFormalControls();
    const row=[...$('owner-ceremony-list').children].find(li=>li.dataset.ceremony===id);
    const primary=row?.querySelector('[data-ceremony-action="'+action+'"]');
    const alternate=row?.querySelector('[data-ceremony-action="'+(action==='up'?'down':'up')+'"]');
    (primary&&!primary.disabled?primary:alternate)?.focus();
    const movement=$('owner-ceremony-move-status');
    if(movement)movement.textContent='Ceremony moved to position '+(next+1)+' of '+items.length+'.';
    return;
  }else return;
  touch();renderOwnerCeremonies(focus);refreshFormalControls();
}
function addOwnerCeremony() {
  if(designSwitchLock)return;
  const items=ownerCeremonies(), limit=mountedNaaduCapability()?.ceremonyLimit??Number($('owner-ceremony-panel').dataset.limit);
  if(!formalGuard()||!items||!Number.isSafeInteger(limit)||limit<1||items.length>=limit||!ownerCeremonyStructureReady())return;
  const id=uid();items.push({id,enabled:true,title:'',date:'',time:'',timeZone:'',venue:''});
  touch();renderOwnerCeremonies(id);refreshFormalControls();
}
function renderCover() {
  const has = Boolean(state.inv?.draft.coverImageAssetId);
  const label=$('cover-file-label');
  if(label)label.textContent=has ? 'Replace cover image' : 'Add cover image';
  $('cover-status').textContent = has ? 'Cover image attached.' : 'No cover image attached.';
  show($('cover-remove'), has);
}
function sectionFinder(id) { return state.inv?.draft.sections.find((s) => s.id === id); }
let imageUploadFeedback = null;
function renderImageUploadControls() {
  const feedback = imageUploadFeedback?.inv === state.inv ? imageUploadFeedback : null;
  const update = (input, notice, sectionId) => {
    if (!input || !notice) return;
    input.disabled = state.uploading > 0;
    const item = feedback?.sectionId === sectionId ? feedback : null;
    show(notice, Boolean(item));
    notice.classList.toggle('studio-error', item?.error === true);
    const message = item?.message || '';
    if (notice.textContent !== message) notice.textContent = message;
  };
  update($('cover-file'), $('cover-upload-feedback'), '');
  for (const card of $('section-list')?.children || []) {
    update(card.querySelector('[data-field="file"]'), card.querySelector('[data-image-upload-feedback]'), card.dataset.section);
  }
}
function showImageUploadFeedback(inv, sectionId, message, error = false) {
  if (state.inv !== inv) return;
  imageUploadFeedback = { inv, sectionId, message, error };
  renderImageUploadControls();
}
function imageUploadError(error, ordinary = false) {
  if (error instanceof ApiError) {
    if (error.status === 413) return 'This image is too large. Choose a smaller file.';
    if (error.status === 415) return 'We couldn’t read this image or its dimensions are not supported. Choose a valid JPEG, PNG or WebP, or try a smaller copy.';
    if (error.status === 409 && error.data?.error === 'image_limit') {
      return 'This invitation has reached its stored image limit. Removing a photo from the draft won’t make room for another upload.';
    }
  }
  // A missing acknowledgement is not proof that storage did not commit.
  // Keep the explicit native no-write policy rejection and validation/limit
  // guidance; warn only for an ordinary ambiguous response or receipt.
  if (ordinary && (!(error instanceof ApiError) || error.status === 0 || error.status === 408 ||
      (error.status >= 500 && error.status <= 599 && !(error.status === 503 && error.data?.error === 'upload_policy_not_configured')))) {
    return 'Upload not confirmed. Retrying may use another stored image slot.';
  }
  return publicError(error, 'Image upload didn’t finish. Choose the file again to retry.');
}
// Last deletion is private to this mounted draft and tab. Never store it across
// sessions or apply it to a freshly fetched version of the invitation.
let removedSection = null;
function currentSectionUndo() {
  return removedSection && removedSection.inv === state.inv && state.user?.emailVerified === true &&
    removedSection.owner === state.user.id ? removedSection : null;
}
function renderSectionUndo() {
  const entry = currentSectionUndo(), status = $('section-undo-status'), undo = $('undo-section-delete');
  const atLimit = Boolean(entry && state.inv.draft.sections.length >= currentSectionLimit());
  if (status) status.textContent = entry ? atLimit
    ? 'Undo is unavailable because this draft already has 32 sections. Deleting another section replaces the last deletion you can undo.'
    : 'Section deleted. You can undo it in this tab before leaving this invitation.' : '';
  if (undo) undo.disabled = atLimit;
  show($('section-undo'), Boolean(entry));
}
function undoSectionDeletion() {
  if(designSwitchLock)return;
  const entry = currentSectionUndo();
  if (!entry || !formalGuard()) return;
  if (state.uploading) { tell('status', 'Wait for the image upload to finish.'); return; }
  const { section, beforeId, afterId, index } = entry;
  const sections = state.inv.draft.sections;
  if (sections.length >= currentSectionLimit()) { tell('error', 'There is no room to restore this section. An invitation can have up to '+currentSectionLimit()+' sections.'); return; }
  if (sections.some(s => s.id === section.id)) { removedSection = null; renderSectionUndo(); return; }
  const before = sections.findIndex(s => s.id === beforeId), after = sections.findIndex(s => s.id === afterId);
  // Reinsert near surviving neighbors without reverting later edits or moves.
  const position = after >= 0 && before < after ? after : before >= 0 && after < 0 ? before + 1 : Math.min(index, sections.length);
  if(entry.formalReceipt) { if(!formalPlan('undo',{receipt:entry.formalReceipt})) return; }
  else sections.splice(position, 0, section);
  removedSection = null;
  touch(); renderSections();
  const restored = [...$('section-list').children].find(li => li.dataset.section === section.id);
  restored?.querySelector('[data-field="title"]')?.focus();
  tell('status', 'Section restored to your draft.');
}
let draggedSection = null;
function renderSections({ resetUndo = false } = {}) {
  if(formalPending()) { formalNeedsRefresh=true; return; }
  disposeFormal();
  const select=$('add-section').elements.namedItem('type');
  const previous=select.value;
  select.querySelector('option[value="formal-invitation"]')?.remove();
  const types=currentSectionTypes();
  if([...select.options].map(option=>option.value).join('|')!==types.join('|')){
    select.replaceChildren();
    for(const type of types){const option=element('option',sectionNames[type]);option.value=type;select.append(option);}
    if(types.includes(previous))select.value=previous;
  }
  if(formalAvailable()) { const option=element('option','Formal invitation'); option.value='formal-invitation'; select.append(option); if(previous===option.value)select.value=previous; }
  draggedSection = null;
  if (resetUndo) removedSection = null;
  renderSectionUndo();
  const movement = $('section-move-status');
  if (movement) movement.textContent = '';
  const list = $('section-list');
  list.replaceChildren();
  const sections = state.inv?.draft.sections || [];
  const capability=mountedNaaduCapability();
  const limit=currentSectionLimit();
  const atLimit = sections.length >= limit;
  const capacityNote=$('section-copy-limit'), add=$('add-section').querySelector('button[type="submit"]');
  if(capacityNote){
    capacityNote.textContent='This draft has '+limit+' sections. Delete a section before adding or duplicating another.';
    show(capacityNote,atLimit);
  }
  if(add){
    add.disabled=atLimit;
    if(atLimit&&capacityNote)add.setAttribute('aria-describedby',capacityNote.id);
    else add.removeAttribute('aria-describedby');
  }
  if (!state.inv) return;
  for (const [index, sec] of sections.entries()) {
    const id = sec.id;
    const isFormal = formalSection(id);
    const card = element('li');
    card.dataset.section = id;
    const heading = element('p');
    heading.append(element('strong', isFormal?'Formal invitation':sectionNames[sec.type] || 'Section'));
    const visibility = element('span', ' · hidden');
    visibility.dataset.sectionVisibility = '';
    show(visibility, sec.enabled === false);
    heading.append(visibility);
    const [titleLabel, title] = labeledInput('Section title', sec.title, { field: 'title', limit:capability?.sectionFieldLimits.title??160 });
    const [textLabel, input] = labeledInput('Section text', sec.text, { multiline: true, field: 'text', limit: capability?.sectionFieldLimits.text??1500 });
    title.setAttribute('aria-label', 'Section ' + (index + 1) + ' title');
    input.setAttribute('aria-label', 'Section ' + (index + 1) + ' text');
    const enabledLabel = element('label', null, 'studio-check');
    const enabled = element('input');
    enabled.type = 'checkbox';
    enabled.checked = sec.enabled !== false;
    enabled.dataset.field = 'enabled';
    if (!formalCandidate()) enabled.setAttribute('aria-label', 'Show this section — Section ' + (index + 1));
    enabledLabel.append(enabled, document.createTextNode('Show this section'));
    const row = element('div', null, 'studio-actions');
    row.tabIndex = -1;
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Section ' + (index + 1) + ' actions');
    const up = sectionButton('Move up', 'section-up', id);
    const down = sectionButton('Move down', 'section-down', id);
    const remove = sectionButton('Delete section', 'section-remove', id);
    if (!formalCandidate()) remove.setAttribute('aria-label', 'Delete section ' + (index + 1));
    up.disabled = index === 0;
    down.disabled = index === sections.length - 1;
    up.setAttribute('aria-label', 'Move up section ' + (index + 1));
    down.setAttribute('aria-label', 'Move down section ' + (index + 1));
    if (sections.length > 1) {
      const grip = element('span', 'Drag to reorder', 'studio-drag-grip');
      grip.draggable = true;
      grip.dataset.dragSection = id;
      grip.title = 'Drag onto another editable section to take its position, or use Move up and Move down.';
      heading.append(grip);
    }
    row.append(up, down);
    if (copyableSectionTypes.has(sec.type)) {
      const duplicate = sectionButton('Duplicate section', 'section-duplicate', id);
      duplicate.setAttribute('aria-label', 'Duplicate section ' + (index + 1));
      duplicate.disabled = atLimit;
      if (atLimit) duplicate.setAttribute('aria-describedby', 'section-copy-limit');
      row.append(duplicate);
    }
    row.append(remove);
    // Visual feedback for long lists. The existing save status remains the only live region.
    const saveLabel = element('span', null, 'studio-small studio-section-save-state');
    saveLabel.dataset.sectionSaveState = '';
    saveLabel.setAttribute('aria-hidden', 'true');
    setSectionSaveLabel(saveLabel, $('save-state').textContent);
    const retry = element('button', 'Retry saving', 'studio-button studio-section-save-retry');
    retry.type = 'submit';
    retry.setAttribute('form', 'draft-form');
    retry.dataset.sectionSaveRetry = '';
    row.append(saveLabel, retry);
    card.append(heading, titleLabel, textLabel, enabledLabel);
    if(isFormal) {
      const inv=state.inv;
      try {
        const editor=createFormalInvitationEditor({sectionId:id,contract:formalContract(),
          readCurrent:()=>formalContext(inv), isCurrent:()=>formalAvailable(inv),
          onApply:({projectId,sectionId,expectedBinding,nextBinding})=>{
            if(!formalAvailable(inv)||projectId!==inv.id||sectionId!==id)return false;
            const i=inv.draft.formalBindings.findIndex(b=>b.sectionId===id);
            if(i<0||JSON.stringify(inv.draft.formalBindings[i])!==JSON.stringify(expectedBinding))return false;
            inv.draft.formalBindings[i]=nextBinding;touch();return true;
          }});
        if(!editor)throw new Error('Formal details unavailable');
        mountedFormal.items.push(editor);card.append(editor.element);
      } catch {card.append(element('p','Formal details unavailable. Reload the saved draft.','studio-small'));}
    }
    if (['image', 'text-image', 'gallery'].includes(sec.type)) {
      if (sec.type === 'gallery') {
        const gallery = element('ol', null, 'studio-link-list');
        for (const [i, image] of (sec.images || []).entries()) {
          const item = element('li');
          const [label, alt] = labeledInput('Photo ' + (i + 1) + ' description', image.alt, { field: 'gallery-alt', limit: capability?.sectionFieldLimits.imageAlt??240 });
          alt.dataset.index = String(i);
          if (!formalCandidate()) alt.setAttribute('aria-label', 'Photo ' + (i + 1) + ' description — Section ' + (index + 1));
          const help=element('p','Describe the image for guests who use a screen reader.','studio-small');
          help.id='section-alt-help-'+(index+1)+'-photo-'+(i+1);
          alt.setAttribute('aria-describedby',help.id);
          const btn = sectionButton('Remove photo ' + (i + 1), 'gallery-remove', id);
          btn.dataset.index = String(i);
          if (!formalCandidate()) btn.setAttribute('aria-label', 'Remove photo ' + (i + 1) + ' — Section ' + (index + 1));
          item.append(label, help, btn);
          gallery.append(item);
        }
        card.append(gallery);
      } else {
        const caption = element('p', sec.imageAssetId ? 'Image attached.' : 'No image attached.', 'studio-small');
        const [altLabel,alt] = labeledInput('Image description', sec.imageAlt, { field: 'imageAlt', limit: capability?.sectionFieldLimits.imageAlt??240 });
        const help=element('p','Describe the image for guests who use a screen reader.','studio-small');
        help.id='section-alt-help-'+(index+1);
        alt.setAttribute('aria-describedby',help.id);
        if (!formalCandidate()) alt.setAttribute('aria-label', 'Image description — Section ' + (index + 1));
        card.append(caption, altLabel, help);
        if (sec.imageAssetId) {
          const removeImage=sectionButton('Remove section image', 'section-image-remove', id);
          if (!formalCandidate()) removeImage.setAttribute('aria-label', 'Remove section image — Section ' + (index + 1));
          card.append(removeImage);
        }
      }
      const fileLabel = element('label', sec.type === 'gallery' ? 'Add photo' : sec.imageAssetId ? 'Replace image' : 'Add an image');
      const file = element('input');
      file.type = 'file';
      file.accept = 'image/jpeg,image/png,image/webp';
      file.dataset.field = 'file';
      if (!formalCandidate()) file.setAttribute('aria-label', fileLabel.textContent + ' — Section ' + (index + 1));
      const feedback = element('p', null, 'studio-small');
      feedback.id = 'section-upload-feedback-' + (index + 1);
      feedback.dataset.imageUploadFeedback = '';
      feedback.setAttribute('role', 'status');
      feedback.hidden = true;
      file.setAttribute('aria-describedby', feedback.id);
      fileLabel.append(file);
      card.append(fileLabel, feedback);
    }
    // Only explain the existing ordinary list endpoints; no additional
    // per-design or formal-candidate movement rule is introduced.
    if (!formalCandidate() && (up.disabled || down.disabled)) {
      const reason=up.disabled && down.disabled ? 'This is the only section. It cannot move up or down.'
        : up.disabled ? 'This is the first section. It cannot move up.'
        : 'This is the last section. It cannot move down.';
      const boundary=element('p',reason,'studio-small');
      boundary.id='section-move-boundary-'+(index+1);
      if(up.disabled)up.setAttribute('aria-describedby',boundary.id);
      if(down.disabled)down.setAttribute('aria-describedby',boundary.id);
      card.append(boundary);
    }
    card.append(row);
    list.append(card);
  }
  if (!sections.length) list.append(element('li', 'No sections yet.', 'studio-small'));
  renderImageUploadControls();
}
function sectionChange(event) {
  if(designSwitchLock)return;
  const target = event.target;
  const id = target.closest('[data-section]')?.dataset.section;
  const sec = sectionFinder(id);
  const field = target.dataset.field;
  if (!sec || formalCandidate()&&!formalAvailable()) return;
  if (['title', 'text', 'imageAlt'].includes(field) && sec[field] !== target.value) {
    sec[field] = target.value;
    touch();
  } else if (field === 'enabled' && Boolean(sec.enabled !== false) !== target.checked) {
    if(formalSection(id)) {
      if(!formalGuard()||!formalPlan('visibility',{sectionId:id,enabled:target.checked})){target.checked=sec.enabled!==false;return;}
    } else sec.enabled = target.checked;
    show(target.closest('[data-section]')?.querySelector('[data-section-visibility]'), !target.checked);
    touch();
  } else if (field === 'gallery-alt') {
    const i = Number(target.dataset.index);
    if (sec.images?.[i] && sec.images[i].alt !== target.value) { sec.images[i].alt = target.value; touch(); }
  } else if (field === 'file' && event.type === 'change' && target.files?.[0]) {
    const file = target.files[0];
    target.value = '';
    void uploadFile(file, id);
  }
}
function duplicateDraftSection(sections, index) {
  const source = sections[index];
  if (!source || !copyableSectionTypes.has(source.type)) return;
  if (sections.length >= currentSectionLimit()) { tell('error', 'An invitation can have up to '+currentSectionLimit()+' sections.'); return; }
  if (state.uploading) { tell('status', 'Wait for the image upload to finish before duplicating a section.'); return; }
  let id;
  do { id = uid(); } while (sections.some(section => section.id === id));
  // Copy canonical content only. Photo objects and captions are independent;
  // existing asset IDs still refer to media already owned by this same draft.
  const copy = { id, type: source.type, enabled: false, title: source.title, text: source.text,
    imageAssetId: source.imageAssetId, imageAlt: source.imageAlt,
    images: (source.images || []).map(({ assetId, alt }) => ({ assetId, alt })) };
  if(formalSection(source.id)) { if(!formalPlan('duplicate',{sectionId:source.id,newSectionId:id}))return; }
  else sections.splice(index + 1, 0, copy);
  touch();
  renderSections();
  const card = [...$('section-list').children].find(li => li.dataset.section === id);
  card?.querySelector('[data-field="title"]')?.focus();
  const status = $('section-move-status');
  if (status) status.textContent = 'Section duplicated at position ' + (index + 2) + '. The copy is hidden.';
}
function changeSections(action, id, index) {
  if(designSwitchLock)return;
  const sections = state.inv?.draft.sections;
  if (!sections || !formalGuard()) return;
  const i = sections.findIndex((s) => s.id === id);
  if (i < 0) return;
  if (action === 'section-duplicate') { duplicateDraftSection(sections, i); return; }
  let to = i;
  const sec = sections[i];
  if (action === 'section-up' && i > 0) to = i - 1;
  else if (action === 'section-down' && i + 1 < sections.length) to = i + 1;
  else if (action === 'section-drop' && Number.isInteger(index) && index >= 0 && index < sections.length && index !== i) to = index;
  else if (action === 'section-image-remove') sec.imageAssetId = '';
  else if (action === 'gallery-remove' && sec.images?.[index]) sec.images.splice(index, 1);
  else if (action === 'section-remove') {
    if (state.uploading) { tell('status', 'Wait for the image upload to finish before deleting a section.'); return; }
    if (!window.confirm('Delete this section from the draft? To keep it without showing it, uncheck Show this section instead.')) return;
    const formalDelete=formalSection(id)?formalPlan('delete',{sectionId:id}):null;
    if(formalSection(id)&&!formalDelete)return;
    removedSection = { formalReceipt:formalDelete?.receipt, inv: state.inv, owner: state.user?.id, section: clone(sec), index: i,
      beforeId: sections[i - 1]?.id, afterId: sections[i + 1]?.id };
    if(!formalDelete) sections.splice(i, 1);
    to = -1;
  } else {
    return;
  }
  if (to >= 0 && to !== i) {
    if(formalSection(id)){if(!formalPlan('move',{sectionId:id,position:to}))return;}
    else sections.splice(to, 0, ...sections.splice(i, 1));
  }
  touch();
  renderSections();
  if (to === -1 && currentSectionUndo() && $('undo-section-delete')) {
    $('undo-section-delete').focus();
    return;
  }
  const card = [...$('section-list').children].find((li) => li.dataset.section === id);
  if (card && to >= 0 && to !== i) {
    // The row just moved and was re-rendered. Keep the user's keyboard action on
    // that same section; if it reached the end, focus its remaining valid action.
    const up = card.querySelector('[data-action="section-up"]'), down = card.querySelector('[data-action="section-down"]');
    const moved = to < i ? up : down, alternate = to < i ? down : up;
    (moved && !moved.disabled ? moved : alternate)?.focus();
    const status = $('section-move-status');
    if (status) status.textContent = 'Section moved to position ' + (to + 1) + ' of ' + sections.length + '.';
    return;
  }
  (card?.querySelector('[data-field="title"]') || $('add-section').elements.namedItem('type')).focus();
}
function addSection(event) {
  if(designSwitchLock){event.preventDefault();return;}
  event.preventDefault();
  if (!state.inv || !formalGuard()) return;
  const type = plain(getForm(event.currentTarget).type);
  if (!currentSectionTypes().includes(type) && !(type==='formal-invitation'&&formalAvailable())) return;
  if (state.inv.draft.sections.length >= currentSectionLimit()) { tell('error', 'An invitation can have up to '+currentSectionLimit()+' sections.'); return; }
  const id = uid();
  if(type==='formal-invitation'){if(!formalPlan('add',{sectionId:id}))return;}
  else state.inv.draft.sections.push({ id, type, title: '', text: '', imageAssetId: '', imageAlt: '', enabled: true });
  touch();
  renderSections();
  $('section-list').lastElementChild?.querySelector('[data-field="title"]')?.focus();
}
async function uploadFile(file, sectionId = '') {
  if(designSwitchLock)return;
  const inv = state.inv;
  if (!inv || state.uploading || !formalGuard()) return;
  const section = sectionFinder(sectionId);
  if (sectionId && !section) return;
  if (section?.type === 'gallery' && (section.images?.length ?? 0) >= 12) {
    showImageUploadFeedback(inv, sectionId, 'A gallery can contain up to 12 photos.', true);
    return;
  }
  const used = new Set([inv.draft.coverImageAssetId, ...inv.draft.sections.flatMap((s) => [s.imageAssetId, ...(s.images ?? []).map((im) => im.assetId)])].filter(Boolean));
  const replacing = sectionId ? section?.type !== 'gallery' && section?.imageAssetId : inv.draft.coverImageAssetId;
  if (!replacing && used.size >= 48) {
    showImageUploadFeedback(inv, sectionId, 'This draft already uses the maximum number of images.', true);
    return;
  }
  if (!file.size || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    showImageUploadFeedback(inv, sectionId, 'Choose a nonempty JPEG, PNG or WebP image.', true);
    return;
  }
  const ordinaryUpload = Boolean(ordinaryVerifiedDashboard() && inv.formalOwnerId === verifiedOwner() && !formalCandidate(inv) && !state.features.teamTestCheckoutOnly && !knownTeamContext);
  state.uploading++;renderLocalOfferReview();
  clearSuggestionStatus();
  designCopyUI?.render();designSwitchUI?.render();calendarReviewUI?.render();
  showImageUploadFeedback(inv, sectionId, 'Uploading image…');
  try {
    const path = invitePath(inv.id) + '/uploads';
    const attempt = ordinaryUpload && globalThis.crypto?.randomUUID?.();
    const headers = attempt ? { 'X-Upload-Attempt': attempt } : {};
    const assetId = data => {
      const asset = unwrap(data, 'asset');
      const id = plain(asset?.id || asset?.assetId);
      if (!id) throw new ApiError(502, {});
      return id;
    };
    let id;
    try {
      id = assetId(await api(path, { method: 'POST', body: file,
        headers: { ...headers, 'Content-Type': file.type } }));
    } catch (error) {
      if (!attempt || state.inv !== inv || verifiedOwner() !== inv.formalOwnerId ||
          (error instanceof ApiError && error.status > 0 && error.status < 500 && error.status !== 408) ||
          error.data?.error === 'upload_policy_not_configured') throw error;
      // Only read the committed receipt. Never send the photo twice.
      try { id = assetId(await api(path, { headers })); }
      catch { throw error; }
    }
    if (attempt && verifiedOwner() !== inv.formalOwnerId) return;
    const liveSection = sectionId ? sectionFinder(sectionId) : null;
    if (state.inv !== inv || (sectionId && !liveSection)) return;
    // An explicit removal while the replacement was uploading is a newer edit.
    // Do not attach the late response or initiate another upload, save or deletion.
    if (replacing && replacing !== (liveSection ? liveSection.imageAssetId : inv.draft.coverImageAssetId)) {
      showImageUploadFeedback(inv, sectionId, 'Replacement not attached. You changed the image while it was uploading.');
      return;
    }
    if (liveSection?.type === 'gallery') {
      liveSection.images ||= [];
      liveSection.images.push({ assetId: id, alt: '' });
    } else if (liveSection) {
      liveSection.imageAssetId = id;
    } else {
      inv.draft.coverImageAssetId = id;
    }
    touch();
    renderCover();
    if (sectionId) renderSections();
    showImageUploadFeedback(inv, sectionId, 'Image added to the draft. Check Save status for confirmation.');
  } catch (error) {
    showImageUploadFeedback(inv, sectionId, imageUploadError(error, ordinaryUpload), true);
  } finally {
    state.uploading--;renderLocalOfferReview();
    designCopyUI?.render();calendarReviewUI?.render();
    renderImageUploadControls();
  }
}

function linkLine(parent, label, url, subtitle = '', li = element('li'), copy = true) {
  const href = safeLocalUrl(url);
  if (!href) return;
  const a = element('a', label);
  a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
  li.append(a);
  if (copy) {
    const b = element('button', 'Copy link', 'studio-button');
    b.type = 'button'; b.dataset.action = 'copy'; b.dataset.url = href;
    li.append(b);
  }
  if (subtitle) li.append(element('span', subtitle, 'studio-small'));
  parent.append(li);
}
function formatTime(date) {
  const d = new Date(date);
  return Number.isFinite(d.valueOf()) ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(d) : '';
}
const previewWithdrawals = new WeakMap();
const previewGrantId = (value) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(plain(value));
const previewRevoked = (p) => Boolean(p.revokedAt || p.revoked);
const previewExpiryTime = (p) => new Date(p.expiresAt || p.expires_at).valueOf();
const previewExpired = (p) => previewExpiryTime(p) <= Date.now();
let previewExpiryTimer = null;
// Presentation only: the server still decides whether a shareable link opens.
function schedulePreviewExpiry(enabled, renderedAt) {
  clearTimeout(previewExpiryTimer);
  previewExpiryTimer = null;
  const inv = state.inv, user = state.user;
  if (!enabled || !inv) return;
  const next = Math.min(...state.previews.filter(p => !previewRevoked(p))
    .map(previewExpiryTime).filter(time => Number.isFinite(time) && time > renderedAt));
  if (!Number.isFinite(next)) return;
  previewExpiryTimer = setTimeout(() => {
    previewExpiryTimer = null;
    if (state.inv === inv && state.user === user) renderPreviews();
  }, Math.max(1, Math.min(2147483647, next - Date.now())));
}
// A backgrounded tab can delay its timer. Do not copy or open an already
// expired preview from a stale visible row, without touching other links.
function previewControlAvailable(control) {
  const row = control.closest('#preview-list li');
  if (!row) return true;
  const grant = state.previews.find(p => p.id === row.dataset.previewId);
  if (state.features.catalogueConfirmed && state.features.sharedPreviewsEnabled &&
      !state.features.teamTestCheckoutOnly && grant && !previewRevoked(grant) && !previewExpired(grant)) return true;
  renderPreviews();
  tell('status', 'This preview link has expired or is unavailable.');
  return false;
}
function previewWithdrawalState(inv) {
  if (!previewWithdrawals.has(inv)) previewWithdrawals.set(inv, new Map());
  return previewWithdrawals.get(inv);
}
// The verified owner already receives these email strings in the owned preview
// DTO. Label the recorded audience, never infer identities or current access.
function appendPreviewRecipientContext(row, preview) {
  const owner = verifiedOwner();
  if (!owner || !ordinaryVerifiedDashboard() || state.inv?.formalOwnerId !== owner ||
      formalCandidate() || !row.dataset.previewId) return;
  const recipients = preview.recipients;
  if (!Array.isArray(recipients) || recipients.length > 3 ||
      !recipients.every(email => typeof email === 'string' && email.length <= 254 &&
        email === email.trim().toLowerCase() && /^\S+@[^\s@]+\.[^\s@]+$/.test(email) &&
        email.split('@').length === 2) || new Set(recipients).size !== recipients.length) return;
  const context = element('span', recipients.length ? 'Invited recipients: ' + recipients.join(', ') : 'No invited recipients.', 'studio-small');
  context.id = 'preview-recipient-context-' + row.dataset.previewId;
  row.append(context);
  for (const control of row.querySelectorAll('a,button')) {
    const ids = new Set((control.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
    ids.add(context.id);
    control.setAttribute('aria-describedby', [...ids].join(' '));
  }
}
function renderPreviews({ focusId, focusAction } = {}) {
  const renderedAt = Date.now();
  const shareEnabled = state.features.catalogueConfirmed && state.features.sharedPreviewsEnabled && !state.features.teamTestCheckoutOnly;
  $('share-disabled').textContent = !state.features.catalogueConfirmed ? 'Sharing availability could not be confirmed.' : state.features.teamTestCheckoutOnly ? 'Sharing is unavailable during team TEST checkout.' : 'Shareable previews aren’t enabled here yet.';
  show($('share-disabled'), !shareEnabled);
  show($('share-preview'), shareEnabled && Boolean(state.inv));
  const list = $('preview-list');
  const previousFocus = document.activeElement;
  const focusedRow = previousFocus?.closest('#preview-list li[data-preview-id]');
  focusId ||= focusedRow?.dataset.previewId;
  focusAction ||= focusedRow?.contains(previousFocus) ? previousFocus.dataset.action : '';
  const withdrawals = previewWithdrawals.get(state.inv);
  const fragment = document.createDocumentFragment();
  let focusTarget;
  if (state.inv && shareEnabled) for (const p of state.previews) {
    const date = formatTime(p.expiresAt || p.expires_at);
    const withdrawn = previewRevoked(p), expired = previewExpired(p);
    const row = element('li');
    if (previewGrantId(p.id)) row.dataset.previewId = p.id;
    if (withdrawn || expired) {
      row.className = 'studio-small';
      row.textContent = withdrawn ? 'Preview withdrawn.' : 'Preview expired.';
      row.tabIndex = -1;
      fragment.append(row);
    } else {
      if (!safeLocalUrl(p.url)) continue;
      linkLine(fragment, 'Open shareable preview', p.url, date ? 'Expires ' + date : '', row);
      if (state.user?.emailVerified === true && row.dataset.previewId) {
        const control = element('button', 'Withdraw link', 'studio-button');
        control.type = 'button'; control.dataset.action = 'withdraw-preview'; control.dataset.id = p.id;
        const message = withdrawals?.get(p.id);
        if (message?.pending) control.setAttribute('aria-disabled', 'true');
        if (message) {
          const details = element('span', message.text, message.pending ? 'studio-small' : 'studio-small studio-error');
          details.id = 'preview-withdraw-' + p.id;
          details.setAttribute('role', 'status');
          control.setAttribute('aria-describedby', details.id);
          row.append(control, details);
        } else row.append(control);
      }
      appendPreviewRecipientContext(row, p);
    }
    if (row.dataset.previewId && row.dataset.previewId === focusId) {
      focusTarget = withdrawn || expired ? row : focusAction ? row.querySelector('[data-action="' + focusAction + '"]') : row.querySelector('a');
    }
  }
  list.replaceChildren(fragment);
  focusTarget?.focus({ preventScroll: true });
  schedulePreviewExpiry(shareEnabled, renderedAt);
}
let previewReadSequence=0;
async function refreshPreviews(reportError = true) {
  if(formalCandidate())return;
  const inv = state.inv;
  if (!inv || !state.features.catalogueConfirmed || !state.features.sharedPreviewsEnabled || state.features.teamTestCheckoutOnly) return;
  const sequence=++previewReadSequence;
  try {
    const data = await api(invitePath(inv.id) + '/previews');
    if (state.inv !== inv || sequence!==previewReadSequence) return;
    const current = state.previews;
    const incoming = Array.isArray(data) ? data : (data?.previews || []);
    // A list read begun before a confirmed withdrawal may return an old row.
    // Withdrawal is irreversible for one grant; never put its controls back.
    state.previews = incoming.map(p => {
      const revoked = current.find(earlier => earlier.id === p.id && previewRevoked(earlier));
      return revoked && !previewRevoked(p) ? revoked : p;
    });
    renderPreviews();
  } catch (error) {
    if (reportError && state.inv === inv && sequence===previewReadSequence) tell('error', publicError(error, 'Shareable previews couldn’t be loaded.'));
  }
}
async function withdrawPreview(trigger) {
  if(designSwitchLock)return;
  if(formalCandidate())return;
  const inv = state.inv, user = state.user, id = trigger.dataset.id;
  if (!inv || user?.emailVerified !== true || !state.features.catalogueConfirmed || !state.features.sharedPreviewsEnabled || state.features.teamTestCheckoutOnly || !previewGrantId(id)) return;
  const grant = state.previews.find(p => p.id === id);
  const withdrawals = previewWithdrawalState(inv);
  if (!grant || previewRevoked(grant) || previewExpired(grant) || withdrawals.get(id)?.pending) return;
  const expires = formatTime(grant.expiresAt || grant.expires_at);
  const context = expires ? ' (expires ' + expires + ')' : '';
  if (!window.confirm('Withdraw this preview link? This stops future access through this link' + context
    + '. Other links and copies already saved are not affected.')) return;
  const row = trigger.closest('li');
  const preserveFocus = () => row?.contains(document.activeElement) || document.activeElement?.closest('#preview-list li')?.dataset.previewId === id;
  const sameOwner = () => state.user === user && state.inv === inv && state.features.catalogueConfirmed && state.features.sharedPreviewsEnabled && !state.features.teamTestCheckoutOnly;
  const repaint = () => renderPreviews(preserveFocus() ? { focusId: id, focusAction: 'withdraw-preview' } : {});
  withdrawals.set(id, { pending: true, text: 'Withdrawing link…' });
  repaint();
  const path = invitePath(inv.id) + '/previews';
  let confirmed = false;
  let revokedAt;
  try {
    const result = await api(path + '/' + encodeURIComponent(id), { method: 'DELETE' });
    confirmed = result?.revoked === true;
  } catch { /* The request may have committed before the response was lost. */ }
  if (!confirmed && sameOwner()) {
    try {
      const data = await api(path);
      const matched = Array.isArray(data?.previews) ? data.previews.find(p => p?.id === id) : null;
      revokedAt = matched?.revokedAt;
      confirmed = Number.isSafeInteger(revokedAt) && revokedAt > 0;
    } catch { /* Keep withdrawal explicitly unconfirmed. */ }
  }
  if (!sameOwner()) { withdrawals.delete(id); return; }
  if (confirmed) {
    withdrawals.delete(id);
    state.previews = state.previews.map(p => p.id === id ? { ...p, ...(revokedAt ? { revokedAt } : { revoked: true }) } : p);
  } else {
    withdrawals.set(id, { pending: false, text: 'Couldn’t confirm withdrawal. Choose Withdraw link to try again.' });
  }
  repaint();
}
async function sharePreview(event) {
  if(designSwitchLock){event.preventDefault();return;}
  if(formalCandidate()){event.preventDefault();return;}
  event.preventDefault();
  const form = event.currentTarget;
  await busy(event.submitter || form.querySelector('button'), async () => {
    const inv = state.inv;
    if (!inv || !state.features.catalogueConfirmed || !state.features.sharedPreviewsEnabled || state.features.teamTestCheckoutOnly || !invitationTitlePresent() || !(await ensureSaved())) return;
    if (state.inv !== inv || !state.features.catalogueConfirmed || state.features.teamTestCheckoutOnly) return;
    const field=form.elements.namedItem('memberEmails'),entered=field.value;
    const memberEmails = [...new Set(plain(entered).split(/[\s,;]+/).filter(Boolean).map((email) => email.toLowerCase()))];
    if (memberEmails.length > 3 || memberEmails.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      tell('error', 'Enter up to three valid email addresses.');
      return;
    }
    if (memberEmails.includes(state.user?.email?.toLowerCase())) {
      tell('error','You already have access. Remove your own email address.');
      field.focus();
      return;
    }
    memberEmails.sort();
    const signature = inv.id + ':' + inv.version + ':' + memberEmails.join(',');
    if (state.previewKey?.signature !== signature) state.previewKey = { signature, key: uid() };
    const json = { idempotencyKey: state.previewKey.key };
    if (memberEmails.length) json.memberEmails = memberEmails;
    const calendarRefresh=calendarReviewBase();
    const preview = unwrap(await api(invitePath(inv.id) + '/previews', { method: 'POST', json }), 'preview');
    if (state.inv !== inv) return;
    previewReadSequence++;
    state.previewKey = null;
    if(field.value===entered)field.value='';
    if (preview?.id && !state.previews.some((p) => p.id === preview.id)) state.previews.unshift(preview);
    renderPreviews();
    await refreshPreviews();
    if(state.inv!==inv)return;
    if(sameCalendarBase(calendarRefresh))await refreshCalendarReviewMarker(calendarRefresh);
    if(state.inv===inv)tell('status', 'Shareable preview created.');
  });
}

function orderInviteId(order) { return plain(order?.invitationId ?? order?.invitation_id ?? order?.invitation?.id); }
function orderId(order) { return plain(order?.orderId ?? order?.order_id ?? order?.id); }
// Existing orders carry their own server-frozen quote, independent of today's catalogue.
function sandboxQuote(value) {
  return value?.currency === 'INR' && Number.isSafeInteger(value.amountPaisa) && value.amountPaisa > 0
    ? { currency: value.currency, amountPaisa: value.amountPaisa } : null;
}
function checkoutStatus(order) { return plain(order?.status || order?.orderStatus || order?.order_status).toLowerCase(); }
function resumableCheckout(order) {
  return !order?.resumeBlocked && ['creating', 'active'].includes(checkoutStatus(order)) && Boolean(orderId(order));
}
function serverPaid(order) {
  if (!order) return false;
  const status = checkoutStatus(order);
  return order.entitled === true || order.paid === true || order.paymentVerified === true || ['paid', 'verified_paid'].includes(status);
}
function exactRazorpayTestOrder(order, inv) {
  return order?.paymentProvider === 'razorpay' && order.paymentMode === 'test'
    && order.invitationId === inv?.id && /^shv_[a-f0-9]{32}$/.test(order.orderId)
    && typeof order.revisionId === 'string' && order.revisionId.length > 0
    && Number.isSafeInteger(order.amountPaisa) && order.amountPaisa >= 100 && order.amountPaisa <= 100000000
    && order.currency === 'INR' && Number.isSafeInteger(order.expiresAt) && order.expiresAt > 0
    && ['creating','active','paid_pending','paid','expired','superseded'].includes(order.status)
    && order.paymentSessionId == null && !Object.hasOwn(order, 'payment_session_id')
    && !Object.hasOwn(order, 'paid') && !Object.hasOwn(order, 'paymentVerified')
    && typeof order.entitled === 'boolean'
    && (order.entitled ? /^shv_[a-f0-9]{32}$/.test(order.entitlementOrderId) : order.entitlementOrderId === null)
    && order.duplicateCapture === (order.status === 'paid' && order.entitled && order.entitlementOrderId !== order.orderId)
    && (order.checkout == null || (order.checkout.provider === 'razorpay' && order.checkout.mode === 'test'
      && order.checkout.amountPaisa === order.amountPaisa && order.checkout.currency === order.currency));
}
function exactTeamTestCapture(order) {
  return state.features.catalogueConfirmed && state.features.teamTestCheckoutOnly && state.orderChecked && verifiedOwner() && exactRazorpayTestOrder(order, state.inv)
    && order.status === 'paid' && order.entitled === false && order.entitlementOrderId === null && order.checkout == null;
}
// Descriptive only: distinguish the exact current ordinary order from a
// different order's existing invitation entitlement. No action authorization.
function ordinaryPaymentPresentation(order, inv, expectedOrder) {
  if (!state.features.catalogueConfirmed || state.features.teamTestCheckoutOnly || !inv || !verifiedOwner() || scopeMask || formalCandidate(inv)) return null;
  return customerPaymentPresentation(order,{invitationId:inv.id,orderId:expectedOrder});
}
function showPaymentState(order, scoped = true) {
  const notice = $('payment-status');
  if (!order) { show(notice, false); return; }
  const status = checkoutStatus(order);
  const projection = scoped && order === state.order ? ordinaryPaymentPresentation(order, state.inv, orderId(order)) : null;
  const sitePaid = state.features.siteTest && scoped && order===state.order && state.orderChecked &&
    verifiedOwner() && exactRazorpayTestOrder(order,state.inv) && status==='paid';
  const receipt = sitePaid && !state.publicationUncertain && state.publication?.receipts?.find(r=>r.orderId===orderId(order));
  const text = !state.features.catalogueConfirmed ? 'Checkout status is unavailable until availability can be checked. Do not start another order.'
    : sitePaid ? (receipt ? (receipt.renewal ? 'Test renewal confirmed. No real charge.' : 'Test purchase confirmed. No real charge.')
      : 'Test payment recorded. Check publishing status for the updated hosting date. Do not pay again.')
    : state.features.teamTestCheckoutOnly && serverPaid(order)
    ? (exactTeamTestCapture(order) ? 'TEST capture verified. No real charge. Public invitation is unavailable.' : 'TEST payment status is not confirmed. Check the same order before trying again.')
    : projection?.message ? projection.message
    : serverPaid(order) && !projection ? 'Payment confirmed. You do not need to pay again.'
    : scoped && state.paymentCheckNeedsRetry ? 'Payment isn’t confirmed yet. Check this order before paying.'
    : order.resumeBlocked ? 'Checkout for this order is unavailable. You can still check its payment status.'
    : resumableCheckout(order) ? 'This checkout is for the version saved when it started. Later edits stay private.'
    : ['failed', 'cancelled', 'canceled', 'expired', 'terminated'].includes(status)
      ? 'This checkout ended without a confirmed payment. Check an expected payment before starting another checkout.'
      : 'Payment is still being checked. Do not start another checkout.';
  if (!scoped) { tell('status', text); return; }
  notice.textContent = text;
  show(notice);
}
function retryablePublication(p) {
  return p?.pending?.kind === 'live' && p.pending.work_state === 'retry' && Number.isSafeInteger(p.pending.generation);
}
function modernPublicationPaidTermCurrent(status=state.publication,now=Date.now()) {
  if(!status||!Object.hasOwn(status,'hostingGuestAccess'))return true;
  const view=customerHostingPresentation(status,{origin:location.origin,now,uncertain:state.publicationUncertain});
  return view.state==='live'&&view.hostingGuestAccess?.phase==='active'&&now<view.hostingGuestAccess.paidTermEndsAtMs;
}
function blockElapsedModernPublish() {
  if(modernPublicationPaidTermCurrent())return false;
  renderPublication();
  tell('error','The paid hosting term is not confirmed as active. Check hosting status before publishing.');
  return true;
}
function canReviewCorrection() {
  const p = state.publication;
  return Boolean(modernPublicationPaidTermCurrent(p)&&state.features.catalogueConfirmed && !state.features.teamTestCheckoutOnly && state.inv && !state.publicationUncertain && p?.state === 'not-published' && p.entitled === true
    && p.pending?.replaceable === true && retryablePublication(p) && /^shv_[a-f0-9]{32}$/.test(p.checkoutOrderId));
}
function renderPublicationCorrection() {
  const trigger = $('review-publication-correction');
  if (!trigger) return;
  const eligible = canReviewCorrection();
  const review = state.correctionReview;
  const p = state.publication;
  const open = eligible && review?.inv === state.inv && review?.version === state.inv?.version
    && review?.generation === p?.pending?.generation;
  show(trigger, eligible);
  trigger.setAttribute('aria-expanded', String(open));
  show($('publication-correction'), open);
  if (!open) {
    state.correctionReview = null;
    return;
  }
  const preview = '/preview/' + encodeURIComponent(review.inv.id) + '/';
  $('purchased-correction-preview').href = preview + 'checkout/' + p.checkoutOrderId + '/';
  $('saved-correction-preview').href = preview + '?correction=' + review.version;
}
async function reviewPublicationCorrection() {
  if(formalCandidate())return;
  if (!canReviewCorrection() || !invitationTitlePresent({ publication: true })) return;
  const inv = state.inv, generation = state.publication.pending.generation;
  if (!(await ensureSaved()) || inv !== state.inv || !canReviewCorrection() || generation !== state.publication.pending.generation) return;
  const version = inv.version;
  const saved = unwrap(await api(invitePath(inv.id)), 'invitation');
  if (inv !== state.inv || inv.version !== version || state.dirty || state.flight
    || !canReviewCorrection() || generation !== state.publication.pending.generation) return;
  if (saved?.id !== inv.id || Number(saved.version) !== version) throw new ApiError(409, { error: 'publication-correction-changed' });
  state.correctionReview = { inv, generation, version };
  renderPublicationCorrection();
  $('publication-correction-title').focus();
}
function clearPublicationExpiry() {
  clearTimeout(publicationExpiryTimer);
  publicationExpiryTimer = null;
}
function restorePublicationControlFocus(control) {
  if (control && !control.isConnected && !scopeMask && document.activeElement === document.body) {
    $('refresh-publication').focus({preventScroll:true});
  }
}
// Presentation only: the server supplies the observed cutoff. No new status
// request, privilege, grace inference, or locally declared expiry.
function schedulePublicationExpiry(view, renderedAt) {
  clearPublicationExpiry();
  const inv=state.inv, user=state.user, owner=verifiedOwner(), receipt=state.publication;
  const cutoff=Object.hasOwn(view,'actionCutoffMs')?view.actionCutoffMs:receipt?.hostingExpiresAt;
  if(!view.link||!inv||!owner||!Number.isSafeInteger(cutoff)||cutoff<=renderedAt||cutoff>8640000000000000)return;
  // The independently confirmed paid boundary triggers only neutral disclosure
  // refresh and suppresses republishing; link safety still uses final cutoff.
  const paid=view.hostingGuestAccess?.paidTermEndsAtMs;
  const boundary=view.hostingGuestAccess?.phase==='active'&&paid>renderedAt&&paid<cutoff?paid:cutoff;
  publicationExpiryTimer=setTimeout(()=>{
    publicationExpiryTimer=null;
    if(state.inv!==inv||state.user!==user||verifiedOwner()!==owner||state.publication!==receipt)return;
    if(Date.now()<boundary){schedulePublicationExpiry(view,Date.now());return;}
    const active=document.activeElement;
    const focused=active?.closest('#publication-link li[data-permanent-publication]')?active:null;
    renderPublication();
    restorePublicationControlFocus(focused);
  },Math.max(1,Math.min(2147483647,boundary-Date.now())));
}
function permanentPublicationControlAvailable(control) {
  const row=control.closest('li[data-permanent-publication]');
  if(!row)return true; // private checkout and shared preview controls are separate
  // Copy runs in an existing deferred job; a detached prior permanent row
  // remains a permanent control and cannot be reclassified as unrelated.
  const inv=state.inv;
  const eligible=row.isConnected&&row.parentElement===$('publication-link')&&state.features.catalogueConfirmed&&!state.features.teamTestCheckoutOnly&&inv&&verifiedOwner()&&!scopeMask&&!formalCandidate(inv);
  const view=customerHostingPresentation(eligible?state.publication:null,{origin:location.origin,now:Date.now(),uncertain:state.publicationUncertain});
  if(view.link&&inv){
    if(control.matches('button[data-action="copy"]')){
      if(view.canCopy&&safeLocalUrl(control.dataset.url)===view.link)return true;
    }else if(control.matches('a[download]')){
      if(view.canDownloadQr&&control.getAttribute('href')===invitePath(inv.id)+'/qr')return true;
    }else if(control.matches('a')&&safeLocalUrl(control.getAttribute('href'))===view.link)return true;
  }
  const focused=row.contains(document.activeElement)?document.activeElement:null;
  renderPublication();
  restorePublicationControlFocus(focused);
  tell('status','The current guest link is not confirmed. Check publishing status before sharing.');
  return false;
}
function siteRenewal(order){
 const p=state.publication;
 return state.features.siteTest&&state.features.catalogueConfirmed&&
  !state.publicationUncertain&&order?.status==='paid'&&order.paymentMode==='test'&&order.paymentProvider==='razorpay'&&p?.state==='live'&&
  p.renewableOrderId===orderId(order)&&p.revisionId===order.revisionId&&p.hostingExpiresAt>Date.now();
}
function renderPublication() {
  aliasReadbackUI?.render();
  const inv = state.inv;
  const p = state.publication;
  const list = $('publication-link');
  list.replaceChildren();
  $('sharing-title').textContent = !state.features.catalogueConfirmed ? 'Checkout and sharing unavailable' : state.features.teamTestCheckoutOnly ? 'Team TEST checkout' : 'Share and publish';
  const publishingHeading = $('publishing-heading');
  publishingHeading.textContent = !state.features.catalogueConfirmed ? 'Checkout status unavailable' : state.features.teamTestCheckoutOnly ? 'TEST payment check' : 'Permanent link';
  const description = publishingHeading.nextElementSibling;
  if (description?.tagName === 'P') description.textContent = !state.features.catalogueConfirmed
    ? 'Retry the catalogue to confirm availability before continuing.'
    : state.features.teamTestCheckoutOnly
    ? 'Complete a test checkout to verify the payment flow. No real charge or public invitation is created.'
    : 'Payment must be confirmed before a permanent invitation link is available. Saving later edits does not update that link until you republish.';
  const teamTestOnly = state.features.teamTestCheckoutOnly;
  const confirmed = state.features.catalogueConfirmed;
  const publicActionsAllowed = confirmed && !teamTestOnly && !state.features.siteTest;
  if(state.features.siteTest&&description?.tagName==='P')description.textContent='Razorpay Test Mode · No real charge. Successful checkout publishes the saved invitation and visible photos. Anyone with the link can view them. Use sample details.';
  const publishedURL = !publicActionsAllowed ? null : safeLocalUrl(p?.url);
  const live = Boolean(publishedURL);
  // Descriptive only: preserve existing payment, entitlement and publishing decisions.
  const renderedAt=Date.now();
  const hostingView = customerHostingPresentation(publicActionsAllowed && inv && verifiedOwner() && !formalCandidate(inv) ? p : null, {
    origin: location.origin, now: renderedAt, uncertain: state.publicationUncertain
  });
  schedulePublicationExpiry(hostingView,renderedAt);
  const matches = inv && state.order && orderInviteId(state.order) === inv.id;
  const paid = (matches && serverPaid(state.order))
    || p?.entitled === true || p?.paid === true || p?.paymentVerified === true || p?.canPublish === true || live;
  // Provider context is descriptive only: never infer it from the catalogue,
  // browser callback, old invitation or a legacy session without a provider pin.
  const contextOrder = confirmed && !formalCandidate(inv) && matches && state.orderChecked && verifiedOwner() ? state.order : null;
  const isExactRazorpayTest = exactRazorpayTestOrder(contextOrder, inv);
  const providerContext = $('checkout-provider');
  if (providerContext) {
    providerContext.textContent = isExactRazorpayTest ? 'Razorpay · Test mode (no real charge)' : '';
    show(providerContext, Boolean(providerContext.textContent));
  }
  const resume = matches && resumableCheckout(state.order);
  const available = confirmed && (state.features.checkoutEnabled || (resume && state.features.resumeOnly));
  show($('checkout-disabled'), Boolean(inv) && !available && !paid);
  const renew=matches&&siteRenewal(state.order);
  const canStart = renew || !matches || ['expired','failed','canceled','cancelled','terminated'].includes(checkoutStatus(state.order));
  const checkoutForm = $('checkout');
  show(checkoutForm, Boolean(inv && state.orderChecked && (resume || (p && canStart))) && available && !state.returnedPaymentPhase
    && (!paid||renew) && !state.paymentCheckNeedsRetry);
  checkoutForm.querySelector('button').textContent = resume ? 'Resume existing checkout' : renew ? 'Renew with Razorpay Test' : 'Continue to checkout';
  const selectPlan = Boolean(!resume && state.features.hostingOffer);
  show($('hosting-choice'), selectPlan);
  $('hosting-plan').disabled = !selectPlan;
  $('hosting-plan').required = selectPlan;
  const phone = checkoutForm.elements.namedItem('customerPhone');
  const askPhone = !resume || checkoutStatus(state.order) === 'creating';
  show(phone.closest('label'), askPhone);
  phone.required = askPhone;
  phone.disabled = !askPhone;
  renderCheckoutPrice(inv, resume, selectPlan);
  if(renew){
    $('hosting-plan').options[1].textContent='12 more calendar months from current expiry';
    $('sandbox-price').textContent='Renew the published version for ₹1,999 including applicable tax. Test only. No real charge. Your link stays the same.';
  }else if(state.features.hostingOffer?.months===12&&$('hosting-plan').options[1]){
    $('hosting-plan').options[1].textContent='12 calendar months from first successful publication (India time)';
  }
  show($('refresh-payment'), Boolean(confirmed && inv && (!paid || (state.features.siteTest&&!p?.publicationTag) || (teamTestOnly && !exactTeamTestCapture(state.order))) && (!state.orderChecked || (matches && orderId(state.order)))));
  const pending = p?.pending;
  const retry = retryablePublication(p);
  // A continued guest link is not an extension of the paid republish right.
  // The older product eligibility condition remains unchanged for legacy DTOs.
  const modernTiming=Boolean(p&&Object.hasOwn(p,'hostingGuestAccess'));
  const paidTermCurrent=!modernTiming||(hostingView.hostingGuestAccess?.phase==='active'&&
    renderedAt<hostingView.hostingGuestAccess.paidTermEndsAtMs);
  show($('publish'), paidTermCurrent && publicActionsAllowed && Boolean(inv && p) && paid && !state.publicationUncertain && p?.state !== 'expired' && (!pending || retry));
  $('publish').textContent = retry ? 'Retry publishing (no extra payment)' : live ? 'Republish saved changes' : 'Publish invitation';
  const status = $('publication-status');
  const orderProjection = matches && state.orderChecked ? ordinaryPaymentPresentation(state.order, inv, orderId(state.order)) : null;
  const ownPaymentConfirmed = orderProjection?.kind === 'confirmed';
  const invitationFunding = ownPaymentConfirmed ? 'Payment is confirmed.'
    : orderProjection?.kind==='other-order-entitlement' ? 'This invitation is already paid through another order. This order’s payment is not confirmed.'
    : orderProjection?.kind==='additional-payment' ? 'An additional payment is recorded for this order. A different order provides this invitation’s hosting entitlement.'
    : p?.entitled===true ? 'This invitation has a hosting entitlement.' : '';
  const fundingPrefix = invitationFunding ? invitationFunding+' ' : '';
  status.textContent = !confirmed && inv ? 'Checkout and sharing availability could not be confirmed. Retry the catalogue before continuing.'
    : teamTestOnly && inv ? 'Team TEST checkout only. No real charge; sharing, permanent links and publishing are unavailable.'
    : state.publicationUncertain
    ? 'The current publishing status is not confirmed. Check it again before sharing or retrying.'
    : canReviewCorrection()
    ? fundingPrefix+'A photo in the purchased version is unavailable. After replacing or removing it, review a corrected version. Nothing has been published.'
    : retry
    ? (live ? 'The update couldn’t be published yet. Your current link still shows the last published version. No extra payment is needed.' : ownPaymentConfirmed ? 'Payment is confirmed, but your invitation couldn’t be published yet. Retry the same version without paying again.' : fundingPrefix+'Your invitation couldn’t be published yet. Retry the same version without paying again.')
    : pending?.kind === 'tombstone' ? 'Your request to take the invitation offline is pending.'
    : pending ? (live ? 'Your new version is being published. The current link still shows the last published version.' : (pending.kind === 'live' && p?.state === 'not-published' && inv && !formalCandidate(inv) && inv.formalOwnerId===verifiedOwner() && ordinaryVerifiedDashboard() && !scopeMask && (ownPaymentConfirmed || p?.entitled === true) ? fundingPrefix : '') + 'Your invitation is being published. Check the status to get the link.')
    : p?.state === 'expired' ? 'The previous invitation link is no longer available.'
    : p?.state === 'unpublished' ? 'Your invitation is not public.'
    : p?.entitled && !live ? fundingPrefix+'You do not need to pay again.' : '';
  const linkUnconfirmed = publicActionsAllowed && Boolean(inv && (p?.state === 'live' || p?.url)) && hostingView.state === 'unavailable';
  if (linkUnconfirmed && !state.publicationUncertain) {
    status.textContent = 'The current guest link is not confirmed. Check publishing status before sharing.';
  }
  const guestAccess=hostingView.hostingGuestAccess;
  if(guestAccess){
    const paid=formatTime(guestAccess.paidTermEndsAtMs), cutoff=formatTime(guestAccess.guestAccessEndsAtMs);
    // Only a fresh server phase can certify grace. An elapsed local paid
    // boundary is an instruction to check, not a locally granted phase.
    const disclosure=guestAccess.phase==='expired'
      ? 'Paid hosting ended '+paid+'. Guest access ended '+cutoff+'.'
      : guestAccess.phase==='grace'
      ? 'Paid hosting ended '+paid+'. The recorded grace-period cutoff is '+cutoff+'.'
      : renderedAt>=guestAccess.paidTermEndsAtMs
      ? 'The recorded paid term end has passed ('+paid+'). Check hosting status to confirm the current phase. The recorded guest access cutoff is '+cutoff+'.'
      : 'Paid hosting ends '+paid+'. The recorded guest access cutoff is '+cutoff+'.';
    status.textContent=[status.textContent,disclosure,'Renewal availability is not confirmed here. Times are shown in your device’s time zone.'].filter(Boolean).join(' ');
  } else if (hostingView.link && hostingView.hostingExpiresAt !== null) {
    status.textContent += ' Hosting ends ' + formatTime(hostingView.hostingExpiresAt) + '.';
  }
  const awaitingTerm=state.features.siteTest&&paid&&matches&&state.order.status==='paid'&&
    !p?.receipts?.some(r=>r.orderId===orderId(state.order));
  if(awaitingTerm)status.textContent='Waiting for the updated hosting date. Check publishing status.';
  if(state.features.siteTest&&confirmed&&inv&&verifiedOwner()&&!state.publicationUncertain&&!awaitingTerm&&
      p?.state==='live'&&p.hostingExpiresAt>Date.now()&&/^\/i\/test\/[a-f0-9-]{36}\/$/.test(p.siteTestPath)){
    status.textContent='Test invitation published until '+formatTime(p.hostingExpiresAt)+'. Anyone with this link can open it.';
    const link=element('a','Open guest invitation');
    link.href=p.siteTestPath;link.target='_blank';link.rel='noopener noreferrer';
    const item=element('li'),copy=element('button','Copy guest link','studio-button');
    copy.type='button';
    copy.addEventListener('click',async()=>{
      if(state.inv!==inv||state.publication!==p||scopeMask||!verifiedOwner()||Date.now()>=p.hostingExpiresAt)return;
      try{
        await navigator.clipboard.writeText(link.href);
        if(state.inv===inv&&state.publication===p)tell('status','Guest link copied.');
      }catch{if(state.inv===inv)tell('status','Open the invitation and copy the address from your browser.');}
    });
    const qr=element('a','Download invitation QR');
    qr.href='/api/site-test/invitations/'+encodeURIComponent(inv.id)+'/qr';
    qr.download='invitation-qr.svg';
    const responses=element('a','Manage RSVP and guestbook','studio-button');
    responses.href='/api/site-test/invitations/'+encodeURIComponent(inv.id)+'/responses';
    responses.target='_blank';responses.rel='noopener noreferrer';
    item.append(link,copy,qr,responses);list.append(item);
  }
  if(state.features.siteTest&&confirmed&&inv&&verifiedOwner()&&!state.publicationUncertain&&!awaitingTerm&&p?.publicationTag){
    if(p.hostingExpiresAt>Date.now()){
      const item=element('li');
      const update=element('button',p.state==='live'?'Republish saved changes':'Restore guest link','studio-button');
      update.type='button';update.dataset.action='site-publish';
      item.append(update);
      if(p.state==='live'){
        const withdraw=element('button','Take invitation offline','studio-button');
        withdraw.type='button';withdraw.dataset.action='site-withdraw';item.append(withdraw);
      }else status.textContent='Invitation offline. Restore it to publish your saved version at the same address.';
      list.append(item);
    }else status.textContent='Test hosting expired. The guest link is offline.';
    for(const receipt of p.receipts??[]){
      const line=element('li');
      line.append(element('strong',receipt.renewal?'Test renewal':'Test purchase'),
        element('span','₹1,999 · No real charge · '+formatTime(receipt.paidAt),'studio-small'),
        element('span',receipt.orderId,'studio-small'));
      list.append(line);
    }
  }
  show(status, Boolean(status.textContent));
  // Existing support pilot only; no case is filed or resource disclosed here.
  const support = $('publication-support');
  if (support) show(support, Boolean(publicActionsAllowed && inv && verifiedOwner() && !formalCandidate(inv)
    && p?.entitled === true && retry && !state.publicationUncertain && p.state !== 'expired'));
  show($('refresh-publication'), (publicActionsAllowed || (confirmed && state.features.siteTest && verifiedOwner())) && Boolean(inv) && (paid || pending || !p || state.publicationUncertain || linkUnconfirmed));
  if (hostingView.link) {
    const label = hostingView.state === 'last-known' ? 'Open last known guest link'
      : hostingView.state === 'withdrawal-pending' ? 'Open current guest link (view only)' : 'Open permanent invitation';
    const hint = hostingView.state === 'withdrawal-pending' ? 'Do not share this link while taking the invitation offline.'
      : hostingView.canCopy ? 'Share this link yourself. Invitations and reminders are not sent automatically.' : '';
    const permanentRow=element('li');permanentRow.dataset.permanentPublication='true';
    linkLine(list, label, hostingView.link, hint, permanentRow, hostingView.canCopy);
  }
  if (inv && hostingView.canDownloadQr) {
    const qr=element('a','Download invitation QR');
    qr.href=invitePath(inv.id)+'/qr';
    qr.download='invitation-qr.svg';
    list.lastElementChild.append(qr);
  }
  const checkoutOrder = matches ? orderId(state.order) : '';
  if (/^shv_[a-f0-9]{32}$/.test(checkoutOrder)) {
    const path = state.features.siteTest ? '/api/site-test/orders/'+checkoutOrder+'/preview'
      : '/preview/' + encodeURIComponent(inv.id) + '/checkout/' + checkoutOrder + '/';
    const item = element('li'), link = element('a', 'Preview checkout version (private)');
    link.href = path; link.target = '_blank'; link.rel = 'noopener noreferrer';
    item.append(link, element('span', 'The version saved for this checkout, not your latest draft.', 'studio-small'));
    list.append(item);
  }
  showPaymentState(matches ? state.order : null);
  renderPublicationCorrection();designSwitchUI?.render();calendarReviewUI?.render();
}
// Readback results are ordered by initiation, not network completion. An
// accepted status or an explicit uncertainty hold supersedes outstanding reads.
let publicationReadRequest = 0;
const obsoletePublicationRead = Symbol('obsolete publication read');
function acceptPublicationStatus(data) {
  const latest = unwrap(data, 'publication');
  if (!['live', 'unpublished', 'expired', 'not-published'].includes(latest?.state)) throw new ApiError(502, {});
  publicationReadRequest++;
  aliasPublicationPending=null;
  // The owner guestbook service independently checks the active publication and policy.
  // An unchanged or initial publication observation must not discard an explicit open.
  if(state.publication&&(state.publication.state!==latest.state||state.publication.publicId!==latest.publicId||state.publication.liveGeneration!==latest.liveGeneration||state.publication.hostingExpiresAt!==latest.hostingExpiresAt||state.publication.pending?.kind!==latest.pending?.kind||state.publication.pending?.generation!==latest.pending?.generation)){if(customerGuestbookOwnerMount)clearGuestbookOwner();rsvpAggregateUI?.clear();}
  state.publication = latest;
  state.publicationUncertain = false;
  renderPublication();
  renderGuestbookOwner();rsvpAggregateUI?.render();
  return latest;
}
function holdUnconfirmedPublication() {
  clearGuestbookOwner();
  rsvpAggregateUI?.clear();
  const focus = document.activeElement;
  publicationReadRequest++;
  aliasPublicationPending=null;
  state.publicationUncertain = true;
  renderPublication();
  if (focus === $('publish') || focus === document.body) $('refresh-publication').focus();
  tell('error', 'The publishing status couldn’t be confirmed. Check publishing status before sharing or retrying. No extra payment is needed.');
}
async function refreshPublication(reportError = true) {
  if(formalCandidate())return;
  const inv = state.inv, owner = verifiedOwner(), before = state.publication;
  if (!inv || !owner) return;
  const request = ++publicationReadRequest;
  aliasPublicationPending=request;aliasReadbackUI?.render();
  const current = () => state.inv === inv && verifiedOwner() === owner && request === publicationReadRequest;
  try {
    const data = await api(invitePath(inv.id) + '/publication');
    if (!current()) return obsoletePublicationRead;
    return acceptPublicationStatus(data);
  } catch (error) {
    if (!current()) return obsoletePublicationRead;
    if ([401, 403, 404].includes(error?.status)) {clearGuestbookOwner();rsvpAggregateUI?.clear();}
    if (state.features.siteTest && before?.publicationTag && state.publication===before) {
      state.publicationUncertain=true;
      renderPublication();
    }
    if (!reportError || state.publication !== before) return;
    // A failed read cannot certify a previously confirmed guest link or paid
    // retryable failure as current. Recheck status before another action.
    if ((safeLocalUrl(before?.url) || (before?.state === 'not-published' && before.entitled === true && retryablePublication(before))) && ![401, 403, 404].includes(error?.status)) {
      clearGuestbookOwner();
      rsvpAggregateUI?.clear();
      state.publicationUncertain = true;
      renderPublication();
    }
    if (state.publicationUncertain && ![401, 403].includes(error?.status)) {
      tell('error', 'Publishing status is still unavailable. Check again before sharing or retrying.');
    } else if (!(error instanceof ApiError && error.status === 404)) {
      tell('error', publicError(error, 'Your publishing status couldn’t be loaded.'));
    }
  }finally{
    if(aliasPublicationPending===request){aliasPublicationPending=null;aliasReadbackUI?.render();}
  }
}
async function refreshCheckout(reportError = true) {
  if(formalCandidate())return;
  const inv = state.inv, before = state.order;
  if (!inv) return;
  try {
    const data = await api(invitePath(inv.id) + '/orders');
    if (state.inv !== inv || state.order !== before) return;
    if (!(data && Object.hasOwn(data, 'order'))
        || (data.order !== null && (!orderId(data.order) || orderInviteId(data.order) !== inv.id))) throw new ApiError(502, {});
    state.order = data.order;
    state.orderChecked = true;
    renderPublication();
    return true;
  } catch (error) {
    if (reportError && state.inv === inv) tell('error', 'Checkout status couldn’t be checked. Please try checking again before starting payment.');
  }
}
let cashfreeLoader;
function loadCashfree() {
  if (typeof window.Cashfree === 'function') return Promise.resolve(window.Cashfree);
  if (cashfreeLoader) return cashfreeLoader;
  cashfreeLoader = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    let timer = setTimeout(() => { script.remove(); reject(new Error('Checkout SDK timed out')); }, 12000);
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.async = true;
    script.addEventListener('load', () => {
      clearTimeout(timer);
      if (typeof window.Cashfree === 'function') resolve(window.Cashfree);
      else reject(new Error('Checkout SDK unavailable'));
    }, { once: true });
    script.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Checkout SDK unavailable')); }, { once: true });
    document.head.append(script);
  }).catch((e) => { cashfreeLoader = null; throw e; });
  return cashfreeLoader;
}
function setCheckoutPhoneError(message = '') {
  const phone = $('checkout').elements.namedItem('customerPhone');
  const notice = $('checkout-phone-error');
  if (message) phone.setAttribute('aria-invalid', 'true');
  else phone.removeAttribute('aria-invalid');
  notice.textContent = message;
  show(notice, Boolean(message));
}
async function checkout(event) {
  if(designSwitchLock){event.preventDefault();return;}
  if(formalCandidate()){event.preventDefault();return;}
  event.preventDefault();
  const form = event.currentTarget;
  await busy(event.submitter || form.querySelector('button'), async () => {
    const inv = state.inv;
    const owner = verifiedOwner(), selection = state.choosing, account = state.user;
    let epoch = scopeEpoch;
    const currentScope = () => Boolean(state.features.catalogueConfirmed && owner && verifiedOwner() === owner && scopeEpoch === epoch
      && state.choosing === selection && !scopeMask && state.inv === inv && !document.hidden);
    const prior = orderInviteId(state.order) === inv?.id ? state.order : null;
    const renew=Boolean(prior&&siteRenewal(prior));
    if (!inv || !state.orderChecked || state.returnedPaymentPhase || state.paymentCheckNeedsRetry || state.publication?.entitled
        || safeLocalUrl(state.publication?.url) || (serverPaid(prior)&&!renew)) return;
    const resume = resumableCheckout(prior);
    if (!state.features.catalogueConfirmed || (!state.features.checkoutEnabled && !(resume && state.features.resumeOnly))) return;
    if (!resume && !renew && (!state.publication || (prior && !['expired','failed','canceled','cancelled','terminated'].includes(checkoutStatus(prior)))
        || !invitationTitlePresent() || !(await ensureSaved()))) return;
    if (!currentScope() || (!resume && (state.dirty || state.flight || state.uploading))) return;
    const displayedQuote = resume ? sandboxQuote(prior) : state.features.sandboxPrice;
    if (!displayedQuote) { tell('error', 'The checkout amount is unavailable. Check payment status before paying.'); return; }
    const phone = form.elements.namedItem('customerPhone');
    const enteredPhone = phone.value;
    const customerPhone = plain(getForm(form).customerPhone).trim();
    if ((!resume || checkoutStatus(prior) === 'creating') && !customerPhone) return;
    setCheckoutPhoneError();
    let data;
    try {
      data = await api(invitePath(inv.id) + '/orders', { method: 'POST',
        headers: resume ? {} : { 'X-Reviewed-Draft-Version': String(inv.version) }, json: {
        customerPhone, ...(!resume && state.features.hostingOffer ? {hostingOfferKey:$('hosting-plan').value} : {}),
        ...(renew ? {renewalOf:orderId(prior)} : {}),
        ...(resume ? { resumeOrderId: orderId(prior) } : {}),
      } });
    } catch (error) {
      if (state.inv !== inv) return;
      const recoveryFocus = document.activeElement;
      state.orderChecked = false;
      renderPublication();
      const readbackConfirmed = await refreshCheckout(false);
      if (state.inv !== inv) return;
      const confirmedNoOrder = !prior && !resume && readbackConfirmed && state.order === null;
      if (confirmedNoOrder && error instanceof ApiError && error.status === 400 && error.data.error === 'CUSTOMER_PHONE_INVALID') {
        if (phone.value !== enteredPhone || form.hidden || phone.disabled) return;
        setCheckoutPhoneError('Enter a 10-digit phone number. You can include +91.');
        const active = document.activeElement;
        if (active === recoveryFocus || active === document.body || form.contains(active)) phone.focus();
        return;
      }
      if (confirmedNoOrder && error instanceof ApiError && error.data?.error === 'reviewed_draft_changed') {
        tell('error', 'Your saved invitation changed. Reopen it and review the latest version before checkout.');
        return;
      }
      if (confirmedNoOrder && error instanceof ApiError && error.data.error === 'hosting_offer_changed') {
        clearCatalogueCapabilities();
        renderPublication();
        try {
          if (!(await loadCatalogue())) throw new ApiError(503, {});
          if (state.inv !== inv) return;
          renderPublication();
          tell('error', state.features.checkoutEnabled
            ? 'The offer changed. Review the updated price and choose a plan again.'
            : 'This offer has ended. No order was placed.');
        } catch {
          if (state.inv === inv) tell('error','Could not refresh pricing. Reload before placing an order.');
        }
        return;
      }
      if (error instanceof ApiError && error.data?.error === 'RAZORPAY_AUTH_FAILED') {
        tell('error', 'Razorpay could not authenticate this store. Contact support before retrying.');
        return;
      }
      const canFixPhoto = confirmedNoOrder
        && error instanceof ApiError && error.status === 409 && error.data.error === 'CHECKOUT_MEDIA_UNAVAILABLE';
      tell('error', canFixPhoto
        ? 'A photo in this saved invitation isn’t available. Replace or remove it, save your changes, then try checkout again.'
        : 'Checkout hasn’t been confirmed. Check the existing payment before trying again.');
      return;
    }
    const order = unwrap(data, 'order');
    if (state.inv !== inv) return;
    // A bodyless/malformed acknowledgement cannot confirm that checkout
    // creation or resumption failed. Keep a known resumed order for explicit
    // status recovery; otherwise check the invitation's recorded checkout.
    if (!order || typeof order !== 'object' || Array.isArray(order) || !orderId(order)) {
      if (!currentScope()) return;
      state.order = resume && orderId(prior) ? prior : null;
      state.orderChecked = Boolean(state.order);
      state.paymentCheckNeedsRetry = true;
      renderPublication();
      tell('status', 'Checkout isn’t confirmed. Check payment status before paying.');
      return;
    }
    // Razorpay is selected only by the exact server order response. Neither a
    // client plan selection nor an unknown/mixed provider can fall back.
    const providerMarks = [order?.paymentProvider, data?.paymentProvider].filter(value => value != null);
    const modeMarks = [order?.paymentMode, data?.paymentMode].filter(value => value != null);
    const razorpayMarker = value => value?.paymentProvider === 'razorpay' || value?.paymentMode === 'test' || value?.checkout != null;
    const legacyAlias = value => Boolean(value && (Object.hasOwn(value, 'payment_session_id')
      || Object.hasOwn(value, 'paid') || Object.hasOwn(value, 'paymentVerified')));
    // Keep only a known immutable provider order pin on the mounted invitation
    // object. Status reads deliberately omit checkout metadata. A reload has
    // no local provider-order pin and must rely on the authoritative server.
    const remembered = resume && inv.razorpayCheckoutPin?.ownerId === owner
      && inv.razorpayCheckoutPin.orderId === orderId(prior) ? inv.razorpayCheckoutPin : null;
    const priorRazorpay = resume && prior.paymentProvider === 'razorpay' && prior.paymentMode === 'test'
      && prior.paymentSessionId == null && !legacyAlias(prior);
    const isRazorpay = razorpayMarker(order) || razorpayMarker(data) || (resume && razorpayMarker(prior)) || Boolean(remembered);
    if (isRazorpay) {
      if (!currentScope()) return;
      const actualQuote = sandboxQuote(order);
      const quoted = actualQuote && actualQuote.amountPaisa === displayedQuote.amountPaisa && actualQuote.currency === displayedQuote.currency;
      const payable = order?.status === 'active' && order.entitled === false;
      const candidate = order?.checkout;
      const validCheckout = payable ? candidate && Object.keys(candidate).sort().join(',') === 'amountPaisa,currency,keyId,mode,provider,providerOrderId'
        && candidate.provider === 'razorpay' && candidate.mode === 'test'
        && typeof candidate.keyId === 'string' && /^rzp_test_[A-Za-z0-9]{1,100}$/.test(candidate.keyId)
        && typeof candidate.providerOrderId === 'string' && /^order_[A-Za-z0-9]{1,120}$/.test(candidate.providerOrderId)
        && candidate.amountPaisa === order.amountPaisa && candidate.currency === order.currency
        && order.expiresAt > Date.now() && order.resumeBlocked !== true : candidate == null;
      const samePrior = !resume || (priorRazorpay && orderId(prior) === order.orderId
        && prior.invitationId === inv.id && prior.revisionId === order.revisionId && prior.expiresAt === order.expiresAt
        && prior.amountPaisa === order.amountPaisa && prior.currency === order.currency
        && (!payable || prior.checkout?.providerOrderId == null || prior.checkout.providerOrderId === candidate?.providerOrderId)
        && (!remembered || (remembered.revisionId === order.revisionId && remembered.expiresAt === order.expiresAt
          && remembered.amountPaisa === order.amountPaisa && remembered.currency === order.currency
          && (!payable || remembered.providerOrderId === candidate?.providerOrderId))));
      const exactOrder = order?.paymentProvider === 'razorpay' && order.paymentMode === 'test'
        && providerMarks.every(value => value === 'razorpay') && modeMarks.every(value => value === 'test')
        && !legacyAlias(order) && !legacyAlias(data)
        && (data === order || (data?.paymentSessionId == null && data?.checkout == null))
        && order.invitationId === inv.id && /^shv_[a-f0-9]{32}$/.test(order.orderId)
        && typeof order.revisionId === 'string' && order.revisionId.length > 0
        && order.paymentSessionId === null && typeof order.entitled === 'boolean'
        && Number.isSafeInteger(order.expiresAt) && order.expiresAt > 0
        && ['creating','active','paid_pending','paid','expired','failed','cancelled','canceled','terminated','superseded'].includes(order.status)
        && (order.entitled ? /^shv_[a-f0-9]{32}$/.test(order.entitlementOrderId) : order.entitlementOrderId === null)
        && order.duplicateCapture === (order.status === 'paid' && order.entitled && order.entitlementOrderId !== order.orderId)
        && Boolean(quoted) && Boolean(validCheckout) && samePrior;
      // Never display a mismatched response as an order in this invitation.
      state.order = exactOrder ? { ...order } : null;
      state.orderChecked = exactOrder;
      state.paymentCheckNeedsRetry = true;
      renderPublication();
      if (!exactOrder) {
        tell('status', 'Checkout isn’t confirmed. Check payment status before paying.');
        return;
      }
      const recorded = state.order;
      if (payable) inv.razorpayCheckoutPin = Object.freeze({
        ownerId: owner, orderId: recorded.orderId, revisionId: recorded.revisionId, expiresAt: recorded.expiresAt,
        providerOrderId: recorded.checkout.providerOrderId, amountPaisa: recorded.amountPaisa, currency: recorded.currency,
      });
      const current = pin => currentScope() && state.order === recorded && state.features.paymentCheckEnabled === true &&
        pin.ownerId === owner && pin.invitationId === inv.id && pin.orderId === recorded.orderId
        && pin.revisionId === recorded.revisionId && pin.providerOrderId === recorded.checkout?.providerOrderId
        && pin.amountPaisa === displayedQuote.amountPaisa && pin.currency === displayedQuote.currency;
      if (recorded.status === 'paid' || recorded.entitled === true) { state.paymentCheckNeedsRetry = false; renderPublication(); await refreshPublication(); return; }
      if (!state.features.paymentCheckEnabled || !currentScope()) {
        tell('status', 'Checkout isn’t ready. Check payment status before trying to pay.');
        return;
      }
      try {
        const { razorpayTestCheckout } = await import('./razorpay-test-checkout.js');
        if (!currentScope() || state.order !== recorded) return;
        let outcome;
        const result = await razorpayTestCheckout.launch({
          order: recorded, ownerId: owner, invitationId: inv.id, displayedQuote, eligible: true,
          isCurrent: current,
          restoreScope: async () => {
            const sameSelection = () => state.inv === inv && state.order === recorded &&
              state.user === account && verifiedOwner() === owner && state.choosing === selection &&
              !pendingCustomerSignOut && !document.hidden;
            if (!sameSelection()) return;
            const returningEpoch = scopeEpoch;
            if (await revalidateDashboardScope() && sameSelection() && !scopeMask && scopeEpoch === returningEpoch)
              epoch = returningEpoch;
          },
          verify: async ({ orderId: id, evidence }) => {
            if (!currentScope() || state.order !== recorded || id !== recorded.orderId) throw new ApiError(409, {});
            try {
              const verified = unwrap(await api(orderPath(id) + '/verify-razorpay', { method: 'POST', json: evidence }), 'order');
              outcome = 'verified';
              return verified;
            } catch (error) {
              if (error?.status === 503 && error.data?.error === 'RAZORPAY_PAYMENT_UNCONFIRMED') {
                outcome = 'capturing';
                // One status check after the server cooldown. Never repeat a charge.
                setTimeout(() => {
                  if (currentScope() && state.order === recorded && !serverPaid(recorded))
                    void refreshOrder(true).catch(showUnconfirmedPayment);
                }, 31000);
              }
              throw error;
            }
          },
          reconcile: async ({ orderId: id, reason }) => {
            outcome = reason;
            if (!currentScope() || state.order !== recorded || id !== recorded.orderId) throw new ApiError(409, {});
            return unwrap(await api(orderPath(id), { method: 'POST', json: {} }), 'order');
          },
        });
        if (!currentScope() || state.order !== recorded) return;
        if (result.kind === 'checked') {
          state.order = result.order;
          state.orderChecked = true;
          state.paymentCheckNeedsRetry = result.order.status !== 'paid' && result.order.entitled !== true;
          renderPublication();
          if (!state.paymentCheckNeedsRetry) {
            await refreshPublication();
            if (outcome === 'verified' && currentScope() && state.order === result.order)
              tell('status', 'Razorpay payment verified. You do not need to pay again.');
            return;
          }
        }
        const prefix = outcome === 'dismissed' ? 'Checkout closed. ' : outcome === 'failed' ? 'Payment failed. ' : '';
        tell('status', prefix + 'Payment isn’t confirmed yet. Check this order before paying.');
      } catch {
        if (currentScope() && state.order === recorded) tell('status', 'Checkout isn’t confirmed. Check payment status before paying.');
      }
      return;
    }
    if (state.features.teamTestCheckoutOnly || providerMarks.some(value => value !== 'cashfree_sandbox') || modeMarks.some(value => value !== 'sandbox')) {
      state.order = null;
      state.orderChecked = false;
      state.paymentCheckNeedsRetry = true;
      renderPublication();
      tell('status', 'Checkout isn’t ready. Check payment status before trying to pay.');
      return;
    }
    if (orderInviteId(order) && orderInviteId(order) !== inv.id) throw new ApiError(502, {});
    state.order = { ...order, invitationId: inv.id };
    renderPublication();
    if (serverPaid(order)) { await refreshPublication(); return; }
    const mode = order?.paymentMode ?? data?.paymentMode;
    const paymentSessionId = plain(order?.paymentSessionId || order?.payment_session_id || data?.paymentSessionId);
    if (mode !== 'sandbox' || !paymentSessionId) {
      tell('status', 'Checkout isn’t ready. Check payment status before trying to pay.');
      return;
    }
    // The catalogue may change between displaying the form and creating the order.
    // Never open the payment provider against an amount the owner hasn't reviewed.
    const actualQuote = sandboxQuote(order);
    if (!actualQuote || actualQuote.amountPaisa !== displayedQuote.amountPaisa || actualQuote.currency !== displayedQuote.currency) {
      tell('status', actualQuote
        ? 'The checkout amount changed. Review the saved amount, then resume this checkout if you agree.'
        : 'The checkout amount could not be confirmed. Check payment status before paying.');
      return;
    }
    const launch = await loadCashfree();
    const result = await launch({ mode: 'sandbox' }).checkout({ paymentSessionId, redirectTarget: '_self' });
    if (result?.error) tell('error', 'Checkout could not be opened. Check payment status or try again.');
    else if (orderId(state.order)) await refreshOrder();
  });
}
function showUnconfirmedPayment(error) {
  tell('error', error?.status === 429
    ? 'Payment is still being checked. Wait a moment, then check this order again before paying.'
    : 'Payment status couldn’t be confirmed. Check this order again before paying.');
}
async function refreshOrder(reconcile = false) {
  if(formalCandidate())return;
  const before = state.order;
  const inv = state.inv;
  if (!inv) return;
  if (!before || !orderId(before)) return refreshCheckout();
  const id = orderId(before);
  const path = orderPath(id);
  const read = async (options) => {
    const result = unwrap(await api(path, options), 'order');
    if (orderId(result) !== id || orderInviteId(result) !== inv.id) throw new ApiError(502, {});
    return result;
  };
  const stillSelected = () => state.inv === inv && state.order === before;
  const shouldReconcile = reconcile && state.features.catalogueConfirmed && state.features.paymentCheckEnabled && (!serverPaid(before)||state.features.siteTest);
  let order, verificationIssue;
  try {
    order = await read(shouldReconcile ? { method: 'POST', json: {} } : undefined);
  } catch (error) {
    if (!stillSelected()) return;
    if (!shouldReconcile || (error instanceof ApiError && error.status < 500 && ![408, 429].includes(error.status))) throw error;
    verificationIssue = error;
    // The check can fail or be rate-limited even after another attempt recorded the payment.
    // Read the same order without asking the provider again or opening checkout.
    try { order = await read(); }
    catch (readError) {
      if (!stillSelected()) return;
      state.paymentCheckNeedsRetry = true;
      renderPublication();
      if ([401, 403, 404].includes(readError?.status)) throw readError;
      showUnconfirmedPayment(verificationIssue);
      return;
    }
  }
  if (!stillSelected()) return;
  state.order = order;
  state.paymentCheckNeedsRetry = Boolean(verificationIssue) && !serverPaid(order);
  renderPublication();
  if (state.paymentCheckNeedsRetry) showUnconfirmedPayment(verificationIssue);
  else await refreshPublication();
}
async function publishInvitation(correction) {
  if(designSwitchLock)return;
  if(formalCandidate() || !state.features.catalogueConfirmed || state.features.teamTestCheckoutOnly)return;
  const inv = state.inv;
  if (!inv || state.publicationUncertain || blockElapsedModernPublish()) return;
  if (correction && (correction.inv !== inv || correction.version !== inv.version || state.dirty || state.flight
    || !canReviewCorrection() || correction.generation !== state.publication.pending.generation)) return;
  if (!correction && retryablePublication(state.publication)) {
    const generation = state.publication.pending.generation;
    const priorLink = safeLocalUrl(state.publication.url);
    let latest;
    try {
      const data = await api(invitePath(inv.id) + '/publication', { method: 'POST', json: { generation } });
      if (state.inv !== inv) return;
      latest = acceptPublicationStatus(data);
    } catch {
      // The response can be lost after the existing generation is promoted. Never enqueue another write here.
      if (state.inv !== inv) return;
      latest = await refreshPublication(false);
    }
    if (state.inv !== inv || latest === obsoletePublicationRead) return;
    const currentLink = latest?.state === 'live' && safeLocalUrl(latest.url);
    if (!latest) {
      holdUnconfirmedPublication();
    } else if (currentLink && latest.liveGeneration === generation) {
      tell('status', priorLink === currentLink ? 'The new version is published at the same link.' : 'Your invitation is published. The permanent link is ready.');
    } else if (currentLink && latest.liveGeneration > generation) {
      tell('status', 'A later version is already published at this link. This retry did not confirm the version you selected.');
    } else {
      tell('status', 'The requested version isn’t live yet. Check publishing status before sharing the update.');
    }
    return;
  }
  if (!correction && (state.publication?.pending || !invitationTitlePresent({ publication: true }) || !(await ensureSaved()))) return;
  if (state.inv !== inv || !state.features.catalogueConfirmed || state.features.teamTestCheckoutOnly || blockElapsedModernPublish()) return;
  const signature = inv.id + ':' + inv.version + (correction ? ':correct:' + correction.generation : '');
  if (state.publishKey?.signature !== signature) state.publishKey = { signature, key: uid() };
  const payload = { idempotencyKey: state.publishKey.key, ...(correction ? {
    replacesFailedGeneration: correction.generation, draftVersion: correction.version,
  } : {}) };
  let result, unconfirmed = false;
  try {
    const data = await api(invitePath(inv.id) + '/publish', { method: 'POST', json: payload });
    if (state.inv !== inv) return;
    result = unwrap(data, 'publication');
    state.publishKey = null;
    if (correction) {
      state.correctionReview = null;
      renderPublicationCorrection();
      $('refresh-publication').focus();
    }
  } catch (error) {
    if (state.inv !== inv) return;
    if (correction && error instanceof ApiError && error.status === 409) {
      state.correctionReview = null;
      renderPublicationCorrection();
      $('refresh-publication').focus();
      const refreshed = await refreshPublication(false);
      if (state.inv !== inv || refreshed === obsoletePublicationRead) return;
      if (refreshed) tell('error', publicError(error, 'The corrected draft could not be published. Review the current saved draft and its publishing status.'));
      else holdUnconfirmedPublication();
      return;
    }
    if (error instanceof ApiError && error.status < 500 && error.status !== 408) throw error;
    // A timeout can lose the response after the generation is already queued.
    // Keep the same key and check status; never submit another request here.
    unconfirmed = true;
  }
  const latest = await refreshPublication(false);
  if (state.inv !== inv || latest === obsoletePublicationRead) return;
  if (!latest) {
    holdUnconfirmedPublication();
  } else if (unconfirmed) {
    tell('status', 'This publish request couldn’t be confirmed. Review the current status before sharing or retrying.');
  } else if (correction && Number.isSafeInteger(result?.generation) && latest.liveGeneration > result.generation && safeLocalUrl(latest.url)) {
    tell('status', 'A later version is already published at this link. The corrected version you selected was not confirmed.');
  } else if (Number.isSafeInteger(result?.generation) && (correction ? latest.liveGeneration === result.generation
    : latest.liveGeneration >= result.generation) && safeLocalUrl(latest.url)) {
    tell('status', 'Your permanent invitation link is ready.');
  } else {
    tell('status', 'Publishing was requested. Check publishing status before sharing the update.');
  }
}
function invitationTitlePresent({ publication = false } = {}) {
  if (plain(state.inv?.draft.title).trim()) return true;
  tell('error', 'Add an invitation title before previewing or publishing.');
  if (publication && state.inv && !formalCandidate()) {
    setPrivatePreviewTitleGuidance(true, 'Add an invitation title before publishing.');
  }
  $('draft-form').elements.namedItem('title').focus();
  return false;
}
// A deliberate ordinary preview or publication refusal links the same title input.
// Keep the existing note ID so an older cached shell still behaves safely.
function setPrivatePreviewTitleGuidance(invalid, message = 'Add an invitation title before previewing.') {
  const title=$('draft-form')?.elements.namedItem('title'), note=$('private-preview-title-error');
  if(!title||!note)return; // Older cached shell keeps the original global message.
  const tokens=(title.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean);
  if(invalid){
    note.textContent=message;
    show(note,true);
    if(!tokens.includes(note.id))title.setAttribute('aria-describedby',[...tokens,note.id].join(' '));
    title.setAttribute('aria-invalid','true');
  }else{
    if(tokens.includes(note.id)){
      const remaining=tokens.filter(id=>id!==note.id);
      if(remaining.length)title.setAttribute('aria-describedby',remaining.join(' '));
      else title.removeAttribute('aria-describedby');
      title.removeAttribute('aria-invalid');
    }
    note.textContent='';
    show(note,false);
  }
}
function setPrivatePreviewFeedback(message = '') {
  const feedback = $('private-preview-feedback');
  feedback.textContent = message;
  show(feedback, Boolean(message));
  if (!message) return;
  const link = $('private-preview');
  const box = link.getBoundingClientRect();
  // Bring the adjacent note into view only if the activating link is still in view and focused.
  if (document.activeElement === link && box.bottom > 0 && box.top < innerHeight) {
    $('private-preview-controls').scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }
}
function privatePreviewSaveFailure() {
  if (state.uploading) return 'Preview didn’t open. Wait for the image upload to finish before trying again.';
  if (state.saveConflict) return 'Preview didn’t open. Resolve the draft’s save conflict before trying again.';
  if ($('section-list').hasAttribute('data-section-retryable')) {
    return 'Preview didn’t open. Your edits are still in this tab. Choose Open private preview to try again.';
  }
  return 'Preview didn’t open. Check the draft’s save message before trying again.';
}
// One mounted-invitation preview wait, shared by its preview links. The
// link entry fences busy cleanup when that same DOM control is reused.
const privatePreviewWaits = new WeakMap();
async function openPrivatePreview(event) {
  if(designSwitchLock){event.preventDefault();return;}
  if(!formalGuard()){event.preventDefault();return;}
  const link = event.currentTarget;
  if(formalCandidate()&&(link.id!=='private-preview'||link.getAttribute('href')!=='/preview/'+encodeURIComponent(state.inv.id)+'/')){event.preventDefault();return;}
  const inv = state.inv;
  const existing = inv && privatePreviewWaits.get(inv);
  if (existing) {
    event.preventDefault();
    if (existing.timedOut && existing.current()) {
      setPrivatePreviewFeedback('Your draft is still saving. Keep this tab open, then choose Open private preview again.');
    }
    return;
  }
  const priorLink = privatePreviewWaits.get(link);
  if (priorLink && priorLink.inv !== inv) {
    privatePreviewWaits.delete(link);
    link.removeAttribute('aria-busy');
  }
  if (link.getAttribute('aria-busy') === 'true') { event.preventDefault(); return; }
  setPrivatePreviewFeedback();
  if (!inv || !invitationTitlePresent()) {
    event.preventDefault();
    if(inv&&!formalCandidate(inv))setPrivatePreviewTitleGuidance(true);
    return;
  }
  if (!formalCandidate(inv) && (!ownerDateReady({ focus: true }) || !ownerTimeReady({ focus: true }) || !ownerMapReady({ focus: true }) || !ownerCeremonyReady({ focus: true }))) {
    event.preventDefault();
    setSave('Not saved');
    setPrivatePreviewFeedback('Preview didn’t open. Correct the highlighted field before trying again.');
    return;
  }
  if (!state.dirty && !state.flight && !state.uploading && !state.saveConflict) return;
  event.preventDefault();
  const next = link.href;
  const selection = state.choosing, owner = verifiedOwner();
  const current = () => state.inv === inv && state.choosing === selection && Boolean(owner) && verifiedOwner() === owner;
  const attempt = { inv, current, timedOut: false };
  privatePreviewWaits.set(inv, attempt);
  privatePreviewWaits.set(link, attempt);
  link.setAttribute('aria-busy', 'true');
  setPrivatePreviewFeedback('Saving your changes before opening the preview…');
  let pending = null, timer;
  const ownBlank = () => {
    try { return Boolean(pending && !pending.closed && pending.location.href === 'about:blank'); }
    catch { return false; }
  };
  const closeBlank = () => { if (ownBlank()) pending.close(); };
  const releaseLink = () => {
    if (privatePreviewWaits.get(link) !== attempt) return;
    privatePreviewWaits.delete(link);
    link.removeAttribute('aria-busy');
  };
  try {
    try {
      pending = window.open('about:blank', '_blank');
      if (pending) pending.opener = null;
    } catch { pending = null; }
    // Bound the preview wait, not saving. The original ensureSaved attempt
    // remains responsible for acknowledgement and all existing save behavior.
    const saving = Promise.resolve().then(() => ensureSaved()).then(
      saved => ({ saved: Boolean(saved) }), () => ({ saved: false }));
    const result = await Promise.race([saving, new Promise(resolve => {
      timer = setTimeout(() => resolve({ timedOut: true }), 10000);
    })]);
    if (result.timedOut) {
      attempt.timedOut = true;
      closeBlank();
      if (current()) setPrivatePreviewFeedback('Preview didn’t open. Your draft is still saving. Keep this tab open, then choose Open private preview again.');
      // No duplicate popup/save while the original wait is still unsettled.
      // A late acknowledgement never navigates the cancelled preview.
      void saving.then(({ saved }) => {
        if (privatePreviewWaits.get(inv) !== attempt) return;
        privatePreviewWaits.delete(inv);
        if (!current()) return;
        setPrivatePreviewFeedback(saved
          ? 'Save check finished. Choose Open private preview again.'
          : privatePreviewSaveFailure());
      });
      return;
    }
    // A dismissed/reused tab or a change of invitation cancels this preview.
    if (!current() || scopeMask || (formalCandidate(inv) && (!formalAvailable(inv) || formalPending() || link.getAttribute('href')!=='/preview/'+encodeURIComponent(inv.id)+'/')) || (pending && !ownBlank())) {
      closeBlank();
      if (current()) setPrivatePreviewFeedback();
      return;
    }
    if (!result.saved) {
      closeBlank();
      setPrivatePreviewFeedback(privatePreviewSaveFailure());
      return;
    }
    setPrivatePreviewFeedback();
    if (!pending) location.assign(next); // Popup blocked: existing same-tab fallback.
    else pending.location.replace(next);
  } finally {
    clearTimeout(timer);
    releaseLink();
    if (!attempt.timedOut && privatePreviewWaits.get(inv) === attempt) privatePreviewWaits.delete(inv);
  }
}
document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return;
  const permanentLink=event.target.closest('#publication-link li[data-permanent-publication] a');
  if(permanentLink&&!permanentPublicationControlAvailable(permanentLink)){event.preventDefault();return;}
  const previewLink = event.target.closest('#preview-list li a');
  if (previewLink && !previewControlAvailable(previewLink)) { event.preventDefault(); return; }
  const mode = event.target.closest('button[data-auth-mode]');
  if (mode) { if (!authInFlight) { clearNotices(); setAuthMode(mode.dataset.authMode); } return; }
  const b = event.target.closest('button[data-action]');
  const action = b?.dataset.action;
  if (!action) return;
  const id = b.dataset.id;
  if (action.startsWith('section-') || action === 'gallery-remove') {
    changeSections(action, id, Number(b.dataset.index));
    return;
  }
  if (action === 'account') { accountPanel(true); return; }
  if (action === 'conflict-review') {
    if (boundSaveConflict()) $('conflict-title').focus();
    return;
  }
  if (action === 'conflict-clear-retained') {
    state.conflictRetained = null;
    renderRetainedConflictText();
    $('editor-title').focus();
    return;
  }
  if (action === 'withdraw-preview') { void withdrawPreview(b); return; }
  if (action === 'close-account') { accountPanel(false); return; }
  if (action === 'cover-remove' && state.inv) {
    if(!formalGuard())return;
    state.inv.draft.coverImageAssetId = '';
    renderCover(); touch(); return;
  }
  const conflictOverwriteFocus=action==='conflict-overwrite' && document.activeElement===b ? b : null;
  void busy(b, async () => {
    if (action === 'operator-mfa' && state.user?.emailVerified) {
      if (await ensureSaved()) location.assign('/app/operator-mfa/');
    }
    else if (action === 'google') await googleSignIn();
    else if (action === 'link-google') await googleSignIn(true);
    else if (action === 'sign-out') {
      if(pendingCustomerSignOut)return;
      const logoutOwner=ordinaryVerifiedDashboard()?verifiedOwner():null;
      clearGuestbookOwner();
      rsvpAggregateUI?.clear();
      if (!(await ensureSaved())) return;
      if(pendingCustomerSignOut)return;
      if(logoutOwner&&(!ordinaryVerifiedDashboard()||verifiedOwner()!==logoutOwner||scopeMask))return;
      const logoutAttempt=logoutOwner?{owner:logoutOwner,completed:false}:null;
      if(logoutAttempt){
        // Retire older checks and keep the private workspace concealed until
        // this one ordinary sign-out attempt has an actual response.
        pendingCustomerSignOut=logoutAttempt;
        scopeEpoch++;maskCustomerScope();
      }
      try{await authRequest('sign-out',{});}
      catch(error){
        if(logoutAttempt&&pendingCustomerSignOut===logoutAttempt)pendingCustomerSignOut=null;
        // A lost acknowledgement is not proof that the session remains.
        // Only ordinary Customer scope uses its existing fresh read fence.
        if(!logoutOwner||!ordinaryVerifiedDashboard()||verifiedOwner()!==logoutOwner)throw error;
        if(await revalidateDashboardScope({renew:true}))throw error;
        return;
      }
      if(logoutAttempt&&pendingCustomerSignOut===logoutAttempt)logoutAttempt.completed=true;
      location.assign(guestNaadu ? '/app/?template=naadu' : '/app/');
    } else if (action === 'resend-account' && state.user?.email) {
      await authRequest('send-verification-email', { email: state.user.email, callbackURL: guestNaadu ? '/app/?template=naadu' : adminEntry ? '/app/?entry=admin' : '/app/' });
      tell('status', 'If verification mail can be sent, check your inbox.');
    } else if (action === 'open-invite' && id) await openDashboardInvitation(id,{resumeCard:event.isTrusted?b:null});
    else if (action === 'conflict-reload') await resolveConflict('reload');
    else if (action === 'conflict-overwrite') await resolveConflict('overwrite', conflictOverwriteFocus);
    else if(action==='site-publish'||action==='site-withdraw'){
      const inv=state.inv,p=state.publication,owner=verifiedOwner(),publish=action==='site-publish';
      if(!inv||!owner||!state.features.siteTest||!p?.publicationTag||scopeMask||!b.isConnected)return;
      if(publish&&!(await ensureSaved()))return;
      const current=()=>state.inv===inv&&state.publication===p&&verifiedOwner()===owner&&!scopeMask;
      if(!current()||!confirm(publish?'Publish this saved version, including visible photos, for anyone with the link?':'Stop guest access now? You can restore this address later.'))return;
      try{
        const result=await api(invitePath(inv.id)+'/publication',{method:'POST',headers:{'X-Reviewed-Draft-Version':String(inv.version)},
          json:{tag:p.publicationTag,action:publish?'publish':'withdraw'}});
        if(!current())return;
        acceptPublicationStatus(result);
        tell('status',publish?'Saved invitation published at the same link.':'The guest link is offline.');
      }catch(error){
        if(current()){await refreshPublication();if(state.inv===inv)tell('error','Check the latest invitation status before trying again.');}
      }
    }
    else if (action === 'refresh-payment') await refreshOrder(true);
    else if (action === 'retry-returned-payment' && state.returnedPaymentPhase === 'retry') await checkReturnedPayment({ requested: true });
    else if (action === 'refresh-publication') await refreshPublication();
    else if (action === 'publish') await publishInvitation();
    else if (action === 'review-publication-correction') await reviewPublicationCorrection();
    else if (action === 'confirm-publication-correction') {
      if (state.correctionReview) await publishInvitation(state.correctionReview);
    } else if (action === 'cancel-publication-correction') {
      state.correctionReview = null;
      renderPublicationCorrection();
      $('review-publication-correction').focus();
    }
    else if (action === 'copy') {
      if (!state.features.catalogueConfirmed || state.features.teamTestCheckoutOnly || !previewControlAvailable(b) || !permanentPublicationControlAvailable(b)) return;
      const url = safeLocalUrl(b.dataset.url);
      // Clipboard completion describes the link whose button initiated the
      // request, not whichever invitation happens to be open when it settles.
      const ordinary = Boolean(ordinaryVerifiedDashboard());
      const inv = state.inv, invitationId = inv?.id, owner = verifiedOwner(), epoch = scopeEpoch, selection = state.choosing;
      const previewRow = b.closest('#preview-list li'), permanentRow = b.closest('li[data-permanent-publication]');
      const previewId = previewRow?.dataset.previewId;
      const current = () => {
        if (!ordinary) return true;
        if (!ordinaryVerifiedDashboard() || !owner || verifiedOwner() !== owner || !inv ||
            state.inv !== inv || inv.id !== invitationId || inv.formalOwnerId !== owner || formalCandidate(inv) ||
            scopeEpoch !== epoch || state.choosing !== selection || scopeMask || document.hidden ||
            !state.features.catalogueConfirmed || state.features.teamTestCheckoutOnly || !b.isConnected ||
            !b.matches('button[data-action="copy"]') || !url || safeLocalUrl(b.dataset.url) !== url) return false;
        if (previewRow) {
          const grant = state.previews.find(p => p.id === previewId);
          return Boolean(previewRow.isConnected && previewRow.parentElement === $('preview-list') &&
            b.closest('#preview-list li') === previewRow && previewRow.dataset.previewId === previewId &&
            state.features.sharedPreviewsEnabled && grant && !previewRevoked(grant) &&
            Number.isFinite(previewExpiryTime(grant)) && !previewExpired(grant) && safeLocalUrl(grant.url) === url);
        }
        if (permanentRow) {
          const view = customerHostingPresentation(state.publication, {origin:location.origin,now:Date.now(),uncertain:state.publicationUncertain});
          return Boolean(permanentRow.isConnected && permanentRow.parentElement === $('publication-link') &&
            b.closest('li[data-permanent-publication]') === permanentRow && view.canCopy && view.link === url);
        }
        return false;
      };
      try {
        if (!url || !navigator.clipboard?.writeText) throw new Error();
        await navigator.clipboard.writeText(url);
        if (current()) tell('status', 'Link copied.');
      } catch { if (current()) tell('status', 'Clipboard access is unavailable. Open the link and copy it from your address bar.'); }
    }
  });
});
for(const eventName of ['auxclick','contextmenu'])document.addEventListener(eventName,event=>{
  if(!(event.target instanceof Element))return;
  const link=event.target.closest('#publication-link li[data-permanent-publication] a');
  if(link&&!permanentPublicationControlAvailable(link))event.preventDefault();
});
$('guest-workspace')?.addEventListener('guest-request-sign-in', () => {
  if (!guestNaadu || state.user || (!state.auth.password && !state.auth.google)) return;
  show($('auth'), true);
  setAuthMode('signin');
});
$('auth-form').addEventListener('submit', authSubmit);
$('create-invite').addEventListener('submit', createInvite);
$('template-select').addEventListener('change',event=>{
  const selector=event.currentTarget,owner=verifiedOwner();
  if(!ordinaryVerifiedDashboard()||scopeMask||document.hidden||catalogueStatus!=='ready'||selector.disabled)return;
  const id=selector.value;
  catalogueChoice=owner&&state.templates.some(t=>t.id===id)?{owner,id}:null;
});
$('draft-form').addEventListener('input', formChange);
$('draft-form').addEventListener('change', formChange);
// Native date segments can clear badInput without changing the exposed blank value or emitting input/change.
$('draft-form').addEventListener('keyup', (event) => {
  const input = event.target;
  if (input.name === 'eventDate' && input.value === '' && ((!formalCandidate() && input.validity.badInput) || (input.getAttribute('aria-invalid') === 'true' && !input.validity.badInput))) formChange(event);
  if (!formalCandidate() && input.name === 'eventTime' && input.value === '' && (input.validity.badInput || input.getAttribute('aria-invalid') === 'true')) formChange(event);
});
$('draft-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const submitter = event.submitter;
  const sectionRetry = submitter?.hasAttribute('data-section-save-retry');
  if (sectionRetry) {
    if (!$('section-list').hasAttribute('data-section-retryable') || !state.dirty || state.flight || state.saveConflict || state.uploading) return;
    submitter.closest('[role="group"]')?.focus({ preventScroll: true });
  }
  if (!ownerDateReady({ focus: !sectionRetry }) || !ownerTimeReady({ focus: !sectionRetry }) || !ownerMapReady({ focus: !sectionRetry }) || !ownerCeremonyReady({ focus: !sectionRetry })) { setSave('Not saved'); return; }
  const retry = submitter?.id === 'draft-save-retry';
  if (retry) $('save-state').focus();
  void busy(submitter || $('draft-save-primary') || $('draft-form').querySelector('[type=submit]'), ensureSaved, { clearGlobalNotices: !retry && !sectionRetry });
});
$('cover-file').addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) void uploadFile(file);
});
$('owner-add-ceremony')?.addEventListener('click',addOwnerCeremony);
$('owner-ceremony-list')?.addEventListener('input',ownerCeremonyChange);
$('owner-ceremony-list')?.addEventListener('change',ownerCeremonyChange);
// Native blank date segments can change validity without an input/change event.
$('owner-ceremony-list')?.addEventListener('keyup',event=>{
  const input=event.target;
  if(!formalCandidate()&&input instanceof HTMLInputElement&&['date','time'].includes(input.dataset.field)&&input.value===''&&
    (input.validity.badInput||input.getAttribute('aria-invalid')==='true'))ownerCeremonyChange(event);
});
$('owner-ceremony-list')?.addEventListener('click',ownerCeremonyAction);
$('undo-section-delete')?.addEventListener('click', undoSectionDeletion);
$('conflict-field')?.addEventListener('change', () => { $('conflict-keep-text').checked = false; renderConflictText(); });
document.addEventListener('focusin', (event) => { if (boundSaveConflict()) placeSaveConflictCue(event.target); });
window.addEventListener('pagehide', () => {
  removedSection = null; renderSectionUndo();
  state.conflictRetained = null; renderRetainedConflictText();
});
document.addEventListener('pointerdown', holdFocusedSectionActionsLayout, { capture: true, passive: true });
{
  const list = $('section-list');
  const source = () => draggedSection?.inv === state.inv && list.contains(draggedSection?.grip) ? draggedSection : null;
  const dropCard = (event) => {
    const card = event.target instanceof Element && event.target.closest('li[data-section]');
    return card && card.parentElement === list ? card : null;
  };
  const clearHover = () => list.querySelector('[data-drop-here]')?.removeAttribute('data-drop-here');
  list.addEventListener('dragstart', event => {
    const grip = event.target.closest?.('[data-drag-section]');
    const card = dropCard(event);
    if (!card || !grip || grip.dataset.dragSection !== card.dataset.section || !event.dataTransfer) return;
    draggedSection = { inv: state.inv, grip, id: card.dataset.section };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', 'Invitation section');
  });
  list.addEventListener('dragover', event => {
    const card = dropCard(event), drag = source();
    if (!drag || !card) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    clearHover();
    if (card.dataset.section !== drag.id) card.dataset.dropHere = '';
  });
  list.addEventListener('dragleave', event => {
    if (!list.contains(event.relatedTarget instanceof Node ? event.relatedTarget : null)) clearHover();
  });
  list.addEventListener('drop', event => {
    const drag = source(), card = dropCard(event);
    if (!drag) return; // External files, links and text are not reordering events.
    event.preventDefault();
    clearHover();
    draggedSection = null;
    if (!card) return;
    const index = state.inv.draft.sections.findIndex(section => section.id === card.dataset.section);
    changeSections('section-drop', drag.id, index);
  });
  list.addEventListener('dragend', () => {
    if (source()) {
      const status = $('section-move-status');
      if (status) status.textContent = 'Order unchanged. Drop onto another section in this list, or use Move up and Move down.';
    }
    clearHover();
    draggedSection = null;
  });
}
$('section-list').addEventListener('input', sectionChange);
$('section-list').addEventListener('change', sectionChange);
for(const eventName of ['click','keydown','change','input']) $('section-list').addEventListener(eventName,()=>queueMicrotask(()=>{
  if(!formalCandidate())return;
  const pending=formalPending(), was=formalPendingBefore;formalPendingBefore=pending;
  if(pending&&!was&&['checking','recording'].includes(state.inv.formalReview?.state)){formalReviewSeq++;state.inv.formalReview=null;}
  renderFormalReview();
  if(was&&!pending){
    if(formalNeedsRefresh)renderSections();
    if(state.dirty&&!state.flight&&!state.saveConflict){clearTimeout(state.timer);state.timer=setTimeout(()=>void flushDraft(),650);}
    else void refreshFormalReview();
  }
}));
$('formal-review-check')?.addEventListener('click',()=>void refreshFormalReview());
$('formal-review-record')?.addEventListener('click',()=>void refreshFormalReview(true));
window.addEventListener('shubhavele-formal-v8-ready',()=>{if(formalCandidate()&&!formalPending()){renderEditor();void refreshFormalReview();}});
$('add-section').addEventListener('submit', addSection);
$('share-preview').addEventListener('submit', sharePreview);
$('checkout').addEventListener('submit', checkout);
$('checkout').elements.namedItem('customerPhone').addEventListener('input', () => setCheckoutPhoneError());
$('private-preview').addEventListener('click', openPrivatePreview);
// A clean ordinary link keeps the browser's native middle-click behavior.
// Pending edits use the same save-before-preview contract as a normal click.
$('private-preview').addEventListener('auxclick',event=>{if(event.button===1&&ordinaryVerifiedDashboard()&&!formalCandidate())void openPrivatePreview(event)});
$('chapter-study')?.addEventListener('click', openPrivatePreview);
$('returned-publishing-link').addEventListener('click', (event) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !hasPublishingReturn()) return;
  event.preventDefault();
  const target = ['publish', 'review-publication-correction', 'refresh-publication']
    .map(id => $(id)).find(button => !button.hidden && !button.disabled) || $('publishing-heading');
  target.focus();
});
$('password-change').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = getForm(form);
  void busy(event.submitter || form.querySelector('[type=submit]'), async () => {
    await authRequest('change-password', { currentPassword: data.currentPassword, newPassword: data.newPassword, revokeOtherSessions: true });
    form.reset();
    tell('status', 'Password updated.');
  });
});
window.addEventListener('beforeunload', (event) => {
  if (state.dirty || state.flight || state.uploading || formalPending() || planningUI?.hasPending() || registrationUI?.hasPending() || calendarReviewUI?.guardNavigation()===false) {
    event.preventDefault();
    event.returnValue = '';
  }
});
const sectionSelect = $('add-section').elements.namedItem('type');
for (const [type, label] of Object.entries(sectionNames)) {
  const option = element('option', label);
  option.value = type;
  sectionSelect.append(option);
}

// Only the existing verified owned detail can carry the design-copy marker.
// No pin, catalogue choice, comparison URL or local browser state offers it.
async function loadDesignCopy() {
  const module = await import('./design-copy.js');
  if (designCopyUI) return;
  designCopyModule = module;
  designCopyUI=module.createDesignCopyController({
    readContext:()=>{
      const inv=state.inv,owner=verifiedOwner();
      if(!inv||!ordinaryVerifiedDashboard()||!owner||scopeMask||document.hidden||formalCandidate(inv)||inv.designCopyOwner!==owner||inv.designCopySelection!==state.choosing)return null;
      const paid=inv.designCopy?.sourceKind==='paid-current-saved-draft';
      let localPaid=false;
      if(paid){try{
        const origin=$('design-copy-panel')?.dataset.paidLocalOrigin,u=new URL(origin);
        localPaid=u.origin===origin&&origin===location.origin&&u.protocol==='https:'&&['localhost','127.0.0.1'].includes(u.hostname)&&!state.features.teamTestCheckoutOnly&&!knownTeamContext;
      }catch{}}
      return {inv,ownerId:owner,sourceId:inv.id,sourceVersion:inv.version,offer:paid&&!localPaid?null:inv.designCopy,epoch:scopeEpoch,selection:state.choosing,
        blocked:Boolean(state.dirty||state.flight||state.saveConflict||state.uploading||
          (paid?(!localPaid||createInFlight||authInFlight||state.returnedPaymentPhase||state.paymentCheckNeedsRetry||state.publicationUncertain):
            (state.order&&orderInviteId(state.order)===inv.id||state.publication?.entitled||safeLocalUrl(state.publication?.url))))};
    },
    api,openInvitation:id=>openDashboardInvitation(id)
  });
  mountDesignSwitch();
}

// Optional local frozen calendar review. Native own-detail marker is the
// sole availability carrier; old draft/version/owner state is never inferred.
function normalizeCalendarReviewMarker(v,invitationId,draftVersion){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!=='contract,draftVersion,invitationId,revisionId,snapshotDigest'||
    v.contract!=='local-frozen-ceremony-calendar-review/v1'||v.invitationId!==invitationId||v.draftVersion!==draftVersion||
    !Number.isSafeInteger(v.draftVersion)||v.draftVersion<1||
    typeof v.revisionId!=='string'||v.revisionId.length!==36||!(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/).test(v.revisionId)||
    typeof v.snapshotDigest!=='string'||v.snapshotDigest.length!==64||!(/^[a-f0-9]{64}$/).test(v.snapshotDigest))return null;
 return Object.freeze({...v});
}
function calendarReviewPanel(){
 const panel=$('customer-ceremony-calendar');
 return panel?.dataset.localOrigin===location.origin&&/^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin)?panel:null;
}
function calendarReviewBase(){
 const inv=state.inv,owner=verifiedOwner();
 if(!calendarReviewPanel()||!inv||!ordinaryVerifiedDashboard()||!owner||scopeMask||document.hidden||
    formalCandidate(inv)||inv.draft?.templateId!=='naadu'||!mountedNaaduCapability(inv)||
    state.features.teamTestCheckoutOnly||knownTeamContext||!state.features.catalogueConfirmed||catalogueStatus!=='ready'||
    state.dirty||state.flight||state.saveConflict||state.uploading||designSwitchLock)return null;
 return {inv,ownerId:owner,invitationId:inv.id,draftVersion:inv.version,epoch:scopeEpoch,selection:state.choosing};
}
function sameCalendarBase(c,n=calendarReviewBase()){
 return Boolean(c&&n&&c.inv===n.inv&&c.ownerId===n.ownerId&&c.invitationId===n.invitationId&&c.draftVersion===n.draftVersion&&c.epoch===n.epoch&&c.selection===n.selection);
}
function calendarReviewContext(){
 const c=calendarReviewBase();
 if(!c||c.inv.calendarReviewOwner!==c.ownerId||c.inv.calendarReviewSelection!==c.selection)return null;
 const marker=normalizeCalendarReviewMarker(c.inv.calendarReview,c.invitationId,c.draftVersion);
 return marker?{...c,marker,ready:true,localCalendarReview:true}:null;
}
function sameCalendarReview(c){
 const n=calendarReviewContext();
 return sameCalendarBase(c,n)&&c.marker?.revisionId===n.marker?.revisionId&&c.marker?.snapshotDigest===n.marker?.snapshotDigest;
}
const calendarHeaders=c=>({'x-invitation-context':encodeURIComponent(c.ownerId)});
function readCalendarPlan(c){
 if(!sameCalendarReview(c))return null;
 return api(invitePath(c.invitationId)+'/ceremony-calendar?draftVersion='+encodeURIComponent(String(c.draftVersion)),{headers:calendarHeaders(c)}).then(result=>{
  const p=result?.plan;
  if(!sameCalendarReview(c)||p?.revisionId!==c.marker.revisionId||p?.snapshotDigest!==c.marker.snapshotDigest)return null;
  return result;
 });
}
async function calendarOperation(c,body,action){
 if(!sameCalendarReview(c)||!['review','confirm'].includes(action)||body?.expectedOwnerId!==c.ownerId||
    body.snapshotDigest!==c.marker.snapshotDigest||body.command?.invitationId!==c.invitationId||
    body.command?.draftVersion!==c.draftVersion||body.command?.revisionId!==c.marker.revisionId)throw new ApiError(409,{error:'invitation_account_changed'});
 const result=await api(invitePath(c.invitationId)+'/ceremony-calendar/'+action,{method:'POST',json:body,headers:calendarHeaders(c)});
 if(!sameCalendarReview(c))throw new ApiError(409,{error:'invitation_account_changed'});
 return result;
}
let calendarMarkerRequest=0;
async function refreshCalendarReviewMarker(c){
 if(!sameCalendarBase(c))return;
 const ticket=++calendarMarkerRequest,current=()=>ticket===calendarMarkerRequest&&sameCalendarBase(c);
 c.inv.calendarReview=null;calendarReviewUI?.render();
 try{
  const item=unwrap(await api(invitePath(c.invitationId),{headers:calendarHeaders(c)}),'invitation');
  if(!current()||item?.id!==c.invitationId||item.version!==c.draftVersion||item.draft?.templateId!=='naadu')return;
  c.inv.calendarReview=normalizeCalendarReviewMarker(item.calendarReview,c.invitationId,c.draftVersion);
  c.inv.calendarReviewOwner=c.ownerId;c.inv.calendarReviewSelection=c.selection;
 }catch{/* No current exact native capability. */}
 finally{if(current())calendarReviewUI?.render();}
}

// Explicit local Customer same-draft design review. Only exact native
// selected-detail capability can show it; local flags alone grant nothing.
function localDesignSwitchPanel(){
  if(typeof designCopyModule.normalizeCustomerTemplateSwitchMarker!=='function')return null;
  const panel=$('design-switch-panel');
  try{
    const u=new URL(panel?.dataset.localOrigin);
    return u.origin===panel.dataset.localOrigin&&u.origin===location.origin&&u.protocol==='https:'&&['localhost','127.0.0.1'].includes(u.hostname)?panel:null;
  }catch{return null;}
}
function readDesignSwitchContext(){
  const inv=state.inv,owner=verifiedOwner();
  if(!localDesignSwitchPanel()||!inv||!ordinaryVerifiedDashboard()||!owner||scopeMask||document.hidden||formalCandidate(inv)||
    inv.designSwitchOwner!==owner||inv.designSwitchSelection!==state.choosing||state.features.teamTestCheckoutOnly||knownTeamContext)return null;
  return {inv,ownerId:owner,invitationId:inv.id,sourceVersion:inv.version,marker:inv.designSwitch,epoch:scopeEpoch,selection:state.choosing,ready:true,
    blocked:Boolean(state.dirty||state.flight||state.saveConflict||state.uploading||createInFlight||authInFlight||customerMutationRequests||customerBusyJobs||
      catalogueStatus!=='ready'||!state.features.catalogueConfirmed||!state.orderChecked||state.order||
      state.publicationUncertain||state.publication?.state!=='not-published'||state.publication?.pending!==null||state.publication?.entitled||safeLocalUrl(state.publication?.url)||
      state.previews.length>0||state.correctionReview||state.returnedPaymentPhase||state.paymentCheckNeedsRetry||privatePreviewWaits.has(inv)||planningUI?.hasPending()||registrationUI?.hasPending())};
}
function sameDesignSwitchHost(c,n){
  return Boolean(c&&n&&c.inv===n.inv&&c.invitationId===n.invitationId&&c.sourceVersion===n.sourceVersion&&c.ownerId===n.ownerId&&c.epoch===n.epoch&&c.selection===n.selection&&n.ready&&!n.blocked);
}
function releaseDesignSwitchLock(lock){
  if(!lock||designSwitchLock!==lock)return;
  designSwitchLock=null;
  // Only these sibling containers were set inert by this exact lock. Leave
  // scopeMask's independent workspace/account ancestor protection intact.
  for(const node of lock.parts)if(node.isConnected)node.inert=false;
}
function beginDesignSwitchWrite(c){
  if(designSwitchLock||!sameDesignSwitchHost(c,readDesignSwitchContext()))return null;
  if((planningUI&&!planningUI.guardNavigation())||(registrationUI&&!registrationUI.guardNavigation())||calendarReviewUI?.guardNavigation()===false)return null;
  const panel=$('design-switch-panel'),workspace=$('workspace');
  if(!panel||!workspace?.contains(panel)||workspace.inert)return null;
  const parts=[];
  for(let node=panel;node!==workspace;node=node.parentElement){
    for(const sibling of node.parentElement.children)if(sibling!==node&&!sibling.inert){sibling.inert=true;parts.push(sibling);}
  }
  const lock={token:Symbol('local design switch'),context:c,parts};
  designSwitchLock=lock;
  return ()=>releaseDesignSwitchLock(lock);
}
function designSwitchApi(path,options={}){
  const mutation=!['GET','HEAD'].includes(String(options.method||'GET').toUpperCase());
  if(!mutation)return api(path,options);
  const lock=designSwitchLock;
  if(!lock||options.json?.expectedOwnerId!==lock.context.ownerId)throw new ApiError(409,{error:'design_switch_in_progress'});
  return api(path,{...options,designSwitchToken:lock.token});
}
async function reloadDesignSwitchReceipt(c,result){
  const lock=designSwitchLock;
  if(!lock||lock.context!==c||!sameDesignSwitchHost(c,readDesignSwitchContext())||result.invitationId!==c.invitationId)return false;
  const confirmed=await selectInvitation(c.invitationId,{force:true,reload:true,focusEditor:false,designSwitchReceipt:{token:lock.token,result}});
  return Boolean(confirmed&&designSwitchLock===lock&&verifiedOwner()===c.ownerId&&scopeEpoch===c.epoch&&!scopeMask&&!document.hidden&&
    state.inv?.id===c.invitationId&&state.inv.version===result.version&&state.inv.draft.templateId===result.templateId&&!state.dirty&&!state.flight&&!state.saveConflict);
}
function mountDesignSwitch() {
  const switchPanel=localDesignSwitchPanel();
  if(switchPanel)import('./customer-template-switch.js').then(module=>{
    if(localDesignSwitchPanel()!==switchPanel||typeof module.createCustomerTemplateSwitchController!=='function')return;
    designSwitchUI=module.createCustomerTemplateSwitchController({readContext:readDesignSwitchContext,api:designSwitchApi,beginWrite:beginDesignSwitchWrite,reloadConfirmed:reloadDesignSwitchReceipt});
    designSwitchUI.render();
  }).catch(()=>{}); // Absent/failed optional local controller never offers an action.
}
// Inert containers prevent real interaction; capture also stops artificially
// dispatched events in the locked workspace before any ordinary handler.
for(const type of ['click','auxclick','contextmenu','submit','input','change','keydown','keyup'])document.addEventListener(type,event=>{
 if(designSwitchLock&&event.target instanceof Element&&event.target.closest('#workspace')&&!event.target.closest('#design-switch-panel')){
  if(event.cancelable)event.preventDefault();event.stopImmediatePropagation();
 }
},true);

function loadPlanning() {
  if (planningLoad) return;
  planningLoad = import('./customer-planning.js').then(customerPlanningModule => {
    planningUI=customerPlanningModule.createCustomerPlanningController({
      readContext:()=>{
        const inv=state.inv,owner=verifiedOwner();
        if(!inv||!ordinaryVerifiedDashboard()||!owner||formalCandidate(inv)||inv.planningOwner!==owner||inv.planningSelection!==state.choosing)return null;
        return {inv,ownerId:owner,invitationId:inv.id,marker:inv.planning,epoch:scopeEpoch,selection:state.choosing,ready:!scopeMask&&!document.hidden};
      },api,
      // The unversioned planning module may be cached from an older shell. That
      // controller has no marker refresh contract; preserve its existing hold.
      // Explicit availability refresh only when the exact normalizer is present.
      ...(typeof customerPlanningModule.normalizeCustomerPlanningMarker==='function' ? {refreshMarker:async(c,stillCurrent)=>{
        const current=()=>Boolean(c?.ready && state.inv===c.inv && c.invitationId===state.inv?.id
          && ordinaryVerifiedDashboard() && verifiedOwner()===c.ownerId && !formalCandidate(c.inv)
          && !scopeMask && !document.hidden && scopeEpoch===c.epoch && state.choosing===c.selection
          && c.inv.planningOwner===c.ownerId && c.inv.planningSelection===c.selection);
        if(!current() || !stillCurrent())return false;
        let detail;
        try{detail=unwrap(await api(invitePath(c.invitationId)),'invitation');}
        catch(error){
          if(!current() || !stillCurrent())return false;
          if(error instanceof ApiError && [401,403,404].includes(error.status)){c.inv.planning=null;return true;}
          throw error;
        }
        if(!current() || !stillCurrent())return false;
        if(detail?.id!==c.invitationId)throw new ApiError(502,{});
        c.inv.planning=customerPlanningModule.normalizeCustomerPlanningMarker(detail.planning);
        return true;
      }} : {})
    });
    planningUI.render();
  }).catch(() => {
    planningLoad = null;
    if (state.inv?.planning) tell('error', 'Planning tools could not load. Reopen the invitation to retry.');
  });
}
// Keep the existing old-cache combination working: the prior small
// presentation module lacks the new exact marker validator, so only that
// mixed release loads the old controller eagerly as before. Current
// default-off markers do not request the optional controller.
$('registration-load-retry')?.addEventListener('click',()=>{
  if(registrationLoadState!=='failed'||!currentRegistrationLoadContext())return;
  startRegistrationController();
});
if(typeof customerRegistrationPresentation.isRegistrationDraftCapability!=='function')startRegistrationController();

const calendarPanel=calendarReviewPanel();
if(calendarPanel)import('./customer-ceremony-calendar.js').then(module=>{
 if(typeof module.createCustomerCeremonyCalendarController!=='function')return;
 calendarReviewUI=module.createCustomerCeremonyCalendarController({panel:calendarPanel,readContext:calendarReviewContext,
   readPlan:readCalendarPlan,preview:(c,body)=>calendarOperation(c,body,'review'),confirm:(c,body)=>calendarOperation(c,body,'confirm')});
 calendarReviewUI.render();
}).catch(()=>{});

// Explicit local synthetic reservation status; never a link or entitlement.
function readAliasContext(){
 const inv=state.inv,owner=verifiedOwner(),panel=$('customer-alias-readback');
 if(!panel||panel.dataset.localOrigin!==location.origin||!/^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin)||
   !inv||!ordinaryVerifiedDashboard()||!owner||scopeMask||document.hidden||formalCandidate(inv)||inv.formalOwnerId!==owner||
   inv.ordinaryCapabilityOwner!==owner||inv.ordinaryCapabilitySelection!==state.choosing||knownTeamContext||
   state.features.teamTestCheckoutOnly||state.publicationUncertain||aliasPublicationPending!==null||designSwitchLock)return null;
 return {inv,ownerId:owner,invitationId:inv.id,epoch:scopeEpoch,selection:state.choosing,publicationRevision:publicationReadRequest,ready:true,localAliasReadback:true};
}
function sameAliasContext(c,n=readAliasContext()){
 return Boolean(c&&n&&c.inv===n.inv&&c.ownerId===n.ownerId&&c.invitationId===n.invitationId&&c.epoch===n.epoch&&c.selection===n.selection&&c.publicationRevision===n.publicationRevision);
}
async function readAlias(c){
 if(!sameAliasContext(c))return null;
 const result=await api(invitePath(c.invitationId)+'/alias-readback',{headers:{'x-invitation-context':encodeURIComponent(c.ownerId)}});
 return sameAliasContext(c)?result:null;
}
const aliasPanel=$('customer-alias-readback');
if(aliasPanel?.dataset.localOrigin===location.origin&&/^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin)){
 import('./customer-alias-readback.js').then(module=>{
  if(typeof module.createCustomerAliasReadbackController!=='function')return;
  aliasReadbackUI=module.createCustomerAliasReadbackController({panel:aliasPanel,readContext:readAliasContext,readAlias});
  aliasReadbackUI.render();
 }).catch(()=>{});
}

if(localGuestbookOwnerPanel())$('customer-guestbook-open').addEventListener('click',toggleGuestbookOwner);

const rsvpAggregateRoot=$('customer-rsvp-aggregate');
if(rsvpAggregateRoot?.dataset.localOrigin===location.origin&&/^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin)){
  import('./customer-rsvp-aggregate.js').then(module=>{
    if(typeof module.createCustomerRsvpAggregateController!=='function')return;
    rsvpAggregateUI=module.createCustomerRsvpAggregateController({root:rsvpAggregateRoot,readContext:()=>{
      const inv=state.inv,owner=verifiedOwner();
      if(!inv||!ordinaryVerifiedDashboard()||!owner||scopeMask||document.hidden||!state.features.catalogueConfirmed||catalogueStatus!=='ready'||state.features.teamTestCheckoutOnly||knownTeamContext||formalCandidate(inv)||inv.ordinaryCapabilityOwner!==owner||inv.ordinaryCapabilitySelection!==state.choosing)return null;
      return {inv,ownerId:owner,invitationId:inv.id,epoch:scopeEpoch,selection:state.choosing,eventId:rsvpAggregateRoot.dataset.localEventId};
    }});
    rsvpAggregateUI.render();
  }).catch(()=>{});
}

async function init() {
  const boot = plainStudioEntry ? await globalThis.studioStart?.() : null;
  const capabilities = boot ? boot.capabilities : await api('/api/auth/capabilities').catch(() => null);
  state.auth = { google: capabilities?.google === true, password: capabilities?.password === true };
  if (!state.auth.google && !state.auth.password) {
    show($('studio-boot'), false);
    guestSession();
    if (!guestNaadu) {
      show($('locked-local-entry'), plainStudioEntry);
      // Preserve the old origin's local draft. Offer a deliberate new entry only,
      // never a redirect of an existing link, order or browser-stored data.
      const liveEntry = $('locked-live-entry');
      if (liveEntry && plainStudioEntry) {
        const target = new URL(liveEntry.querySelector('a').href);
        show(liveEntry, ['https://shubhavele.life','https://live.shubhavele.life'].includes(target.origin) && target.origin===liveEntry.dataset.primaryOrigin && location.origin !== target.origin);
      }
      const message = returnedOrder
        ? 'Payment status cannot be checked here right now. Keep your original payment link and do not start another payment.'
        : resetRequested || oauthError || initialInvite
        ? 'This account link cannot be completed while sign-in is unavailable. Keep your original link and try again later.'
        : capabilities ? 'Account sign-in, checkout and publishing are unavailable here.'
        : 'We couldn’t check account availability. Sign-in, checkout and publishing are unavailable right now.';
      tell('status', message);
    }
    return;
  }
  if (plainStudioEntry) return loadSession(undefined, false, loadCatalogue({boot:true,reads:boot?.reads}),boot?.reads);
  if (!founderEntry && !studioEntry) await loadCatalogue();
  await loadSession();
}
void init().catch((error) => {
  show($('studio-boot'), false);
  tell('error', publicError(error, 'The studio couldn’t load. Try refreshing the page.'));
});
