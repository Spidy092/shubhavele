// Customer TEST Standard Checkout adapter. No provider selection, API route,
// credentials, entitlement or publication authority lives here. The current
// verified owner flow supplies server-pinned order/offer and scoped callbacks.
const sdkUrl = 'https://checkout.razorpay.com/v1/checkout.js';
const opaque = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const appOrder = value => typeof value === 'string' && /^shv_[a-f0-9]{32}$/.test(value);
const providerOrder = value => typeof value === 'string' && /^order_[A-Za-z0-9]{1,120}$/.test(value);
const keyId = value => typeof value === 'string' && /^rzp_test_[A-Za-z0-9]{1,100}$/.test(value);
const amount = value => Number.isSafeInteger(value) && value >= 100;
const exactCheckoutKeys = value => value && Object.keys(value).sort().join(',') ===
  'amountPaisa,currency,keyId,mode,provider,providerOrderId';
const quote = (left, right) => amount(left?.amountPaisa) && left.currency === 'INR' &&
  left.amountPaisa === right?.amountPaisa && right.currency === 'INR';
const isRazorpayTest = order => order?.paymentProvider === 'razorpay' && order.paymentMode === 'test';
const allowedStates = new Set(['creating', 'active', 'paid_pending', 'paid', 'expired', 'failed', 'canceled', 'cancelled', 'terminated', 'superseded']);

function pinLaunch({ order, ownerId, invitationId, displayedQuote, eligible }) {
  const checkout = order?.checkout;
  if (eligible !== true || !opaque(ownerId) || !opaque(invitationId) ||
      !isRazorpayTest(order) || order.status !== 'active' || order.entitled !== false ||
      !appOrder(order.orderId) || order.invitationId !== invitationId || !opaque(order.revisionId) ||
      order.paymentSessionId !== null || order.entitlementOrderId !== null || order.duplicateCapture !== false ||
      !Number.isSafeInteger(order.expiresAt) || order.expiresAt <= Date.now() || !exactCheckoutKeys(checkout) ||
      checkout?.provider !== 'razorpay' || checkout.mode !== 'test' ||
      !keyId(checkout.keyId) || !providerOrder(checkout.providerOrderId) ||
      !quote(order, checkout) || !quote(order, displayedQuote)) return null;
  return Object.freeze({
    ownerId, invitationId, revisionId: order.revisionId, orderId: order.orderId,
    providerOrderId: checkout.providerOrderId, keyId: checkout.keyId,
    amountPaisa: order.amountPaisa, currency: order.currency, expiresAt: order.expiresAt,
  });
}

function callbackEvidence(value, pin) {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = value ?? {};
    if (razorpay_order_id !== pin.providerOrderId ||
        typeof razorpay_payment_id !== 'string' || !/^pay_[A-Za-z0-9]{1,120}$/.test(razorpay_payment_id) ||
        typeof razorpay_signature !== 'string' || !/^[a-f0-9]{64}$/i.test(razorpay_signature)) return null;
    return Object.freeze({ razorpay_order_id, razorpay_payment_id, razorpay_signature });
  } catch { return null; }
}

// A server response is still scoped to this exact current application order.
// Return only ordinary order status fields; never echo SDK callback or secret.
function scopedReceipt(order, pin) {
  if (!isRazorpayTest(order) || order.orderId !== pin.orderId ||
      order.invitationId !== pin.invitationId || order.revisionId !== pin.revisionId ||
      !quote(order, pin) || order.expiresAt !== pin.expiresAt || !allowedStates.has(order.status) ||
      typeof order.entitled !== 'boolean' || typeof order.duplicateCapture !== 'boolean' ||
      (order.entitled ? !appOrder(order.entitlementOrderId) : order.entitlementOrderId !== null) ||
      order.duplicateCapture !== (order.status === 'paid' && order.entitled && order.entitlementOrderId !== order.orderId)) return null;
  return Object.freeze({
    orderId: order.orderId, invitationId: order.invitationId, revisionId: order.revisionId,
    paymentProvider: 'razorpay', paymentMode: 'test', status: order.status,
    amountPaisa: order.amountPaisa, currency: order.currency, expiresAt: order.expiresAt,
    entitled: order.entitled, entitlementOrderId: order.entitlementOrderId, duplicateCapture: order.duplicateCapture,
  });
}

export function createRazorpayTestCheckout({
  doc = globalThis.document, sdk = globalThis,
  loadDeadlineMs = 12000, checkDeadlineMs = 12000,
} = {}) {
  if (![loadDeadlineMs, checkDeadlineMs].every(ms => Number.isSafeInteger(ms) && ms > 0 && ms <= 12000)) throw new RangeError('Unsupported checkout deadline');
  let loader = null, active = null;
  const usedOrders = new WeakSet();

  // Invoked only after the explicit eligible launch and current scope check.
  function load() {
    if (loader) return loader;
    if (!doc?.head || typeof doc.createElement !== 'function') return Promise.reject(Error('SDK unavailable'));
    loader = new Promise((resolve, reject) => {
      const script = doc.createElement('script');
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        script.removeEventListener('load', loaded);
        script.removeEventListener('error', failed);
        if (ok && typeof sdk.Razorpay === 'function') resolve(sdk.Razorpay);
        else {
          script.remove();
          reject(Error('SDK unavailable'));
        }
      };
      const loaded = () => finish(true), failed = () => finish(false);
      const timer = setTimeout(failed, loadDeadlineMs);
      script.src = sdkUrl;
      script.async = true;
      script.addEventListener('load', loaded, { once: true });
      script.addEventListener('error', failed, { once: true });
      try { doc.head.append(script); } catch { failed(); }
    }).catch(error => { loader = null; throw error; });
    return loader;
  }

  // Call once from a current explicit checkout action. No browser-created
  // amounts/provider orders; caller must establish the server capability and
  // compare current owner/selection/order/quote at every async boundary.
  async function launch({ order, ownerId, invitationId, displayedQuote, eligible, isCurrent, verify, reconcile, restoreScope }) {
    if (active) return { kind: 'busy' };
    const pin = pinLaunch({ order, ownerId, invitationId, displayedQuote, eligible });
    if (!pin || typeof isCurrent !== 'function' || typeof verify !== 'function' || typeof reconcile !== 'function') return { kind: 'unavailable' };
    const current = () => { try { return isCurrent(pin) === true; } catch { return false; } };
    if (!current()) return { kind: 'stale' };
    // A later attempt requires the caller's fresh server-authorized order
    // response, not the exact DTO previously used to launch this modal.
    if (usedOrders.has(order)) return { kind: 'pending' };
    usedOrders.add(order);
    const canOpen = () => current() && pin.expiresAt > Date.now();
    const lease = {};
    active = lease;
    const release = () => { if (active === lease) active = null; };
    let Razorpay;
    try { Razorpay = await load(); }
    catch { release(); return { kind: current() ? 'pending' : 'stale' }; }
    if (!canOpen()) { release(); return { kind: current() ? 'pending' : 'stale' }; }

    return new Promise(resolve => {
      let reported = false, checkStarted = false, checkFinished = false, modalDone = false, openAttempted = false;
      let checkTimer;
      const report = result => {
        if (reported) return;
        reported = true;
        resolve(current() ? result : { kind: 'stale' });
      };
      const maybeRelease = () => { if (modalDone && checkFinished) release(); };
      const settle = async (evidence, reason) => {
        if (checkStarted) return;
        checkStarted = true;
        // A bank popup can change focus while the original order stays selected.
        // Only the host can revalidate the same account before forwarding proof.
        if (evidence && !current() && typeof restoreScope === 'function') {
          try { await restoreScope(); } catch { /* stale unless independently verified */ }
        }
        if (!current()) { checkFinished = true; report({ kind: 'stale' }); maybeRelease(); return; }
        // A delayed server response is ambiguous, never a reason to relaunch.
        // Return pending to the UI while retaining the lease until this check
        // actually settles. No auto replay or repeated provider check.
        checkTimer = setTimeout(() => report({ kind: 'pending' }), checkDeadlineMs);
        void (async () => {
          try {
            const result = evidence
              ? await verify({ orderId: pin.orderId, evidence })
              : await reconcile({ orderId: pin.orderId, reason });
            if (!current()) return report({ kind: 'stale' });
            const receipt = scopedReceipt(result, pin);
            report(receipt ? { kind: 'checked', order: receipt } : { kind: 'pending' });
          } catch { report({ kind: 'pending' }); }
          finally { clearTimeout(checkTimer); checkFinished = true; maybeRelease(); }
        })();
      };
      const dismiss = () => {
        if (!openAttempted) return;
        modalDone = true;
        settle(null, 'dismissed');
        maybeRelease();
      };
      const success = value => {
        if (!openAttempted) return;
        // Handler is evidence only. Verify the exact pinned order on the
        // server. Malformed or wrong-order data is never forwarded as proof.
        modalDone = true;
        const evidence = callbackEvidence(value, pin);
        settle(evidence, evidence ? 'success' : 'unconfirmed');
        maybeRelease();
      };
      const failure = () => {
        if (!openAttempted) return;
        // Standard Checkout retries are disabled; the actual modal's later
        // ondismiss releases its lease. Ignore all arbitrary provider payload.
        settle(null, 'failed');
      };
      let instance;
      try {
        instance = new Razorpay({
          key: pin.keyId, order_id: pin.providerOrderId,
          amount: pin.amountPaisa, currency: pin.currency, name: 'Shubhavele',
          handler: success, modal: { ondismiss: dismiss }, retry: { enabled: false },
        });
        if (typeof instance.on !== 'function' || typeof instance.open !== 'function') throw Error('SDK unavailable');
        instance.on('payment.failed', failure);
      } catch {
        modalDone = true;
        settle(null, 'unavailable');
        maybeRelease();
        return;
      }
      if (!canOpen()) { modalDone = true; checkFinished = true; report({ kind: current() ? 'pending' : 'stale' }); maybeRelease(); return; }
      openAttempted = true;
      try { instance.open(); }
      catch {
        // Open may have started before throwing. Conservatively keep the
        // modal lease until its dismissal; the user can check the same order.
        settle(null, 'unavailable');
      }
    });
  }

  return Object.freeze({ launch });
}

// One page-local lease in the future existing checkout mount. Importing this
// module does not load the provider script or initialize any payment.
export const razorpayTestCheckout = createRazorpayTestCheckout();
