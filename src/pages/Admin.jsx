import { useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { brand, finishes } from '../content'
import { api, dateTime, money, setCurrency, STATUS_LABEL } from '../shop/api'
import { Notice, Skeleton } from '../shop/Layout'
import { useAsync } from '../shop/useAsync'

const STATUSES = Object.keys(STATUS_LABEL)

// Photos are resized in the browser before upload: at most 1600 px on the long side, saved
// as WebP (which keeps transparent backgrounds). A phone photo goes from several MB to a few
// hundred KB, which loads faster in the shop and fits the hosting upload limit.
async function shrink(file, max = 1600) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/webp', 0.88))
  if (!blob) throw new Error('This image could not be read. Try a JPG or PNG.')
  return new Promise((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result)
    reader.onerror = () => fail(new Error('This image could not be read. Try a JPG or PNG.'))
    reader.readAsDataURL(blob)
  })
}

function Load({ state, children }) {
  if (state.loading && !state.data) return <Skeleton rows={4} />
  if (state.error) return <Notice>{state.error.message}</Notice>
  return children(state.data)
}

function Badge({ status }) {
  return <span className={`badge badge--${status}`}>{STATUS_LABEL[status] || status}</span>
}

function Login({ onDone, ready }) {
  const [form, setForm] = useState({ email: '', password: '' })
  const [state, setState] = useState({})
  const submit = async (e) => {
    e.preventDefault()
    setState({ busy: true })
    try {
      await api.post('/admin/login', form)
      onDone()
    } catch (err) {
      setState({ error: err.message })
    }
  }
  return (
    <main className="admin-login">
      <form onSubmit={submit} className="panel">
        <span className="nav__logo">{brand.wordmark}</span>
        <h1>Admin sign in</h1>
        {!ready && <Notice>Sign-in is not set up on this server yet. Add ADMIN_PASSWORD in the hosting settings (on Vercel: Settings, Environment Variables), then redeploy.</Notice>}
        <div className="input">
          <label htmlFor="a-email">Email</label>
          <input id="a-email" type="email" required autoComplete="username" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="input">
          <label htmlFor="a-pass">Password</label>
          <input id="a-pass" type="password" required autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </div>
        {state.error && <Notice>{state.error}</Notice>}
        <button className="btn btn--wide" disabled={state.busy}>{state.busy ? 'Signing in...' : 'Sign in'}</button>
        <Link className="link" to="/">Back to the store</Link>
      </form>
    </main>
  )
}

/* ---------- dashboard ---------- */

function Dashboard() {
  const state = useAsync(() => api.get('/admin/stats'), [])
  return (
    <Load state={state}>
      {(s) => {
        setCurrency(s.currency)
        const max = Math.max(1, ...s.daily.map((d) => d.revenue))
        return (
          <>
            <h1>Dashboard</h1>
            <div className="stats">
              <div className="stat"><span>Revenue</span><strong>{money(s.revenue)}</strong><small>{money(s.paid)} collected by card</small></div>
              <div className="stat"><span>Orders</span><strong>{s.orders}</strong><small>{s.customers} customers</small></div>
              <div className="stat"><span>To ship</span><strong>{s.toShip}</strong><small>{s.awaitingPayment} awaiting payment</small></div>
              <div className="stat"><span>Inbox</span><strong>{s.unread}</strong><small>{s.subscribers} subscribers</small></div>
            </div>

            <div className="admin-grid">
              <section className="panel">
                <h2>Last 14 days</h2>
                {s.daily.length ? (
                  <div className="bars" role="img" aria-label="Revenue per day">
                    {s.daily.map((d) => (
                      <div key={d.day} className="bar" title={`${d.day}: ${money(d.revenue)}, ${d.orders} orders`}>
                        <span style={{ height: `${Math.max(4, (d.revenue / max) * 100)}%` }} />
                        <small>{d.day.slice(5)}</small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="empty">No orders yet. They will chart here as they come in.</p>
                )}
              </section>
              <section className="panel">
                <h2>Best sellers</h2>
                {s.topProducts.length ? (
                  <ul className="rows">
                    {s.topProducts.map((p) => (
                      <li key={p.name + p.finish}><span>{p.name} {p.finish}</span><span>{p.units} sold</span></li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty">Nothing sold yet.</p>
                )}
                <h2>Low stock</h2>
                {s.lowStock.length ? (
                  <ul className="rows">
                    {s.lowStock.map((p, i) => (
                      <li key={i}><span>{p.name} {p.finish}, size {p.size}</span><span>{p.stock} left</span></li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty">All sizes are well stocked.</p>
                )}
              </section>
            </div>

            <section className="panel">
              <h2>Recent orders</h2>
              <OrderTable orders={s.recent} />
            </section>
          </>
        )
      }}
    </Load>
  )
}

/* ---------- orders ---------- */

function OrderTable({ orders }) {
  if (!orders.length) return <p className="empty">No orders match.</p>
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Order</th><th>Customer</th><th>Placed</th><th>Payment</th><th>Status</th><th className="num">Total</th></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.number}>
              <td><Link to={`/admin/orders/${o.number}`}>{o.number}</Link></td>
              <td>{o.name}<small>{o.email}</small></td>
              <td>{dateTime(o.createdAt)}</td>
              <td>{o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Card'}<small>{o.paymentStatus}</small></td>
              <td><Badge status={o.status} /></td>
              <td className="num">{money(o.total, o.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Orders() {
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const state = useAsync(() => api.get(`/admin/orders?status=${status}&q=${encodeURIComponent(q)}`), [status, q])
  return (
    <>
      <h1>Orders</h1>
      <div className="toolbar">
        <div className="chips">
          {['', ...STATUSES].map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>{s ? STATUS_LABEL[s] : 'All'}</button>
          ))}
        </div>
        <input className="search" type="search" placeholder="Search number, name or email" aria-label="Search orders" value={q} onChange={(e) => setQ(e.target.value)} />
        <a className="btn btn--ghost" href="/api/admin/export/orders.csv" download>Export CSV</a>
      </div>
      <section className="panel"><Load state={state}>{(orders) => <OrderTable orders={orders} />}</Load></section>
    </>
  )
}

function OrderDetail() {
  const { number } = useParams()
  const state = useAsync(() => api.get(`/admin/orders/${number}`), [number])
  const [order, setOrder] = useState(null)
  const [msg, setMsg] = useState({})
  useEffect(() => setOrder(state.data), [state.data])

  const save = async (patch) => {
    setMsg({})
    try {
      setOrder(await api.patch(`/admin/orders/${number}`, patch))
      setMsg({ ok: 'Saved.' })
    } catch (err) {
      setMsg({ error: err.message })
    }
  }

  return (
    <Load state={state}>
      {() =>
        order && (
          <>
            <Link className="link" to="/admin/orders">All orders</Link>
            <h1>{order.number} <Badge status={order.status} /></h1>
            <div className="admin-grid">
              <section className="panel">
                <h2>Items</h2>
                <ul className="rows">
                  {order.items.map((i, n) => (
                    <li key={n}><span>{i.qty} x {i.name} {i.finish}, size {i.size}</span><span>{money(i.price * i.qty, order.currency)}</span></li>
                  ))}
                  {order.discount > 0 && <li><span>Discount ({order.promo})</span><span>-{money(order.discount, order.currency)}</span></li>}
                  <li><span>Shipping</span><span>{order.shipping ? money(order.shipping, order.currency) : 'Free'}</span></li>
                  <li><strong>Total</strong><strong>{money(order.total, order.currency)}</strong></li>
                </ul>
                <h2>Customer</h2>
                <address>
                  {order.name}<br />{order.email}{order.phone && <><br />{order.phone}</>}<br />
                  {order.address.line1}{order.address.line2 ? `, ${order.address.line2}` : ''}<br />
                  {order.address.city}{order.address.region ? `, ${order.address.region}` : ''} {order.address.postal}<br />{order.address.country}
                </address>
                {order.notes && <p className="field__help">Note: {order.notes}</p>}
              </section>
              <section className="panel">
                <h2>Fulfilment</h2>
                <div className="input">
                  <label htmlFor="o-status">Order status</label>
                  <select id="o-status" value={order.status} onChange={(e) => save({ status: e.target.value })}>
                    {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                  </select>
                  <small>Cancelling or refunding puts the items back in stock.</small>
                </div>
                <div className="input">
                  <label htmlFor="o-pay">Payment</label>
                  <select id="o-pay" value={order.paymentStatus} onChange={(e) => save({ paymentStatus: e.target.value })}>
                    <option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="refunded">Refunded</option>
                  </select>
                  <small>{order.paymentMethod === 'cod' ? 'Cash on delivery: mark paid once the courier settles.' : `Card. Reference: ${order.paymentRef || 'none'}`}</small>
                </div>
                <form className="input" onSubmit={(e) => { e.preventDefault(); save({ tracking: e.target.tracking.value }) }}>
                  <label htmlFor="o-track">Tracking number</label>
                  <input id="o-track" name="tracking" defaultValue={order.tracking} />
                  <button className="btn btn--ghost">Save tracking</button>
                </form>
                {msg.ok && <Notice kind="ok">{msg.ok}</Notice>}
                {msg.error && <Notice>{msg.error}</Notice>}
                <p className="field__help">Placed {dateTime(order.createdAt)}. Updated {dateTime(order.updatedAt)}.</p>
              </section>
            </div>
          </>
        )
      }
    </Load>
  )
}

/* ---------- products ---------- */

function Products() {
  const state = useAsync(() => api.get('/admin/products'), [])
  return (
    <>
      <div className="admin-title"><h1>Products</h1><Link className="btn" to="/admin/products/new">Add product</Link></div>
      <section className="panel">
        <Load state={state}>
          {(products) =>
            products.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Product</th><th>Category</th><th className="num">Price</th><th className="num">Stock</th><th>Visible</th></tr></thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td className="cell-product">{p.image && <img src={p.image} alt="" />}<Link to={`/admin/products/${p.id}`}>{p.name} {p.finish}</Link></td>
                        <td>{p.category}</td>
                        <td className="num">{money(p.price)}</td>
                        <td className="num">{p.sizes.reduce((n, s) => n + s.stock, 0)}</td>
                        <td>{p.active ? 'Yes' : 'Hidden'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty">No products yet. Add the first one.</p>
            )
          }
        </Load>
      </section>
    </>
  )
}

const BLANK = { name: '', finish: '', category: 'Running', description: '', price: '', compareAt: '', image: '', gallery: [], modelVariant: '', featured: false, active: true, sizes: ['6', '7', '8', '9', '10', '11', '12'].map((size) => ({ size, stock: 0 })) }

function ProductForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const isNew = id === 'new'
  const state = useAsync(() => (isNew ? Promise.resolve(null) : api.get('/admin/products').then((list) => list.find((p) => String(p.id) === id))), [id])
  const [form, setForm] = useState(BLANK)
  const [msg, setMsg] = useState({})

  useEffect(() => {
    if (state.data) setForm({ ...state.data, price: (state.data.price / 100).toString(), compareAt: state.data.compareAt ? (state.data.compareAt / 100).toString() : '' })
  }, [state.data])

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const upload = async (file, done) => {
    if (!file) return
    try {
      setMsg({ busy: true })
      done((await api.post('/admin/upload', { dataUrl: await shrink(file) })).url)
      setMsg({})
    } catch (err) {
      setMsg({ error: err.message })
    }
  }

  const save = async (e) => {
    e.preventDefault()
    setMsg({ busy: true })
    const body = { ...form, price: Math.round(Number(form.price) * 100), compareAt: form.compareAt ? Math.round(Number(form.compareAt) * 100) : null }
    try {
      const saved = isNew ? await api.post('/admin/products', body) : await api.put(`/admin/products/${id}`, body)
      setMsg({ ok: 'Saved.' })
      if (isNew) navigate(`/admin/products/${saved.id}`, { replace: true })
    } catch (err) {
      setMsg({ error: err.message })
    }
  }

  const remove = async () => {
    if (!window.confirm('Delete this product? Past orders keep their record of it.')) return
    await api.del(`/admin/products/${id}`)
    navigate('/admin/products')
  }

  if (!isNew && state.loading) return <Skeleton rows={5} />
  if (!isNew && !state.loading && !state.data) return <Notice>Product not found.</Notice>

  return (
    <form onSubmit={save}>
      <Link className="link" to="/admin/products">All products</Link>
      <div className="admin-title"><h1>{isNew ? 'New product' : `${form.name} ${form.finish}`}</h1><button className="btn" disabled={msg.busy}>{msg.busy ? 'Saving...' : 'Save'}</button></div>
      {msg.ok && <Notice kind="ok">{msg.ok}</Notice>}
      {msg.error && <Notice>{msg.error}</Notice>}
      <div className="admin-grid">
        <section className="panel form-grid">
          <div className="input"><label htmlFor="p-name">Name</label><input id="p-name" required value={form.name} onChange={(e) => set({ name: e.target.value })} /></div>
          <div className="input"><label htmlFor="p-finish">Finish / colour</label><input id="p-finish" value={form.finish} onChange={(e) => set({ finish: e.target.value })} /></div>
          <div className="input"><label htmlFor="p-cat">Category</label><input id="p-cat" value={form.category} onChange={(e) => set({ category: e.target.value })} /></div>
          <div className="input">
            <label htmlFor="p-variant">3D finish</label>
            <select id="p-variant" value={form.modelVariant} onChange={(e) => set({ modelVariant: e.target.value })}>
              <option value="">None (photos only)</option>
              {finishes.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            <small>Shows the live 3D viewer on the product page.</small>
          </div>
          <div className="input"><label htmlFor="p-price">Price</label><input id="p-price" type="number" min="0" step="0.01" required value={form.price} onChange={(e) => set({ price: e.target.value })} /></div>
          <div className="input"><label htmlFor="p-compare">Was price (optional)</label><input id="p-compare" type="number" min="0" step="0.01" value={form.compareAt} onChange={(e) => set({ compareAt: e.target.value })} /><small>Shows the product as on sale.</small></div>
          <div className="input input--full"><label htmlFor="p-desc">Description</label><textarea id="p-desc" rows="5" value={form.description} onChange={(e) => set({ description: e.target.value })} /></div>
          <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => set({ active: e.target.checked })} /> Visible in the shop</label>
          <label className="check"><input type="checkbox" checked={form.featured} onChange={(e) => set({ featured: e.target.checked })} /> Featured (listed first)</label>
        </section>

        <section className="panel">
          <h2>Photos</h2>
          <div className="input">
            <label htmlFor="p-image">Main photo</label>
            {form.image && <img className="preview" src={form.image} alt="" />}
            <input id="p-image" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => upload(e.target.files[0], (url) => set({ image: url }))} />
          </div>
          <div className="input">
            <label htmlFor="p-gallery">Gallery</label>
            <div className="gallery-edit">
              {form.gallery.map((g) => (
                <button key={g} type="button" title="Remove photo" onClick={() => set({ gallery: form.gallery.filter((x) => x !== g) })}><img src={g} alt="" /></button>
              ))}
            </div>
            <input id="p-gallery" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => upload(e.target.files[0], (url) => setForm((f) => ({ ...f, gallery: [...f.gallery, url] })))} />
            <small>Click a photo to remove it.</small>
          </div>

          <h2>Sizes and stock</h2>
          <div className="stock-edit">
            {form.sizes.map((s, i) => (
              <div key={i} className="stock-row">
                <input aria-label="Size" value={s.size} onChange={(e) => set({ sizes: form.sizes.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)) })} />
                <input aria-label={`Stock for size ${s.size}`} type="number" min="0" value={s.stock} onChange={(e) => set({ sizes: form.sizes.map((x, j) => (j === i ? { ...x, stock: e.target.value } : x)) })} />
                <button type="button" className="link" onClick={() => set({ sizes: form.sizes.filter((_, j) => j !== i) })}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn btn--ghost" onClick={() => set({ sizes: [...form.sizes, { size: '', stock: 0 }] })}>Add size</button>
          </div>
        </section>
      </div>
      {!isNew && <button type="button" className="link link--danger" onClick={remove}>Delete product</button>}
    </form>
  )
}

/* ---------- customers, messages, settings ---------- */

function Customers() {
  const state = useAsync(() => api.get('/admin/customers'), [])
  return (
    <>
      <h1>Customers</h1>
      <section className="panel">
        <Load state={state}>
          {(rows) =>
            rows.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Customer</th><th>Phone</th><th className="num">Orders</th><th className="num">Spent</th><th>Last order</th></tr></thead>
                  <tbody>
                    {rows.map((c) => (
                      <tr key={c.email}><td>{c.name}<small>{c.email}</small></td><td>{c.phone || 'Not given'}</td><td className="num">{c.orders}</td><td className="num">{money(c.spent)}</td><td>{dateTime(c.lastOrder)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty">Customers appear here after their first order.</p>
            )
          }
        </Load>
      </section>
    </>
  )
}

function Messages() {
  const state = useAsync(() => api.get('/admin/messages'), [])
  const subs = useAsync(() => api.get('/admin/subscribers'), [])
  const act = async (fn) => {
    await fn()
    state.reload()
  }
  return (
    <>
      <h1>Inbox</h1>
      <section className="panel">
        <Load state={state}>
          {(rows) =>
            rows.length ? (
              <ul className="inbox">
                {rows.map((m) => (
                  <li key={m.id} className={m.is_read ? '' : 'is-unread'}>
                    <header><strong>{m.subject || 'No subject'}</strong><span>{dateTime(m.created_at)}</span></header>
                    <p className="inbox__from">{m.name}, <a href={`mailto:${m.email}`}>{m.email}</a></p>
                    <p>{m.body}</p>
                    <div>
                      <button type="button" className="link" onClick={() => act(() => api.patch(`/admin/messages/${m.id}`, { read: !m.is_read }))}>{m.is_read ? 'Mark unread' : 'Mark read'}</button>
                      <button type="button" className="link link--danger" onClick={() => act(() => api.del(`/admin/messages/${m.id}`))}>Delete</button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">No messages yet. Contact form submissions land here.</p>
            )
          }
        </Load>
      </section>
      <section className="panel">
        <h2>Newsletter subscribers</h2>
        <Load state={subs}>
          {(rows) => (rows.length ? <ul className="rows">{rows.map((s) => <li key={s.email}><span>{s.email}</span><span>{dateTime(s.created_at)}</span></li>)}</ul> : <p className="empty">Nobody has subscribed yet.</p>)}
        </Load>
      </section>
    </>
  )
}

// Reviews wait here until someone approves them. Nothing is published automatically.
function ReviewsAdmin() {
  const state = useAsync(() => api.get('/admin/reviews'), [])
  const act = async (fn) => {
    await fn()
    state.reload()
  }
  return (
    <>
      <h1>Reviews</h1>
      <section className="panel">
        <Load state={state}>
          {(rows) =>
            rows.length ? (
              <ul className="inbox">
                {rows.map((r) => (
                  <li key={r.id} className={r.status === 'pending' ? 'is-unread' : ''}>
                    <header>
                      <strong>{r.rating} / 5 {r.title && `· ${r.title}`}</strong>
                      <span>{dateTime(r.createdAt)}</span>
                    </header>
                    <p className="inbox__from">
                      {r.name}{r.email && <>, <a href={`mailto:${r.email}`}>{r.email}</a></>} on <Link to={`/product/${r.slug}`}>{r.product} {r.finish}</Link>
                      {r.verified && ' (verified buyer)'}
                    </p>
                    <p>{r.body}</p>
                    <div>
                      <span className={`badge badge--${r.status === 'approved' ? 'delivered' : 'pending'}`}>{r.status === 'approved' ? 'Published' : 'Waiting'}</span>
                      <button type="button" className="link" onClick={() => act(() => api.patch(`/admin/reviews/${r.id}`, { status: r.status === 'approved' ? 'pending' : 'approved' }))}>{r.status === 'approved' ? 'Unpublish' : 'Approve'}</button>
                      <button type="button" className="link link--danger" onClick={() => act(() => api.del(`/admin/reviews/${r.id}`))}>Delete</button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">No reviews yet. When a shopper writes one on a product page it lands here for approval.</p>
            )
          }
        </Load>
      </section>
    </>
  )
}

const NEW_PROMO = { code: '', kind: 'percent', amount: '', minSubtotal: '', maxUses: '', expiresAt: '' }

function Promos() {
  const state = useAsync(() => api.get('/admin/promos'), [])
  const [form, setForm] = useState(NEW_PROMO)
  const [msg, setMsg] = useState({})
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  const save = async (e) => {
    e.preventDefault()
    try {
      await api.post('/admin/promos', {
        ...form,
        // money fields are typed in whole currency units
        amount: form.kind === 'fixed' ? Math.round(Number(form.amount) * 100) : Number(form.amount),
        minSubtotal: Math.round(Number(form.minSubtotal || 0) * 100),
      })
      setForm(NEW_PROMO)
      setMsg({ ok: 'Code saved.' })
      state.reload()
    } catch (err) {
      setMsg({ error: err.message })
    }
  }
  const act = async (fn) => {
    await fn()
    state.reload()
  }
  return (
    <>
      <h1>Promo codes</h1>
      <form className="panel form-grid" onSubmit={save}>
        <div className="input"><label htmlFor="p-code">Code</label><input id="p-code" required value={form.code} onChange={set('code')} placeholder="WELCOME10" style={{ textTransform: 'uppercase' }} /></div>
        <div className="input"><label htmlFor="p-kind">Type</label><select id="p-kind" value={form.kind} onChange={set('kind')}><option value="percent">Percent off</option><option value="fixed">Fixed amount off</option></select></div>
        <div className="input"><label htmlFor="p-amount">{form.kind === 'percent' ? 'Percent' : 'Amount'}</label><input id="p-amount" type="number" required min="0.01" step="0.01" value={form.amount} onChange={set('amount')} /></div>
        <div className="input"><label htmlFor="p-min">Minimum bag value (optional)</label><input id="p-min" type="number" min="0" step="0.01" value={form.minSubtotal} onChange={set('minSubtotal')} /></div>
        <div className="input"><label htmlFor="p-max">Times it can be used (optional)</label><input id="p-max" type="number" min="1" step="1" value={form.maxUses} onChange={set('maxUses')} /></div>
        <div className="input"><label htmlFor="p-exp">Last day it works (optional)</label><input id="p-exp" type="date" value={form.expiresAt} onChange={set('expiresAt')} /></div>
        <div className="input input--full"><button className="btn">Save code</button></div>
        {msg.ok && <Notice kind="ok">{msg.ok}</Notice>}
        {msg.error && <Notice>{msg.error}</Notice>}
      </form>
      <section className="panel">
        <Load state={state}>
          {(rows) =>
            rows.length ? (
              <ul className="rows">
                {rows.map((p) => (
                  <li key={p.code}>
                    <span>
                      <strong>{p.code}</strong> {p.kind === 'percent' ? `${p.amount}% off` : `${money(p.amount)} off`}
                      {p.minSubtotal > 0 && `, bags over ${money(p.minSubtotal)}`}
                      {p.expiresAt && `, until ${p.expiresAt}`}
                    </span>
                    <span>
                      used {p.used}{p.maxUses ? ` of ${p.maxUses}` : ''}{' '}
                      <button type="button" className="link" onClick={() => act(() => api.post('/admin/promos', { ...p, active: !p.active }))}>{p.active ? 'Pause' : 'Switch on'}</button>{' '}
                      <button type="button" className="link link--danger" onClick={() => act(() => api.del(`/admin/promos/${encodeURIComponent(p.code)}`))}>Delete</button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">No codes yet. Create one above and shoppers can enter it in their bag.</p>
            )
          }
        </Load>
      </section>
    </>
  )
}

function Settings() {
  const state = useAsync(() => api.get('/admin/settings'), [])
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState({})
  useEffect(() => {
    if (state.data)
      setForm({
        flat: (state.data.shipping_flat_cents / 100).toString(),
        free: (state.data.free_shipping_over_cents / 100).toString(),
        notice: state.data.store_notice,
        address: state.data.store_address || '',
        hours: state.data.store_hours || '',
        phone: state.data.store_phone || '',
        map: state.data.store_map_url || '',
      })
  }, [state.data])
  const save = async (e) => {
    e.preventDefault()
    try {
      await api.put('/admin/settings', {
        shipping_flat_cents: Number(form.flat) * 100,
        free_shipping_over_cents: Number(form.free) * 100,
        store_notice: form.notice,
        store_address: form.address,
        store_hours: form.hours,
        store_phone: form.phone,
        store_map_url: form.map,
      })
      setMsg({ ok: 'Saved.' })
    } catch (err) {
      setMsg({ error: err.message })
    }
  }
  return (
    <>
      <h1>Settings</h1>
      <Load state={state}>
        {() =>
          form && (
            <form className="panel form-grid" onSubmit={save}>
              <div className="input"><label htmlFor="s-flat">Flat shipping rate</label><input id="s-flat" type="number" min="0" step="0.01" value={form.flat} onChange={(e) => setForm({ ...form, flat: e.target.value })} /></div>
              <div className="input"><label htmlFor="s-free">Free shipping over</label><input id="s-free" type="number" min="0" step="0.01" value={form.free} onChange={(e) => setForm({ ...form, free: e.target.value })} /></div>
              <div className="input input--full"><label htmlFor="s-notice">Banner at the top of the shop</label><input id="s-notice" value={form.notice} onChange={(e) => setForm({ ...form, notice: e.target.value })} /><small>Leave empty to hide the banner.</small></div>
              <div className="input input--full"><label htmlFor="s-address">Store address</label><input id="s-address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /><small>Shown on the Stores page and the home page. Leave empty if you only sell online.</small></div>
              <div className="input"><label htmlFor="s-hours">Opening hours</label><input id="s-hours" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} placeholder="Mon to Sat, 10am to 9pm" /></div>
              <div className="input"><label htmlFor="s-phone">Store phone</label><input id="s-phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div className="input input--full"><label htmlFor="s-map">Map link</label><input id="s-map" type="url" value={form.map} onChange={(e) => setForm({ ...form, map: e.target.value })} placeholder="https://maps.google.com/..." /><small>Used for the Get directions button.</small></div>
              <div className="input input--full"><button className="btn">Save settings</button></div>
              {msg.ok && <Notice kind="ok">{msg.ok}</Notice>}
              {msg.error && <Notice>{msg.error}</Notice>}
              <p className="field__help input--full">Payment keys, the admin password and the currency are set in the .env file on the server, not here.</p>
            </form>
          )
        }
      </Load>
    </>
  )
}

export default function Admin() {
  const me = useAsync(() => api.get('/admin/me'), [])
  if (me.loading) return <main className="admin-login"><Skeleton rows={3} /></main>
  if (!me.data?.signedIn) return <Login onDone={me.reload} ready={me.data?.ready !== false} />

  const logout = async () => {
    await api.post('/admin/logout')
    me.reload()
  }

  return (
    <div className="admin">
      <aside className="admin__side">
        <span className="nav__logo">{brand.wordmark}</span>
        <nav aria-label="Admin">
          <NavLink to="/admin" end>Dashboard</NavLink>
          <NavLink to="/admin/orders">Orders</NavLink>
          <NavLink to="/admin/products">Products</NavLink>
          <NavLink to="/admin/customers">Customers</NavLink>
          <NavLink to="/admin/reviews">Reviews</NavLink>
          <NavLink to="/admin/promos">Promo codes</NavLink>
          <NavLink to="/admin/inbox">Inbox</NavLink>
          <NavLink to="/admin/settings">Settings</NavLink>
        </nav>
        <div className="admin__foot">
          <Link className="link" to="/shop">View store</Link>
          <button type="button" className="link" onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main className="admin__main">
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/:number" element={<OrderDetail />} />
          <Route path="products" element={<Products />} />
          <Route path="products/:id" element={<ProductForm />} />
          <Route path="customers" element={<Customers />} />
          <Route path="reviews" element={<ReviewsAdmin />} />
          <Route path="promos" element={<Promos />} />
          <Route path="inbox" element={<Messages />} />
          <Route path="settings" element={<Settings />} />
        </Routes>
      </main>
    </div>
  )
}
