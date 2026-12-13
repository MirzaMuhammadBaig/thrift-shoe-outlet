import { mkdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

// The store keeps everything in one SQLite database.
//   Hosted (Vercel and similar): a Turso database. Connecting one from Vercel's Storage tab
//   sets TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for the project.
//   On your own machine or a server with a disk: a file, data/store.db by default.
const env = process.env
export const DATA_DIR = resolve(env.DATA_DIR || 'data')
// Vercel may add a prefix of your choosing to these names (MYSTORE_TURSO_DATABASE_URL), so a
// name that ends the right way is accepted too.
export const envEnding = (name) => env[name] || env[Object.keys(env).find((k) => k.endsWith('_' + name))] || ''
const REMOTE_URL = [envEnding('TURSO_DATABASE_URL'), env.LIBSQL_URL, env.DATABASE_URL].find((u) => /^(libsql|https?|wss?):\/\//.test(u || '')) || ''
const REMOTE_TOKEN = envEnding('TURSO_AUTH_TOKEN') || env.LIBSQL_AUTH_TOKEN || env.DATABASE_AUTH_TOKEN || undefined
export const DATABASE_KIND = REMOTE_URL ? 'hosted' : 'file'

const notConnected = () =>
  Object.assign(new Error("The store's database is not connected yet. (Site owner: connect a Turso database to this project in Vercel > Storage, then redeploy.)"), { status: 503 })

async function connect() {
  if (REMOTE_URL) {
    // The web client talks to the hosted database over HTTPS and needs no native code.
    const { createClient } = await import('@libsql/client/web')
    return createClient({ url: REMOTE_URL, authToken: REMOTE_TOKEN })
  }
  // A hosting platform cannot keep a database file between requests.
  if (env.VERCEL) throw notConnected()
  const file = resolve(env.DATABASE_FILE || join(DATA_DIR, 'store.db'))
  mkdirSync(dirname(file), { recursive: true })
  const { createClient } = await import('@libsql/client')
  // A relative path keeps spaces and drive letters out of the file: URL.
  const rel = relative(process.cwd(), file).split('\\').join('/')
  return createClient({ url: `file:${rel.startsWith('..') ? file.split('\\').join('/') : rel}` })
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    finish TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Running',
    description TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL,
    compare_cents INTEGER,
    image TEXT NOT NULL DEFAULT '',
    gallery TEXT NOT NULL DEFAULT '[]',
    model_variant TEXT NOT NULL DEFAULT '',
    featured INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS product_sizes (
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    size TEXT NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (product_id, size)
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    number TEXT UNIQUE NOT NULL,
    token TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    payment_method TEXT NOT NULL,
    payment_status TEXT NOT NULL DEFAULT 'unpaid',
    payment_ref TEXT,
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    subtotal_cents INTEGER NOT NULL,
    shipping_cents INTEGER NOT NULL,
    total_cents INTEGER NOT NULL,
    currency TEXT NOT NULL,
    tracking TEXT NOT NULL DEFAULT '',
    stock_held INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER,
    name TEXT NOT NULL,
    finish TEXT NOT NULL DEFAULT '',
    size TEXT NOT NULL,
    qty INTEGER NOT NULL,
    price_cents INTEGER NOT NULL,
    image TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL, email TEXT NOT NULL, subject TEXT NOT NULL DEFAULT '', body TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS subscribers (
    email TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    rating INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS promo_codes (
    code TEXT PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT 'percent',
    amount INTEGER NOT NULL,
    min_cents INTEGER NOT NULL DEFAULT 0,
    max_uses INTEGER,
    used INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(email)`,
  `CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id)`,
]

// Columns added after the first release. Existing databases are upgraded in place.
const ADDED_COLUMNS = [
  ['orders', 'discount_cents', 'INTEGER NOT NULL DEFAULT 0'],
  ['orders', 'promo_code', "TEXT NOT NULL DEFAULT ''"],
]

const DEFAULT_SETTINGS = {
  shipping_flat_cents: '900',
  free_shipping_over_cents: '15000',
  store_notice: 'Free shipping on orders over $150',
  // Shown on the Stores page and the home page. Filled in from Admin > Settings.
  store_address: '',
  store_hours: '',
  store_phone: '',
  store_map_url: '',
}

const SIZES = ['6', '7', '8', '9', '10', '11', '12']
const SEED = [
  ['veloce-one-carbon', 'Veloce One', 'Carbon', 'Running', 18000, null, 'street', 1, 'The original. Black knit upper, white foam sole and two coral stripes. Built light for daily miles and long days on your feet.'],
  ['veloce-one-cobalt', 'Veloce One', 'Cobalt', 'Running', 18000, null, 'midnight', 1, 'The same chassis in saturated blue, with navy stripes and black laces. Hard to miss, easy to wear.'],
  ['veloce-one-rose', 'Veloce One', 'Rose', 'Running', 18000, 19500, 'beach', 1, 'A soft, dusty pink knit with tonal stripes. The quiet one in the range.'],
  ['veloce-one-ember', 'Veloce One', 'Ember', 'Limited', 19500, null, 'ember', 0, 'Limited run. The Carbon upper over a sole dyed in house ember. Numbered and not restocked.'],
  ['veloce-one-lagoon', 'Veloce One', 'Lagoon', 'Running', 18000, null, 'glacier', 0, 'Deep sea green from heel to toe, on a pale mint sole.'],
  ['veloce-one-sand', 'Veloce One', 'Sand', 'Trail', 18500, null, 'moss', 0, 'A warm, sun-faded tan made for park loops and gravel paths.'],
]

// ---- running statements --------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const isBusy = (err) => err?.code === 'SQLITE_BUSY' || /SQLITE_BUSY|database is locked/i.test(String(err?.message))

// Two requests writing at once can find the database busy for a moment. Try again briefly.
async function retry(fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn()
    } catch (err) {
      if (!isBusy(err) || attempt >= 6) throw err
      await sleep(40 * 2 ** attempt)
    }
  }
}

// Rows come back as plain objects keyed by column name, like the old driver returned.
const plain = (rs) => rs.rows.map((row) => Object.fromEntries(rs.columns.map((c, i) => [c, row[i]])))
const clean = (args) => args.map((a) => (a === undefined ? null : a))

// get / all / run on top of anything that can execute a statement (the client or a transaction).
const runner = (execute) => ({
  all: async (sql, ...args) => plain(await execute({ sql, args: clean(args) })),
  get: async (sql, ...args) => plain(await execute({ sql, args: clean(args) }))[0],
  run: async (sql, ...args) => {
    const rs = await execute({ sql, args: clean(args) })
    return { changes: rs.rowsAffected, lastInsertRowid: rs.lastInsertRowid === undefined ? undefined : Number(rs.lastInsertRowid) }
  },
})

let starting = null
// Connects and prepares the database once per server copy. A failed start is retried on the
// next request instead of being remembered.
export const ready = () =>
  (starting ||= init().catch((err) => {
    starting = null
    throw err
  }))

export const db = runner(async (stmt) => {
  const client = await ready()
  return retry(() => client.execute(stmt))
})

// Several writes that must all happen together, without reading in between.
export async function batch(statements) {
  const client = await ready()
  return retry(() => client.batch(statements.map(([sql, ...args]) => ({ sql, args: clean(args) })), 'write'))
}

// A transaction: everything inside `fn` happens together or not at all. `fn` receives its own
// get / all / run, which must be used for every statement inside it.
export async function tx(fn, client) {
  const c = client || (await ready())
  for (let attempt = 0; ; attempt++) {
    let t
    try {
      t = await c.transaction('write')
      const out = await fn(runner((stmt) => t.execute(stmt)))
      await t.commit()
      return out
    } catch (err) {
      if (t) await t.rollback().catch(() => {})
      if (!isBusy(err) || attempt >= 6) throw err
      await sleep(40 * 2 ** attempt)
    } finally {
      t?.close()
    }
  }
}

export const getSettings = async (q = db) => Object.fromEntries((await q.all('SELECT key, value FROM settings')).map((r) => [r.key, r.value]))

// ---- first start -------------------------------------------------------------------------

async function init() {
  const client = await connect()
  if (!REMOTE_URL) await client.execute('PRAGMA journal_mode = WAL').catch(() => {})
  await retry(() => client.batch(SCHEMA, 'write'))

  for (const [table, column, definition] of ADDED_COLUMNS) {
    const info = plain(await client.execute(`PRAGMA table_info(${table})`))
    if (info.some((c) => c.name === column)) continue
    // two server copies starting together may both try; the second one is told it exists
    await client.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).catch((err) => {
      if (!/duplicate column/i.test(String(err?.message))) throw err
    })
  }

  await retry(() =>
    client.batch(
      Object.entries(DEFAULT_SETTINGS).map(([k, v]) => ({ sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', args: [k, v] })),
      'write',
    ),
  )

  // An empty store gets the six Veloce One finishes. The check and the insert share one
  // transaction, so two server copies starting at once cannot both stock it.
  await tx(async (q) => {
    if ((await q.get('SELECT COUNT(*) AS n FROM products')).n > 0) return
    const rows = SEED.map(() => '(?,?,?,?,?,?,?,?,?,?,?)').join(',')
    const args = SEED.flatMap((p) => {
      const v = p[6]
      return [...p, `/products/${v}-side.png`, JSON.stringify([`/products/${v}-side.png`, `/products/${v}-angle.png`, `/products/${v}-top.png`, `/products/${v}-back.png`])]
    })
    await q.run(`INSERT INTO products (slug,name,finish,category,price_cents,compare_cents,model_variant,featured,description,image,gallery) VALUES ${rows}`, ...args)
    const ids = await q.all(`SELECT id, slug FROM products WHERE slug IN (${SEED.map(() => '?').join(',')})`, ...SEED.map((p) => p[0]))
    const sizes = ids.flatMap(({ id }) => SIZES.map((s, i) => [id, s, 6 + ((i * 7 + Number(id) * 3) % 9)]))
    await q.run(`INSERT OR REPLACE INTO product_sizes (product_id,size,stock) VALUES ${sizes.map(() => '(?,?,?)').join(',')}`, ...sizes.flat())
  }, client)

  return client
}
