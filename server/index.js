import express from 'express'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DATA_DIR, db, getSettings, tx } from './db.js'
import { allProviders, cardProvider, codEnabled } from './payments.js'

const env = process.env
const PROD = env.NODE_ENV === 'production'
const PORT = Number(env.PORT || 8787)
const CURRENCY = (env.CURRENCY || 'usd').toLowerCase()
const SECRET = env.SESSION_SECRET || (PROD ? '' : 'dev-only-secret')
const ADMIN_EMAIL = (env.ADMIN_EMAIL || 'admin@veloce.test').toLowerCase()
const ADMIN_PASSWORD = env.ADMIN_PASSWORD || (PROD ? '' : 'admin1234')
const UPLOADS = resolve(DATA_DIR, 'uploads')
mkdirSync(UPLOADS, { recursive: true })

if (PROD && (!SECRET || !ADMIN_PASSWORD)) {
  console.warn('[veloce] SESSION_SECRET and ADMIN_PASSWORD must be set in production. The admin panel is locked until they are.')
}

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)

/* ---------- helpers ---------- */

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
const fail = (status, message) => Object.assign(new Error(message), { status })
const str = (v, max = 300) => String(v ?? '').trim().slice(0, max)
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)

const sign = (payload) => createHmac('sha256', SECRET).update(payload).digest('hex')
function makeSession() {
  const payload = `${ADMIN_EMAIL}.${Date.now() + 1000 * 60 * 60 * 12}`
  return `${Buffer.from(payload).toString('base64url')}.${sign(payload)}`
}
function readSession(req) {
  const raw = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith('veloce_admin='))
  if (!raw || !SECRET) return false
  const [b64, mac] = raw.slice('veloce_admin='.length).split('.')
  if (!b64 || !mac) return false
  const payload = Buffer.from(b64, 'base64url').toString()
  const good = Buffer.from(sign(payload))
  const got = Buffer.from(mac)
  if (good.length !== got.length || !timingSafeEqual(good, got)) return false
  return Number(payload.split('.').pop()) > Date.now()
}
const admin = (req, res, next) => (readSession(req) ? next() : next(fail(401, 'Sign in required')))

// Small in-memory limiter for the endpoints worth abusing.
const hits = new Map()
const limit = (max, windowMs) => (req, res, next) => {
  const key = `${req.path}:${req.ip}`
  const now = Date.now()
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs)
  if (list.length >= max) return next(fail(429, 'Too many attempts. Please wait a minute and try again.'))
  list.push(now)
  hits.set(key, list)
  next()
}

const productRow = (p) => ({
  id: p.id,
  slug: p.slug,
  name: p.name,
  finish: p.finish,
  category: p.category,
  description: p.description,
  price: p.price_cents,
  compareAt: p.compare_cents,
  image: p.image,
  gallery: JSON.parse(p.gallery || '[]'),
  modelVariant: p.model_variant,
  featured: !!p.featured,
  active: !!p.active,
  sizes: db.prepare('SELECT size, stock FROM product_sizes WHERE product_id = ? ORDER BY CAST(size AS REAL)').all(p.id),
  rating: db.prepare("SELECT COUNT(*) AS count, COALESCE(AVG(rating), 0) AS average FROM reviews WHERE product_id = ? AND status = 'approved'").get(p.id),
})

const reviewOut = (r) => ({ id: r.id, name: r.name, rating: r.rating, title: r.title, body: r.body, verified: !!r.verified, createdAt: r.created_at })

// What a promo code is worth for a given subtotal. Throws a message the shopper can read
// when the code does not apply.
function promoFor(raw, subtotal) {
  const code = str(raw, 40).toUpperCase()
  if (!code) return null
  const p = db.prepare('SELECT * FROM promo_codes WHERE code = ?').get(code)
  if (!p || !p.active) throw fail(400, 'That code is not valid.')
  if (p.expires_at && p.expires_at < new Date().toISOString().slice(0, 10)) throw fail(400, 'That code has expired.')
  if (p.max_uses !== null && p.used >= p.max_uses) throw fail(400, 'That code has been used up.')
  if (subtotal < p.min_cents) throw fail(400, `That code needs a bag of at least ${(p.min_cents / 100).toFixed(2)} ${CURRENCY.toUpperCase()}.`)
  const discount = Math.min(subtotal, p.kind === 'fixed' ? p.amount : Math.round((subtotal * Math.min(100, p.amount)) / 100))
  return { code, kind: p.kind, amount: p.amount, discount }
}

const orderOut = (o, full = false) => ({
  number: o.number,
  status: o.status,
  paymentMethod: o.payment_method,
  paymentStatus: o.payment_status,
  email: o.email,
  name: o.name,
  phone: o.phone,
  address: JSON.parse(o.address),
  notes: o.notes,
  subtotal: o.subtotal_cents,
  shipping: o.shipping_cents,
  discount: o.discount_cents,
  promo: o.promo_code,
  total: o.total_cents,
  currency: o.currency,
  tracking: o.tracking,
  createdAt: o.created_at,
  items: db.prepare('SELECT name, finish, size, qty, price_cents AS price, image, product_id AS productId FROM order_items WHERE order_id = ?').all(o.id),
  ...(full ? { id: o.id, paymentRef: o.payment_ref, updatedAt: o.updated_at } : {}),
})

function releaseStock(order) {
  if (!order.stock_held) return
  const items = db.prepare('SELECT product_id, size, qty FROM order_items WHERE order_id = ?').all(order.id)
  for (const it of items) db.prepare('UPDATE product_sizes SET stock = stock + ? WHERE product_id = ? AND size = ?').run(it.qty, it.product_id, it.size)
  // a cancelled order hands its promo code use back as well
  if (order.promo_code) db.prepare('UPDATE promo_codes SET used = MAX(0, used - 1) WHERE code = ?').run(order.promo_code)
  db.prepare('UPDATE orders SET stock_held = 0 WHERE id = ?').run(order.id)
}

function markPaid(order, ref) {
  if (order.payment_status === 'paid') return
  db.prepare("UPDATE orders SET payment_status = 'paid', status = CASE WHEN status = 'pending' THEN 'processing' ELSE status END, payment_ref = COALESCE(?, payment_ref), updated_at = datetime('now') WHERE id = ?").run(ref || null, order.id)
}

/* ---------- payment webhook (needs the raw body, so it sits before the JSON parser) ---------- */

app.post('/api/webhooks/:provider', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  const provider = allProviders[req.params.provider]
  const event = provider?.webhook(req.body.toString('utf8'), req.headers)
  if (!event) return res.status(400).json({ error: 'Invalid signature' })
  if (event.paid && event.orderNumber) {
    const order = db.prepare('SELECT * FROM orders WHERE number = ?').get(event.orderNumber)
    if (order) markPaid(order, event.ref)
  }
  res.json({ received: true })
})

app.use(express.json({ limit: '8mb' }))

/* ---------- storefront ---------- */

app.get('/api/config', (req, res) => {
  const s = getSettings()
  const card = cardProvider()
  res.json({
    currency: CURRENCY,
    shippingFlat: Number(s.shipping_flat_cents),
    freeShippingOver: Number(s.free_shipping_over_cents),
    notice: s.store_notice,
    store: { address: s.store_address || '', hours: s.store_hours || '', phone: s.store_phone || '', mapUrl: s.store_map_url || '' },
    methods: [card && { id: 'card', label: card.label, test: card.name === 'demo' }, codEnabled() && { id: 'cod', label: 'Cash on delivery' }].filter(Boolean),
  })
})

app.get('/api/products', (req, res) => {
  const q = str(req.query.q, 60).toLowerCase()
  if (!q) return res.json(db.prepare('SELECT * FROM products WHERE active = 1 ORDER BY featured DESC, id').all().map(productRow))
  // every word has to appear somewhere in the name, finish, category or description
  const words = q.split(/\s+/).filter(Boolean).slice(0, 6)
  const where = words.map(() => "(lower(name || ' ' || finish || ' ' || category || ' ' || description) LIKE ? ESCAPE '\\')").join(' AND ')
  const args = words.map((w) => '%' + w.replace(/[\\%_]/g, (ch) => '\\' + ch) + '%')
  res.json(db.prepare(`SELECT * FROM products WHERE active = 1 AND ${where} ORDER BY featured DESC, id`).all(...args).map(productRow))
})

app.get('/api/products/:slug', (req, res, next) => {
  const p = db.prepare('SELECT * FROM products WHERE slug = ? AND active = 1').get(req.params.slug)
  if (!p) return next(fail(404, 'Product not found'))
  res.json(productRow(p))
})

/* reviews: anyone can write one, nothing is shown until it is approved in the admin panel */

app.get('/api/products/:slug/reviews', (req, res, next) => {
  const p = db.prepare('SELECT id FROM products WHERE slug = ? AND active = 1').get(req.params.slug)
  if (!p) return next(fail(404, 'Product not found'))
  const rows = db.prepare("SELECT * FROM reviews WHERE product_id = ? AND status = 'approved' ORDER BY id DESC LIMIT 100").all(p.id)
  const spread = [0, 0, 0, 0, 0]
  for (const r of rows) spread[r.rating - 1]++
  res.json({ count: rows.length, average: rows.length ? rows.reduce((n, r) => n + r.rating, 0) / rows.length : 0, spread, reviews: rows.map(reviewOut) })
})

app.post('/api/products/:slug/reviews', limit(4, 60_000), (req, res, next) => {
  const p = db.prepare('SELECT id FROM products WHERE slug = ? AND active = 1').get(req.params.slug)
  if (!p) return next(fail(404, 'Product not found'))
  const b = req.body || {}
  const r = { name: str(b.name, 60), email: str(b.email, 160).toLowerCase(), rating: Math.round(Number(b.rating)), title: str(b.title, 90), body: str(b.body, 1500) }
  if (r.name.length < 2) return next(fail(400, 'Tell us your name.'))
  if (!(r.rating >= 1 && r.rating <= 5)) return next(fail(400, 'Choose a rating from one to five stars.'))
  if (r.body.length < 10) return next(fail(400, 'Write a few words about the shoe.'))
  if (r.email && !isEmail(r.email)) return next(fail(400, 'That email address does not look right.'))
  // "Verified buyer" means the email belongs to an order that included this product.
  const bought = r.email && db.prepare("SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.email = ? AND i.product_id = ? AND o.status != 'cancelled' LIMIT 1").get(r.email, p.id)
  db.prepare('INSERT INTO reviews (product_id, name, email, rating, title, body, verified) VALUES (?,?,?,?,?,?,?)').run(p.id, r.name, r.email, r.rating, r.title, r.body, bought ? 1 : 0)
  res.json({ ok: true })
})

app.get('/api/reviews', (req, res) => {
  const rows = db
    .prepare("SELECT r.*, p.name AS product, p.finish, p.slug FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.status = 'approved' AND r.rating >= 4 AND p.active = 1 ORDER BY r.id DESC LIMIT 6")
    .all()
  res.json(rows.map((r) => ({ ...reviewOut(r), product: r.product, finish: r.finish, slug: r.slug })))
})

// Prices come from the database, so the discount shown in the bag is the one charged.
const bagSubtotal = (items) => {
  let subtotal = 0
  for (const raw of Array.isArray(items) ? items.slice(0, 30) : []) {
    const qty = Math.floor(Number(raw.qty))
    const p = db.prepare('SELECT price_cents FROM products WHERE id = ? AND active = 1').get(Number(raw.productId))
    if (p && qty >= 1 && qty <= 10) subtotal += p.price_cents * qty
  }
  return subtotal
}

app.post('/api/promo', limit(20, 60_000), wrap(async (req, res) => {
  const promo = promoFor(req.body?.code, bagSubtotal(req.body?.items))
  if (!promo) throw fail(400, 'Enter a code.')
  res.json(promo)
}))

app.post('/api/checkout', limit(12, 60_000), wrap(async (req, res) => {
  const b = req.body || {}
  const c = b.customer || {}
  const customer = {
    email: str(c.email, 160).toLowerCase(),
    name: str(c.name, 120),
    phone: str(c.phone, 40),
    address: { line1: str(c.line1, 200), line2: str(c.line2, 200), city: str(c.city, 100), region: str(c.region, 100), postal: str(c.postal, 20), country: str(c.country, 80) },
    notes: str(c.notes, 500),
  }
  if (!isEmail(customer.email)) throw fail(400, 'Enter a valid email address.')
  if (customer.name.length < 2) throw fail(400, 'Enter your full name.')
  for (const k of ['line1', 'city', 'postal', 'country']) if (!customer.address[k]) throw fail(400, 'Complete the delivery address.')
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 30) throw fail(400, 'Your bag is empty.')

  const method = b.method === 'cod' ? 'cod' : 'card'
  const provider = method === 'card' ? cardProvider() : null
  if (method === 'card' && !provider) throw fail(400, 'Card payments are not available right now.')
  if (method === 'cod' && !codEnabled()) throw fail(400, 'Cash on delivery is not available.')

  const settings = getSettings()
  const number = `VL-${Date.now().toString(36).toUpperCase().slice(-5)}${randomBytes(2).toString('hex').toUpperCase()}`
  const token = randomBytes(18).toString('base64url')

  // Prices and stock always come from the database, never from the browser.
  const { order, items } = tx(() => {
    const lines = []
    for (const raw of b.items) {
      const qty = Math.floor(Number(raw.qty))
      const size = str(raw.size, 8)
      const p = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(Number(raw.productId))
      if (!p || !(qty >= 1 && qty <= 10)) throw fail(400, 'One of the items in your bag is no longer available.')
      const stock = db.prepare('SELECT stock FROM product_sizes WHERE product_id = ? AND size = ?').get(p.id, size)
      if (!stock || stock.stock < qty) throw fail(409, `${p.name} ${p.finish} in size ${size} just sold out. Please update your bag.`)
      db.prepare('UPDATE product_sizes SET stock = stock - ? WHERE product_id = ? AND size = ?').run(qty, p.id, size)
      lines.push({ product_id: p.id, name: p.name, finish: p.finish, size, qty, price_cents: p.price_cents, image: p.image })
    }
    const subtotal = lines.reduce((n, l) => n + l.price_cents * l.qty, 0)
    const promo = promoFor(b.promo, subtotal)
    const discount = promo ? promo.discount : 0
    if (promo) db.prepare('UPDATE promo_codes SET used = used + 1 WHERE code = ?').run(promo.code)
    const shipping = subtotal - discount >= Number(settings.free_shipping_over_cents) ? 0 : Number(settings.shipping_flat_cents)
    const { lastInsertRowid } = db
      .prepare('INSERT INTO orders (number, token, payment_method, email, name, phone, address, notes, subtotal_cents, shipping_cents, discount_cents, promo_code, total_cents, currency, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(number, token, method, customer.email, customer.name, customer.phone, JSON.stringify(customer.address), customer.notes, subtotal, shipping, discount, promo ? promo.code : '', subtotal - discount + shipping, CURRENCY, method === 'cod' ? 'processing' : 'pending')
    const ins = db.prepare('INSERT INTO order_items (order_id, product_id, name, finish, size, qty, price_cents, image) VALUES (?,?,?,?,?,?,?,?)')
    for (const l of lines) ins.run(lastInsertRowid, l.product_id, l.name, l.finish, l.size, l.qty, l.price_cents, l.image)
    return { order: db.prepare('SELECT * FROM orders WHERE id = ?').get(lastInsertRowid), items: lines }
  })

  if (method === 'cod') return res.json({ number, token, redirectUrl: null })

  try {
    const started = await provider.start(order, items)
    db.prepare('UPDATE orders SET payment_ref = ? WHERE id = ?').run(started.ref, order.id)
    res.json({ number, token, redirectUrl: started.redirectUrl })
  } catch (err) {
    tx(() => {
      releaseStock(order)
      db.prepare("UPDATE orders SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(order.id)
    })
    console.error('[veloce] payment start failed:', err.message)
    throw fail(502, 'We could not reach the payment provider. You have not been charged. Please try again.')
  }
}))

const guestOrder = (req) => {
  const o = db.prepare('SELECT * FROM orders WHERE number = ?').get(str(req.params.number, 30))
  const token = str(req.query.token || req.body?.token, 60)
  if (!o || !token || o.token !== token) throw fail(404, 'Order not found')
  return o
}

app.get('/api/orders/:number', wrap(async (req, res) => res.json(orderOut(guestOrder(req)))))

// Called when the shopper returns from the payment page. The provider is asked directly,
// so the order is confirmed even if the webhook is delayed or not configured.
app.post('/api/orders/:number/confirm', limit(30, 60_000), wrap(async (req, res) => {
  let o = guestOrder(req)
  if (o.payment_method === 'card' && o.payment_status !== 'paid' && o.status !== 'cancelled') {
    const provider = cardProvider()
    if (req.body?.cancelled) {
      tx(() => {
        releaseStock(o)
        db.prepare("UPDATE orders SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(o.id)
      })
    } else if (provider && (await provider.verify(o, req.body || {}))) {
      markPaid(o)
    }
    o = db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id)
  }
  res.json(orderOut(o))
}))

app.post('/api/track', limit(20, 60_000), (req, res, next) => {
  const o = db.prepare('SELECT * FROM orders WHERE number = ? AND email = ?').get(str(req.body?.number, 30).toUpperCase(), str(req.body?.email, 160).toLowerCase())
  if (!o) return next(fail(404, 'We could not find an order with that number and email.'))
  res.json(orderOut(o))
})

app.post('/api/contact', limit(5, 60_000), (req, res, next) => {
  const m = { name: str(req.body?.name, 120), email: str(req.body?.email, 160).toLowerCase(), subject: str(req.body?.subject, 160), body: str(req.body?.message, 4000) }
  if (m.name.length < 2 || !isEmail(m.email) || m.body.length < 5) return next(fail(400, 'Please fill in your name, a valid email and a message.'))
  db.prepare('INSERT INTO messages (name, email, subject, body) VALUES (?,?,?,?)').run(m.name, m.email, m.subject, m.body)
  res.json({ ok: true })
})

app.post('/api/subscribe', limit(5, 60_000), (req, res, next) => {
  const email = str(req.body?.email, 160).toLowerCase()
  if (!isEmail(email)) return next(fail(400, 'Enter a valid email address.'))
  db.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?)').run(email)
  res.json({ ok: true })
})

/* ---------- admin ---------- */

app.post('/api/admin/login', limit(8, 60_000), (req, res, next) => {
  const email = str(req.body?.email, 160).toLowerCase()
  const password = String(req.body?.password ?? '')
  const a = Buffer.from(createHmac('sha256', 'cmp').update(password).digest('hex'))
  const b = Buffer.from(createHmac('sha256', 'cmp').update(ADMIN_PASSWORD).digest('hex'))
  if (!SECRET || !ADMIN_PASSWORD || email !== ADMIN_EMAIL || !timingSafeEqual(a, b)) return next(fail(401, 'Wrong email or password.'))
  res.setHeader('Set-Cookie', `veloce_admin=${makeSession()}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200${PROD ? '; Secure' : ''}`)
  res.json({ email: ADMIN_EMAIL })
})

app.post('/api/admin/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'veloce_admin=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0')
  res.json({ ok: true })
})

app.get('/api/admin/me', (req, res) => res.json({ signedIn: readSession(req), email: readSession(req) ? ADMIN_EMAIL : null }))

app.use('/api/admin', admin)

app.get('/api/admin/stats', (req, res) => {
  const one = (sql) => db.prepare(sql).get()
  const live = "status != 'cancelled'"
  res.json({
    currency: CURRENCY,
    revenue: one(`SELECT COALESCE(SUM(total_cents),0) AS n FROM orders WHERE ${live} AND (payment_status = 'paid' OR payment_method = 'cod')`).n,
    paid: one("SELECT COALESCE(SUM(total_cents),0) AS n FROM orders WHERE payment_status = 'paid'").n,
    orders: one(`SELECT COUNT(*) AS n FROM orders WHERE ${live}`).n,
    toShip: one("SELECT COUNT(*) AS n FROM orders WHERE status = 'processing'").n,
    awaitingPayment: one("SELECT COUNT(*) AS n FROM orders WHERE status = 'pending'").n,
    customers: one(`SELECT COUNT(DISTINCT email) AS n FROM orders WHERE ${live}`).n,
    unread: one('SELECT COUNT(*) AS n FROM messages WHERE is_read = 0').n,
    pendingReviews: one("SELECT COUNT(*) AS n FROM reviews WHERE status = 'pending'").n,
    subscribers: one('SELECT COUNT(*) AS n FROM subscribers').n,
    lowStock: db.prepare('SELECT p.name, p.finish, s.size, s.stock FROM product_sizes s JOIN products p ON p.id = s.product_id WHERE p.active = 1 AND s.stock <= 3 ORDER BY s.stock, p.id LIMIT 12').all(),
    daily: db.prepare(`SELECT date(created_at) AS day, COUNT(*) AS orders, COALESCE(SUM(total_cents),0) AS revenue FROM orders WHERE ${live} AND created_at >= datetime('now','-13 days') GROUP BY day ORDER BY day`).all(),
    topProducts: db.prepare(`SELECT i.name, i.finish, SUM(i.qty) AS units, SUM(i.qty * i.price_cents) AS revenue FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.${live} GROUP BY i.name, i.finish ORDER BY units DESC LIMIT 5`).all(),
    recent: db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 6').all().map((o) => orderOut(o, true)),
  })
})

app.get('/api/admin/orders', (req, res) => {
  const status = str(req.query.status, 20)
  const q = `%${str(req.query.q, 80)}%`
  const rows = db
    .prepare(`SELECT * FROM orders WHERE (? = '' OR status = ?) AND (number LIKE ? OR email LIKE ? OR name LIKE ?) ORDER BY id DESC LIMIT 300`)
    .all(status, status, q, q, q)
  res.json(rows.map((o) => orderOut(o, true)))
})

app.get('/api/admin/orders/:number', (req, res, next) => {
  const o = db.prepare('SELECT * FROM orders WHERE number = ?').get(req.params.number)
  if (!o) return next(fail(404, 'Order not found'))
  res.json(orderOut(o, true))
})

const STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded']
app.patch('/api/admin/orders/:number', (req, res, next) => {
  const o = db.prepare('SELECT * FROM orders WHERE number = ?').get(req.params.number)
  if (!o) return next(fail(404, 'Order not found'))
  const status = STATUSES.includes(req.body?.status) ? req.body.status : o.status
  const paymentStatus = ['unpaid', 'paid', 'refunded'].includes(req.body?.paymentStatus) ? req.body.paymentStatus : o.payment_status
  const tracking = req.body?.tracking !== undefined ? str(req.body.tracking, 120) : o.tracking
  tx(() => {
    if ((status === 'cancelled' || status === 'refunded') && o.stock_held) releaseStock(o)
    db.prepare("UPDATE orders SET status = ?, payment_status = ?, tracking = ?, updated_at = datetime('now') WHERE id = ?").run(status, paymentStatus, tracking, o.id)
  })
  res.json(orderOut(db.prepare('SELECT * FROM orders WHERE id = ?').get(o.id), true))
})

app.get('/api/admin/products', (req, res) => res.json(db.prepare('SELECT * FROM products ORDER BY id').all().map(productRow)))

function saveProduct(body, id) {
  const p = {
    name: str(body.name, 120),
    finish: str(body.finish, 80),
    category: str(body.category, 60) || 'Running',
    description: str(body.description, 3000),
    price: Math.round(Number(body.price)),
    compareAt: body.compareAt ? Math.round(Number(body.compareAt)) : null,
    image: str(body.image, 400),
    gallery: JSON.stringify((Array.isArray(body.gallery) ? body.gallery : []).map((g) => str(g, 400)).filter(Boolean).slice(0, 8)),
    modelVariant: str(body.modelVariant, 40),
    featured: body.featured ? 1 : 0,
    active: body.active === false ? 0 : 1,
  }
  if (p.name.length < 2 || !(p.price > 0)) throw fail(400, 'A product needs a name and a price.')
  const slugBase = str(body.slug, 120) || `${p.name} ${p.finish}`
  const slug = slugBase.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return tx(() => {
    const clash = db.prepare('SELECT id FROM products WHERE slug = ? AND id != ?').get(slug, id || 0)
    if (clash) throw fail(409, 'Another product already uses that URL name.')
    const args = [slug, p.name, p.finish, p.category, p.description, p.price, p.compareAt, p.image, p.gallery, p.modelVariant, p.featured, p.active]
    if (id) db.prepare('UPDATE products SET slug=?, name=?, finish=?, category=?, description=?, price_cents=?, compare_cents=?, image=?, gallery=?, model_variant=?, featured=?, active=? WHERE id=?').run(...args, id)
    else id = Number(db.prepare('INSERT INTO products (slug,name,finish,category,description,price_cents,compare_cents,image,gallery,model_variant,featured,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(...args).lastInsertRowid)
    if (Array.isArray(body.sizes)) {
      db.prepare('DELETE FROM product_sizes WHERE product_id = ?').run(id)
      const seen = new Set()
      for (const s of body.sizes.slice(0, 30)) {
        const size = str(s.size, 8)
        if (!size || seen.has(size)) continue
        seen.add(size)
        db.prepare('INSERT INTO product_sizes (product_id, size, stock) VALUES (?,?,?)').run(id, size, Math.max(0, Math.floor(Number(s.stock) || 0)))
      }
    }
    return productRow(db.prepare('SELECT * FROM products WHERE id = ?').get(id))
  })
}

app.post('/api/admin/products', (req, res) => res.json(saveProduct(req.body || {})))
app.put('/api/admin/products/:id', (req, res, next) => {
  if (!db.prepare('SELECT id FROM products WHERE id = ?').get(Number(req.params.id))) return next(fail(404, 'Product not found'))
  res.json(saveProduct(req.body || {}, Number(req.params.id)))
})
app.delete('/api/admin/products/:id', (req, res) => {
  db.prepare('DELETE FROM products WHERE id = ?').run(Number(req.params.id))
  res.json({ ok: true })
})

app.post('/api/admin/upload', (req, res, next) => {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(String(req.body?.dataUrl || ''))
  if (!m) return next(fail(400, 'Upload a PNG, JPG or WebP image.'))
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length > 5 * 1024 * 1024) return next(fail(400, 'Images must be under 5 MB.'))
  const name = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`
  writeFileSync(resolve(UPLOADS, name), buf)
  res.json({ url: `/uploads/${name}` })
})

app.get('/api/admin/customers', (req, res) => {
  res.json(
    db.prepare("SELECT email, MAX(name) AS name, MAX(phone) AS phone, COUNT(*) AS orders, SUM(CASE WHEN status != 'cancelled' THEN total_cents ELSE 0 END) AS spent, MAX(created_at) AS lastOrder FROM orders GROUP BY email ORDER BY lastOrder DESC LIMIT 500").all(),
  )
})

app.get('/api/admin/messages', (req, res) => res.json(db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 300').all()))
app.patch('/api/admin/messages/:id', (req, res) => {
  db.prepare('UPDATE messages SET is_read = ? WHERE id = ?').run(req.body?.read === false ? 0 : 1, Number(req.params.id))
  res.json({ ok: true })
})
app.delete('/api/admin/messages/:id', (req, res) => {
  db.prepare('DELETE FROM messages WHERE id = ?').run(Number(req.params.id))
  res.json({ ok: true })
})
app.get('/api/admin/subscribers', (req, res) => res.json(db.prepare('SELECT * FROM subscribers ORDER BY created_at DESC').all()))

app.get('/api/admin/reviews', (req, res) => {
  res.json(
    db
      .prepare('SELECT r.*, p.name AS product, p.finish, p.slug FROM reviews r JOIN products p ON p.id = r.product_id ORDER BY r.status DESC, r.id DESC LIMIT 400')
      .all()
      .map((r) => ({ ...reviewOut(r), email: r.email, status: r.status, product: r.product, finish: r.finish, slug: r.slug })),
  )
})
app.patch('/api/admin/reviews/:id', (req, res) => {
  const status = req.body?.status === 'approved' ? 'approved' : 'pending'
  db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(status, Number(req.params.id))
  res.json({ ok: true })
})
app.delete('/api/admin/reviews/:id', (req, res) => {
  db.prepare('DELETE FROM reviews WHERE id = ?').run(Number(req.params.id))
  res.json({ ok: true })
})

const promoOut = (p) => ({ code: p.code, kind: p.kind, amount: p.amount, minSubtotal: p.min_cents, maxUses: p.max_uses, used: p.used, expiresAt: p.expires_at, active: !!p.active })
app.get('/api/admin/promos', (req, res) => res.json(db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC').all().map(promoOut)))
app.post('/api/admin/promos', (req, res, next) => {
  const b = req.body || {}
  const code = str(b.code, 24).toUpperCase()
  if (!/^[A-Z0-9_-]{3,24}$/.test(code)) return next(fail(400, 'Codes are 3 to 24 letters, numbers, dashes or underscores.'))
  const kind = b.kind === 'fixed' ? 'fixed' : 'percent'
  const amount = Math.round(Number(b.amount))
  if (!(amount > 0) || (kind === 'percent' && amount > 100)) return next(fail(400, kind === 'percent' ? 'Enter a percentage from 1 to 100.' : 'Enter an amount above zero.'))
  const maxUses = b.maxUses === '' || b.maxUses === null || b.maxUses === undefined ? null : Math.max(1, Math.round(Number(b.maxUses)))
  const expires = /^\d{4}-\d{2}-\d{2}$/.test(String(b.expiresAt || '')) ? b.expiresAt : null
  db.prepare(
    'INSERT INTO promo_codes (code, kind, amount, min_cents, max_uses, expires_at, active) VALUES (?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET kind = excluded.kind, amount = excluded.amount, min_cents = excluded.min_cents, max_uses = excluded.max_uses, expires_at = excluded.expires_at, active = excluded.active',
  ).run(code, kind, amount, Math.max(0, Math.round(Number(b.minSubtotal) || 0)), maxUses, expires, b.active === false ? 0 : 1)
  res.json(promoOut(db.prepare('SELECT * FROM promo_codes WHERE code = ?').get(code)))
})
app.delete('/api/admin/promos/:code', (req, res) => {
  db.prepare('DELETE FROM promo_codes WHERE code = ?').run(str(req.params.code, 24).toUpperCase())
  res.json({ ok: true })
})

// Every order as a spreadsheet, for accounts or a courier upload.
app.get('/api/admin/export/orders.csv', (req, res) => {
  const cell = (v) => {
    const s = String(v ?? '')
    // a leading =, +, - or @ would be run as a formula by spreadsheet software
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  const head = ['Order', 'Date', 'Status', 'Payment', 'Paid', 'Name', 'Email', 'Phone', 'Address', 'Items', 'Subtotal', 'Discount', 'Code', 'Shipping', 'Total', 'Currency', 'Tracking']
  const rows = db.prepare('SELECT * FROM orders ORDER BY id DESC').all().map((o) => {
    const a = JSON.parse(o.address)
    const items = db.prepare('SELECT name, finish, size, qty FROM order_items WHERE order_id = ?').all(o.id).map((i) => `${i.qty} x ${i.name} ${i.finish} (${i.size})`).join('; ')
    const money = (c) => (c / 100).toFixed(2)
    return [o.number, o.created_at, o.status, o.payment_method, o.payment_status, o.name, o.email, o.phone, [a.line1, a.line2, a.city, a.region, a.postal, a.country].filter(Boolean).join(', '), items, money(o.subtotal_cents), money(o.discount_cents), o.promo_code, money(o.shipping_cents), money(o.total_cents), o.currency.toUpperCase(), o.tracking]
  })
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="veloce-orders.csv"')
  res.send([head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n'))
})

app.get('/api/admin/settings', (req, res) => res.json(getSettings()))
app.put('/api/admin/settings', (req, res) => {
  const b = req.body || {}
  const set = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  if (b.shipping_flat_cents !== undefined) set.run('shipping_flat_cents', String(Math.max(0, Math.round(Number(b.shipping_flat_cents) || 0))))
  if (b.free_shipping_over_cents !== undefined) set.run('free_shipping_over_cents', String(Math.max(0, Math.round(Number(b.free_shipping_over_cents) || 0))))
  if (b.store_notice !== undefined) set.run('store_notice', str(b.store_notice, 160))
  for (const [key, max] of [['store_address', 300], ['store_hours', 300], ['store_phone', 40], ['store_map_url', 400]]) {
    if (b[key] !== undefined) set.run(key, str(b[key], max))
  }
  res.json(getSettings())
})

/* ---------- static files and errors ---------- */

app.use('/uploads', express.static(UPLOADS, { maxAge: '30d' }))
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }))

const dist = resolve('dist')
if (existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', setHeaders: (res, path) => /[\\/]assets[\\/]/.test(path) && res.setHeader('Cache-Control', 'public, max-age=31536000, immutable') }))
  app.use((req, res) => res.sendFile(resolve(dist, 'index.html')))
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500
  if (status >= 500) console.error('[veloce]', err)
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on our side. Please try again.' : err.message })
})

app.listen(PORT, () => {
  const card = cardProvider()
  console.log(`[veloce] API on http://localhost:${PORT}  |  card payments: ${card ? card.name : 'off'}  |  cash on delivery: ${codEnabled() ? 'on' : 'off'}`)
})
