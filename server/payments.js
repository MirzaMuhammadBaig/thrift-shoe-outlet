// Payment providers. Stripe is implemented against its REST API directly (no SDK needed).
// To add another gateway, export an object with the same three methods and register it below.
import { createHmac, timingSafeEqual } from 'node:crypto'

const env = process.env
// The address payment pages send shoppers back to, worked out by the server (server/app.js).
const SITE = (site) => (site || env.SITE_URL || 'http://localhost:5173').replace(/\/$/, '')
// Test payments are on by default only when the store runs on your own machine.
const LOCAL = env.NODE_ENV === 'development' || (!env.NODE_ENV && !env.VERCEL && !env.VERCEL_ENV)

const form = (obj, prefix = '', out = new URLSearchParams()) => {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}[${k}]` : k
    if (v && typeof v === 'object') form(v, key, out)
    else if (v !== undefined && v !== null) out.append(key, String(v))
  }
  return out
}

async function stripeCall(path, body, method = 'POST') {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body ? form(body) : undefined,
  })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error?.message || 'Payment provider error')
  return json
}

const stripe = {
  name: 'stripe',
  label: 'Card',
  // Returns where to send the shopper and the provider's reference for this payment.
  async start(order, items, site) {
    const line_items = {}
    if (order.discount_cents > 0) {
      // A discounted order is charged as one line for the exact total the shopper was shown.
      const summary = items.map((it) => `${it.qty} x ${it.name} ${it.finish} (size ${it.size})`).join(', ').slice(0, 240)
      line_items[0] = { quantity: 1, price_data: { currency: order.currency, unit_amount: order.total_cents, product_data: { name: `Order ${order.number}`, description: `${summary}. Code ${order.promo_code} applied.` } } }
    } else {
      items.forEach((it, i) => {
        line_items[i] = {
          quantity: it.qty,
          price_data: { currency: order.currency, unit_amount: it.price_cents, product_data: { name: `${it.name} ${it.finish} (size ${it.size})` } },
        }
      })
      if (order.shipping_cents > 0) {
        line_items[items.length] = { quantity: 1, price_data: { currency: order.currency, unit_amount: order.shipping_cents, product_data: { name: 'Shipping' } } }
      }
    }
    const session = await stripeCall('checkout/sessions', {
      mode: 'payment',
      customer_email: order.email,
      client_reference_id: order.number,
      metadata: { order: order.number },
      line_items,
      success_url: `${SITE(site)}/order/${order.number}?token=${order.token}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE(site)}/order/${order.number}?token=${order.token}&cancelled=1`,
    })
    return { redirectUrl: session.url, ref: session.id }
  },
  // Asks the provider whether the payment went through.
  async verify(order, params) {
    const id = params.session_id || order.payment_ref
    if (!id) return false
    const session = await stripeCall(`checkout/sessions/${encodeURIComponent(id)}`, null, 'GET')
    return session.client_reference_id === order.number && session.payment_status === 'paid'
  },
  // Validates a webhook and returns { orderNumber, paid } or null.
  webhook(rawBody, headers) {
    const secret = env.STRIPE_WEBHOOK_SECRET
    const sig = headers['stripe-signature']
    if (!secret || !sig) return null
    const parts = Object.fromEntries(sig.split(',').map((p) => p.split('=')))
    const expected = createHmac('sha256', secret).update(`${parts.t}.${rawBody}`).digest('hex')
    const a = Buffer.from(expected)
    const b = Buffer.from(parts.v1 || '')
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null
    if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 600) return null
    const event = JSON.parse(rawBody)
    if (event.type !== 'checkout.session.completed') return { ignored: true }
    const s = event.data.object
    return { orderNumber: s.client_reference_id, paid: s.payment_status === 'paid', ref: s.id }
  },
}

// Stand-in used until real keys are added. It never moves money. On a hosted site it is off
// unless ALLOW_DEMO_PAYMENTS=true, so nobody can mark an order paid without paying.
const demo = {
  name: 'demo',
  label: 'Card (test mode)',
  async start(order, items, site) {
    return { redirectUrl: `${SITE(site)}/pay/test/${order.number}?token=${order.token}`, ref: `demo_${order.number}` }
  },
  async verify(order, params) {
    return params.demo === 'approve'
  },
  webhook: () => null,
}

const providers = { stripe, demo }

export function cardProvider() {
  const wanted = env.PAYMENT_PROVIDER || (env.STRIPE_SECRET_KEY ? 'stripe' : 'demo')
  if (wanted === 'stripe' && !env.STRIPE_SECRET_KEY) throw new Error('PAYMENT_PROVIDER is stripe but STRIPE_SECRET_KEY is missing')
  if (wanted === 'demo' && !LOCAL && env.ALLOW_DEMO_PAYMENTS !== 'true') return null
  return providers[wanted] || null
}

export const codEnabled = () => env.ENABLE_COD !== 'false'
export const allProviders = providers
