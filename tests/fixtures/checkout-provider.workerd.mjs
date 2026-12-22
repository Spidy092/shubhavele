// In-memory Cashfree-shaped transport for the loopback browser fixture only.
export function checkoutFixture(application) {
  const orders = new Map();
  let creates = 0;
  let confirmations = 0;
  let statusReads = 0;
  let captureReads = 0;
  const findBySession = (session) => [...orders.values()].find(row => row.payment_session_id === session);
  const capturedPayment = row => ({
    order_id: row.order_id, payment_currency: row.order_currency, payment_amount: row.order_amount,
    cf_payment_id: row.cf_payment_id, payment_status: 'SUCCESS', is_captured: true,
  });
  const checkoutPage = (row) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
<title>Local checkout fixture</title><h1>Local checkout fixture</h1>
<p>INR ${row.order_amount.toFixed(2)}</p><form method="post" action="/__fixture/pay">
<input type="hidden" name="session" value="${row.payment_session_id}"><button>Confirm synthetic payment</button>
<button formaction="/__fixture/return-unpaid">Return without paying</button>
</form></html>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

  globalThis.fetch = async (input, options) => {
    const url = new URL(input);
    if (url.origin !== 'https://sandbox.cashfree.com') throw new Error('No external network in checkout fixture');
    const headers = new Headers(options?.headers);
    if (headers.get('x-client-id') !== 'local-checkout-fixture' ||
        headers.get('x-client-secret') !== 'local-checkout-fixture-secret') throw new Error('Non-fixture credentials');
    if (url.pathname === '/pg/orders' && options?.method === 'POST') {
      const order = JSON.parse(options.body);
      if (!/^shv_[a-f0-9]{32}$/.test(order.order_id) || order.order_currency !== 'INR' ||
          !Number.isFinite(order.order_amount) || order.order_amount <= 0) return Response.json({}, { status: 400 });
      if (orders.has(order.order_id)) return Response.json({}, { status: 409 });
      const row = {
        order_id: order.order_id, order_amount: order.order_amount, order_currency: order.order_currency,
        cf_order_id: 770 + creates, cf_payment_id: 880 + creates,
        payment_session_id: 'local_' + order.order_id, return_url: order.order_meta.return_url, paid: false,
      };
      orders.set(row.order_id, row);
      creates++;
      return Response.json({ ...row, order_status: 'ACTIVE' });
    }
    const match = url.pathname.match(/^\/pg\/orders\/(shv_[a-f0-9]{32})(\/payments(?:\/([0-9]+))?)?$/);
    const row = match && orders.get(match[1]);
    if (!row || options?.method !== 'GET') return Response.json({}, { status: 404 });
    if (!match[2]) {
      statusReads++;
      return Response.json({ ...row, order_status: row.paid ? 'PAID' : 'ACTIVE' });
    }
    captureReads++;
    if (match[3]) {
      return row.paid && match[3] === String(row.cf_payment_id)
        ? Response.json(capturedPayment(row)) : new Response(null, { status: 404 });
    }
    return Response.json(row.paid ? [capturedPayment(row)] : []);
  };

  return {
    async fetch(req, env, ctx) {
      const url = new URL(req.url);
      if (url.origin === env.TEST_GATEWAY_ORIGIN) {
        if (url.pathname === '/__fixture/checkout' && req.method === 'GET') {
          const row = findBySession(url.searchParams.get('session'));
          return row ? checkoutPage(row) : new Response(null, { status: 404 });
        }
        if (['/__fixture/pay', '/__fixture/return-unpaid'].includes(url.pathname) &&
            req.method === 'POST' && req.headers.get('origin') === env.TEST_GATEWAY_ORIGIN) {
          const row = findBySession((await req.formData()).get('session'));
          if (!row || row.paid) return new Response(null, { status: 409 });
          const target = new URL(row.return_url.replace('{order_id}', row.order_id));
          if (target.origin !== env.APP_ORIGIN || target.pathname !== '/app/' ||
              target.searchParams.get('order_id') !== row.order_id) return new Response(null, { status: 400 });
          if (url.pathname === '/__fixture/pay') {
            row.paid = true;
            confirmations++;
          }
          // Deliberately no webhook: the browser return must trigger the real owner status endpoint.
          return Response.redirect(target.href, 303);
        }
        return new Response(null, { status: 404 });
      }
      // Only reachable through the Node test's direct Worker stub, not the browser proxy.
      if (url.pathname === '/__fixture/evidence') return Response.json({ creates, confirmations, statusReads, captureReads });
      if (url.origin === env.APP_ORIGIN && url.pathname === '/__fixture/delayed-notice' && req.method === 'GET') {
        const row = orders.get(url.searchParams.get('order'));
        if (!row?.paid) return new Response(null, { status: 404 });
        return Response.json({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: {
          order: { order_id: row.order_id, order_amount: row.order_amount, order_currency: row.order_currency },
          payment: capturedPayment(row),
        } });
      }
      if (url.pathname === '/__fixture/run-publication' && req.method === 'POST') {
        const tasks = [];
        await application.scheduled({}, env, { waitUntil(promise) { tasks.push(promise); } });
        await Promise.all(tasks);
        return Response.json({ ran: true });
      }
      return application.fetch(req, env, ctx);
    },
  };
}
