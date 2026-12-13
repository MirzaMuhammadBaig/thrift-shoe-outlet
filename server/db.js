import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

// Everything the store writes (database, uploaded photos) lives in one folder.
// Point DATA_DIR at a persistent disk when hosting.
export const DATA_DIR = resolve(process.env.DATA_DIR || 'data')
const file = resolve(process.env.DATABASE_FILE || join(DATA_DIR, 'store.db'))
mkdirSync(dirname(file), { recursive: true })
export const db = new DatabaseSync(file)
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')

db.exec(`
CREATE TABLE IF NOT EXISTS products (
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
);
CREATE TABLE IF NOT EXISTS product_sizes (
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  size TEXT NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, size)
);
CREATE TABLE IF NOT EXISTS orders (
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
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER,
  name TEXT NOT NULL,
  finish TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL,
  qty INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  image TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, email TEXT NOT NULL, subject TEXT NOT NULL DEFAULT '', body TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS subscribers (
  email TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reviews (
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
);
CREATE TABLE IF NOT EXISTS promo_codes (
  code TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'percent',
  amount INTEGER NOT NULL,
  min_cents INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER,
  used INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(email);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
`)

// Columns added after the first release. Existing databases are upgraded in place.
const addColumn = (table, column, definition) => {
  const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)
  if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
}
addColumn('orders', 'discount_cents', 'INTEGER NOT NULL DEFAULT 0')
addColumn('orders', 'promo_code', "TEXT NOT NULL DEFAULT ''")

export const tx = (fn) => {
  db.exec('BEGIN IMMEDIATE')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

const DEFAULT_SETTINGS = {
  shipping_flat_cents: '900',
  free_shipping_over_cents: '15000',
  store_notice: 'Free shipping on orders over $150',
  // Shown on the Stores page and in the footer. Filled in from Admin > Settings.
  store_address: '',
  store_hours: '',
  store_phone: '',
  store_map_url: '',
}
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run(k, v)

export const getSettings = () => Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]))

// First run: stock the shelves.
if (db.prepare('SELECT COUNT(*) AS n FROM products').get().n === 0) {
  const SIZES = ['6', '7', '8', '9', '10', '11', '12']
  const seed = [
    ['veloce-one-carbon', 'Veloce One', 'Carbon', 'Running', 18000, null, 'street', 1, 'The original. Black knit upper, white foam sole and two coral stripes. Built light for daily miles and long days on your feet.'],
    ['veloce-one-cobalt', 'Veloce One', 'Cobalt', 'Running', 18000, null, 'midnight', 1, 'The same chassis in saturated blue, with navy stripes and black laces. Hard to miss, easy to wear.'],
    ['veloce-one-rose', 'Veloce One', 'Rose', 'Running', 18000, 19500, 'beach', 1, 'A soft, dusty pink knit with tonal stripes. The quiet one in the range.'],
    ['veloce-one-ember', 'Veloce One', 'Ember', 'Limited', 19500, null, 'ember', 0, 'Limited run. The Carbon upper over a sole dyed in house ember. Numbered and not restocked.'],
    ['veloce-one-lagoon', 'Veloce One', 'Lagoon', 'Running', 18000, null, 'glacier', 0, 'Deep sea green from heel to toe, on a pale mint sole.'],
    ['veloce-one-sand', 'Veloce One', 'Sand', 'Trail', 18500, null, 'moss', 0, 'A warm, sun-faded tan made for park loops and gravel paths.'],
  ]
  const ins = db.prepare('INSERT INTO products (slug,name,finish,category,price_cents,compare_cents,model_variant,featured,description,image,gallery) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
  const insSize = db.prepare('INSERT INTO product_sizes (product_id,size,stock) VALUES (?,?,?)')
  tx(() => {
    for (const p of seed) {
      const v = p[6]
      const { lastInsertRowid } = ins.run(...p, `/products/${v}-side.png`, JSON.stringify([`/products/${v}-side.png`, `/products/${v}-angle.png`, `/products/${v}-top.png`, `/products/${v}-back.png`]))
      SIZES.forEach((s, i) => insSize.run(lastInsertRowid, s, 6 + ((i * 7 + Number(lastInsertRowid) * 3) % 9)))
    }
  })
}
