// Unmounted Razorpay TEST Standard Checkout signature prerequisite.
// pin, keyConfig and receiptState MUST be independently loaded by the
// trusted server caller; only callback comes from untrusted Checkout.
// This authenticates a callback, not a capture, entitlement or atomic claim.
const opaque = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const orderId = value => opaque(value) && /^order_[A-Za-z0-9]+$/.test(value);
const paymentId = value => opaque(value) && /^pay_[A-Za-z0-9]+$/.test(value);
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const unavailable = () => ({kind: 'unavailable'});
const encoder = new TextEncoder();

// Use the same existing direct sandbox order-pin bounds as the separate
// provider-observation contract. Lost order-create ACKs must be reconciled
// independently; no callback order ID can establish that missing pin.
function validPin(pin) {
  return exact(pin, ['provider', 'mode', 'merchantRef', 'receipt', 'amountPaisa', 'currency', 'providerOrderId'])
    && pin.provider === 'razorpay' && pin.mode === 'test' && opaque(pin.merchantRef)
    && typeof pin.receipt === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(pin.receipt)
    && Number.isSafeInteger(pin.amountPaisa) && pin.amountPaisa >= 100 && pin.amountPaisa <= 100000000
    && pin.currency === 'INR' && orderId(pin.providerOrderId);
}

export async function verifyRazorpayTestCheckoutSignature(pin, keyConfig, callback, receiptState) {
  if (!validPin(pin)
    || !exact(keyConfig, ['provider', 'mode', 'merchantRef', 'keySecret'])
    || keyConfig.provider !== pin.provider || keyConfig.mode !== pin.mode || keyConfig.merchantRef !== pin.merchantRef
    || typeof keyConfig.keySecret !== 'string' || keyConfig.keySecret.length > 1024 || !keyConfig.keySecret.trim()
    || !exact(callback, ['razorpay_order_id', 'razorpay_payment_id', 'razorpay_signature'])
    || callback.razorpay_order_id !== pin.providerOrderId || !paymentId(callback.razorpay_payment_id)
    || typeof callback.razorpay_signature !== 'string' || !/^[0-9a-fA-F]{64}$/.test(callback.razorpay_signature)
    || !exact(receiptState, ['kind', 'providerOrderId', 'providerPaymentId'])
    || receiptState.kind !== 'unclaimed' || receiptState.providerOrderId !== pin.providerOrderId
    || receiptState.providerPaymentId !== callback.razorpay_payment_id) return unavailable();

  // Provider Standard Checkout specification: use the SERVER-stored order
  // ID, never the client-provided order ID to select the digest input or key.
  // Native WebCrypto verifies MAC bytes, not a user-space hex equality loop.
  const signature = Uint8Array.from(callback.razorpay_signature.match(/../g), byte => Number.parseInt(byte, 16));
  // Snapshot the IDs that the digest actually authenticates before awaiting.
  const providerOrderId = pin.providerOrderId, providerPaymentId = callback.razorpay_payment_id;
  const message = encoder.encode(providerOrderId + '|' + providerPaymentId);
  try {
    const key = await crypto.subtle.importKey('raw', encoder.encode(keyConfig.keySecret),
      {name: 'HMAC', hash: 'SHA-256'}, false, ['verify']);
    if (!await crypto.subtle.verify('HMAC', key, signature, message)) return unavailable();
  } catch {
    return unavailable();
  }

  // The supplied unclaimed state is an observation, not a reservation.
  // Concurrent matching calls can return candidates. The caller must
  // recheck/consume atomically, or return an existing durable receipt on
  // replay, and independently fetch the order/payment before fulfillment.
  return {
    kind: 'authenticated_callback',
    providerOrderId,
    providerPaymentId,
  };
}
