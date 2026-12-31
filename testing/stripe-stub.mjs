// Test-only stand-in for Stripe Checkout. The app creates a checkout session here (STRIPE_API_HOST points at it),
// the player is sent to a plain card page, and paying with the test card 4242 4242 4242 4242 sends the app the same
// signed "checkout.session.completed" message Stripe would, then returns the player to the app.
// The card 4000 0000 0000 0002 is declined: no message is sent.
import http from 'node:http'; import crypto from 'node:crypto'
const PORT = 12111, APP = process.env.APP_URL ?? 'http://localhost:3000', SECRET = 'whsec_test_padelmate'
const sessions = new Map(); const refunds = []; let n = 0
const parse = body => { const o = {}; for (const [k, v] of new URLSearchParams(body)) { const path = k.replace(/\]/g, '').split('['); let cur = o; path.forEach((p, i) => { if (i === path.length - 1) cur[p] = v; else cur = cur[p] ??= {} }) } return o }
const read = req => new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => r(d)) })
const page = s => `<!doctype html><meta name=viewport content="width=device-width"><title>Test checkout</title>
<body style="font-family:sans-serif;max-width:420px;margin:40px auto;padding:0 16px">
<p style="background:#f59e0b;display:inline-block;padding:4px 8px;border-radius:6px;font-weight:700">TEST PAYMENT — NOT REAL STRIPE</p>
<h1 style="font-size:20px">${s.line_items?.['0']?.price_data?.product_data?.name ?? 'Payment'}</h1>
<p data-testid="amount" style="font-size:28px;font-weight:800">${(s.amount_total / 100).toFixed(2)} ${String(s.currency).toUpperCase()}</p>
${s.customer_email ? `<p data-testid="payer-email">${s.customer_email}</p>` : ''}<form method=post><label>Card number <input name=card data-testid="card" value="4242 4242 4242 4242" style="width:100%;font-size:18px;padding:8px"></label>
<button data-testid="pay" style="margin-top:16px;width:100%;padding:12px;font-size:18px">Pay</button></form>${s.declined ? '<p data-testid="declined" style="color:#c00">Your card was declined.</p>' : ''}</body>`
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), body = await read(req)
  if (process.env.STUB_DELAY_MS) await new Promise(r => setTimeout(r, 10 * Number(process.env.STUB_DELAY_MS)))
  if (req.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
    const p = parse(body), id = `cs_test_${++n}`
    const amount = Object.values(p.line_items ?? {}).reduce((t, li) => t + Number(li.price_data?.unit_amount ?? 0) * Number(li.quantity ?? 1), 0)
    const s = { id, object: 'checkout.session', url: `http://localhost:${PORT}/pay/${id}`, amount_total: amount, currency: Object.values(p.line_items ?? {})[0]?.price_data?.currency ?? 'nzd',
      metadata: p.metadata ?? {}, customer_email: p.customer_email ?? null, expires_at: p.expires_at ? Number(p.expires_at) : null, success_url: p.success_url, cancel_url: p.cancel_url, payment_status: 'unpaid', status: 'open', line_items: p.line_items, payment_intent: null }
    sessions.set(id, s); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(s))
  }
  const pay = url.pathname.match(/^\/pay\/(cs_test_\d+)$/)
  if (pay && sessions.has(pay[1])) {
    const s = sessions.get(pay[1])
    if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page(s)) }
    const card = new URLSearchParams(body).get('card')?.replace(/\s/g, '')
    if (card !== '4242424242424242') { s.declined = true; res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page(s)) }
    Object.assign(s, { payment_status: 'paid', status: 'complete', payment_intent: `pi_test_${s.id.slice(8)}`, declined: false })
    const event = JSON.stringify({ id: `evt_${s.id}`, object: 'event', type: 'checkout.session.completed', data: { object: s } })
    const t = Math.floor(Date.now() / 1000), sig = crypto.createHmac('sha256', SECRET).update(`${t}.${event}`).digest('hex')
    const r = await fetch(`${APP}/api/stripe-webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${sig}` }, body: event })
    console.log('webhook', s.id, r.status, await r.text())
    res.writeHead(303, { location: s.success_url }); return res.end()
  }
  // Refunds: always succeed; the test can list them at /test/refunds.
  if (req.method === 'POST' && url.pathname === '/v1/refunds') {
    const p = parse(body), r = { id: `re_test_${++n}`, object: 'refund', status: 'succeeded', payment_intent: p.payment_intent, amount: p.amount ? Number(p.amount) : null }
    refunds.push(r); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(r))
  }
  if (req.method === 'GET' && url.pathname === '/test/refunds') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(refunds)) }
  // One payment with a receipt page (right-place.mjs).
  if (req.method === 'GET' && url.pathname === '/v1/payment_intents/pi_receipt_test') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ id: 'pi_receipt_test', object: 'payment_intent', latest_charge: { id: 'ch_1', object: 'charge', receipt_url: 'https://pay.stripe.com/receipts/test' } })) }
  if (req.method === 'GET' && url.pathname.startsWith('/v1/checkout/sessions/')) { const s = sessions.get(url.pathname.split('/').pop()); res.writeHead(s ? 200 : 404, { 'content-type': 'application/json' }); return res.end(JSON.stringify(s ?? { error: { message: 'No such session' } })) }
  res.writeHead(404, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: `Test stand-in has no ${req.method} ${url.pathname}` } }))
}).listen(PORT, () => console.log('stripe stand-in on', PORT))
