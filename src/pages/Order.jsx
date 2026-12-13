import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, dateTime, money, STATUS_LABEL } from '../shop/api'
import { Notice, Skeleton } from '../shop/Layout'
import { useAsync } from '../shop/useAsync'

const STEPS = ['processing', 'shipped', 'delivered']

export function OrderView({ order }) {
  const a = order.address
  const stepIndex = STEPS.indexOf(order.status)
  return (
    <div className="order">
      {stepIndex >= 0 && (
        <ol className="steps" aria-label="Order progress">
          {STEPS.map((s, i) => (
            <li key={s} className={i <= stepIndex ? 'is-done' : ''} aria-current={i === stepIndex ? 'step' : undefined}>
              {STATUS_LABEL[s]}
            </li>
          ))}
        </ol>
      )}
      <div className="order__grid">
        <div>
          <h2>Items</h2>
          <ul className="lines lines--compact">
            {order.items.map((i, n) => (
              <li key={n} className="line">
                <span className="line__img"><img src={i.image} alt="" /></span>
                <div className="line__body">
                  <strong>{i.name}</strong> {i.finish}
                  <p>Size {i.size}, qty {i.qty}</p>
                </div>
                <p className="line__price">{money(i.price * i.qty, order.currency)}</p>
              </li>
            ))}
          </ul>
        </div>
        <aside className="summary">
          <h2>Details</h2>
          <dl>
            <div><dt>Status</dt><dd>{STATUS_LABEL[order.status]}</dd></div>
            <div><dt>Payment</dt><dd>{order.paymentMethod === 'cod' ? 'Cash on delivery' : order.paymentStatus === 'paid' ? 'Paid by card' : order.paymentStatus === 'refunded' ? 'Refunded' : 'Card, not paid'}</dd></div>
            <div><dt>Placed</dt><dd>{dateTime(order.createdAt)}</dd></div>
            {order.tracking && <div><dt>Tracking</dt><dd>{order.tracking}</dd></div>}
            <div><dt>Subtotal</dt><dd>{money(order.subtotal, order.currency)}</dd></div>
            {order.discount > 0 && <div><dt>Discount ({order.promo})</dt><dd>-{money(order.discount, order.currency)}</dd></div>}
            <div><dt>Shipping</dt><dd>{order.shipping ? money(order.shipping, order.currency) : 'Free'}</dd></div>
            <div className="summary__total"><dt>Total</dt><dd>{money(order.total, order.currency)}</dd></div>
          </dl>
          <h3>Delivering to</h3>
          <address>
            {order.name}<br />
            {a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />
            {a.city}{a.region ? `, ${a.region}` : ''} {a.postal}<br />
            {a.country}
          </address>
        </aside>
      </div>
    </div>
  )
}

// Landing page after checkout. Coming back from the payment page, it asks the server to
// confirm the payment with the provider before showing the result.
export default function Order() {
  const { number } = useParams()
  const [q] = useSearchParams()
  const token = q.get('token') || ''
  const { data: order, error, loading } = useAsync(
    () => api.post(`/orders/${number}/confirm`, { token, session_id: q.get('session_id') || undefined, cancelled: q.get('cancelled') ? true : undefined, demo: q.get('demo') || undefined }),
    [number, token],
  )

  if (loading) return <section className="page page--narrow"><Skeleton rows={4} /></section>
  if (error) return <section className="page page--narrow"><Notice>{error.message}</Notice><Link className="btn" to="/track">Track an order</Link></section>

  const failed = order.status === 'cancelled'
  const unpaid = order.paymentMethod === 'card' && order.paymentStatus !== 'paid' && !failed
  return (
    <section className="page">
      <header className="page__head">
        <h1>{failed ? 'Order cancelled' : unpaid ? 'Payment not completed' : 'Thank you.'}</h1>
        <p>
          {failed
            ? 'Nothing was charged and the shoes are back on the shelf.'
            : unpaid
              ? 'We have not received payment for this order yet. If you just paid, refresh in a moment.'
              : `Order ${order.number} is confirmed. A summary is below, and you can check on it any time from Track order.`}
        </p>
      </header>
      {failed ? <Link className="btn" to="/shop">Back to the shop</Link> : <OrderView order={order} />}
    </section>
  )
}

export function Track() {
  const [form, setForm] = useState({ number: '', email: '' })
  const [state, setState] = useState({})
  const submit = async (e) => {
    e.preventDefault()
    setState({ busy: true })
    try {
      setState({ order: await api.post('/track', form) })
    } catch (err) {
      setState({ error: err.message })
    }
  }
  return (
    <section className="page page--narrow">
      <header className="page__head">
        <h1>Track order</h1>
        <p>Enter the order number from your confirmation and the email you used.</p>
      </header>
      <form className="form-grid" onSubmit={submit}>
        <div className="input">
          <label htmlFor="t-number">Order number</label>
          <input id="t-number" required value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} placeholder="VL-XXXXXXXXX" />
        </div>
        <div className="input">
          <label htmlFor="t-email">Email</label>
          <input id="t-email" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="input input--full"><button className="btn" disabled={state.busy}>{state.busy ? 'Looking...' : 'Find order'}</button></div>
      </form>
      {state.error && <Notice>{state.error}</Notice>}
      {state.order && (
        <div className="track-result">
          <h2>Order {state.order.number}</h2>
          <OrderView order={state.order} />
        </div>
      )}
    </section>
  )
}

// Stand-in payment page used only while no real gateway keys are configured.
export function TestPay() {
  const { number } = useParams()
  const [q] = useSearchParams()
  const token = q.get('token') || ''
  return (
    <section className="page page--narrow">
      <header className="page__head">
        <h1>Test payment</h1>
        <p>No payment gateway keys are set, so this page stands in for the real card form. No money moves.</p>
      </header>
      <div className="added">
        <Link className="btn" to={`/order/${number}?token=${token}&demo=approve`}>Approve test payment</Link>
        <Link className="btn btn--ghost" to={`/order/${number}?token=${token}&cancelled=1`}>Cancel</Link>
      </div>
    </section>
  )
}
