import { useEffect, useState } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { api, money } from '../shop/api'
import { cartSubtotal, useCart } from '../shop/cart'
import { Notice } from '../shop/Layout'
import { Summary, totals } from './Cart'

const FIELDS = [
  ['email', 'Email', 'email', 'email', true],
  ['name', 'Full name', 'text', 'name', true],
  ['phone', 'Phone', 'tel', 'tel', false],
  ['line1', 'Address', 'text', 'address-line1', true],
  ['line2', 'Apartment, suite (optional)', 'text', 'address-line2', false],
  ['city', 'City', 'text', 'address-level2', true],
  ['region', 'State / province', 'text', 'address-level1', false],
  ['postal', 'Postal code', 'text', 'postal-code', true],
  ['country', 'Country', 'text', 'country-name', true],
]

export default function Checkout() {
  const config = useOutletContext()
  const navigate = useNavigate()
  const { items, clear } = useCart()
  const subtotal = useCart(cartSubtotal)
  const promo = useCart((s) => s.promo)
  const [form, setForm] = useState(() => JSON.parse(sessionStorage.getItem('veloce-checkout') || '{}'))
  const [method, setMethod] = useState('')
  const [state, setState] = useState({})

  useEffect(() => {
    if (config && !method) setMethod(config.methods[0]?.id || '')
  }, [config, method])
  useEffect(() => sessionStorage.setItem('veloce-checkout', JSON.stringify(form)), [form])

  if (!items.length && !state.busy)
    return (
      <section className="page page--narrow">
        <header className="page__head"><h1>Checkout</h1></header>
        <div className="empty">
          <p>There is nothing to check out yet.</p>
          <Link className="btn" to="/shop">Shop all shoes</Link>
        </div>
      </section>
    )

  const submit = async (e) => {
    e.preventDefault()
    setState({ busy: true })
    try {
      const res = await api.post('/checkout', {
        method,
        customer: form,
        items: items.map((i) => ({ productId: i.productId, size: i.size, qty: i.qty })),
        promo: promo?.code,
      })
      clear()
      if (res.redirectUrl) window.location.assign(res.redirectUrl)
      else navigate(`/order/${res.number}?token=${res.token}`)
    } catch (err) {
      setState({ error: err.message })
    }
  }

  const t = totals(subtotal, config, promo?.discount)
  const chosen = config?.methods.find((m) => m.id === method)

  return (
    <section className="page">
      <header className="page__head"><h1>Checkout</h1></header>
      <form className="split" onSubmit={submit}>
        <div className="checkout">
          <fieldset>
            <legend>Delivery details</legend>
            <div className="form-grid">
              {FIELDS.map(([key, label, type, auto, required]) => (
                <div key={key} className={`input${['email', 'name', 'line1', 'line2'].includes(key) ? ' input--full' : ''}`}>
                  <label htmlFor={`f-${key}`}>{label}</label>
                  <input id={`f-${key}`} type={type} autoComplete={auto} required={required} value={form[key] || ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
                </div>
              ))}
              <div className="input input--full">
                <label htmlFor="f-notes">Delivery notes (optional)</label>
                <textarea id="f-notes" rows="2" value={form.notes || ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend>Payment</legend>
            {!config ? (
              <p className="field__help">Loading payment options...</p>
            ) : config.methods.length ? (
              <div className="methods">
                {config.methods.map((m) => (
                  <label key={m.id} className="method">
                    <input type="radio" name="method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} />
                    <span>
                      <strong>{m.label}</strong>
                      <small>{m.id === 'cod' ? 'Pay the courier when your order arrives.' : m.test ? 'Test mode: no real payment is taken.' : 'You will be taken to a secure payment page.'}</small>
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <Notice>No payment methods are switched on yet.</Notice>
            )}
          </fieldset>
          {state.error && <Notice>{state.error}</Notice>}
        </div>

        <Summary config={config}>
          <ul className="mini">
            {items.map((i) => (
              <li key={i.key}>
                <span>{i.qty} x {i.name} {i.finish}, size {i.size}</span>
                <span>{money(i.price * i.qty)}</span>
              </li>
            ))}
          </ul>
          <button className="btn btn--wide" disabled={state.busy || !method}>
            {state.busy ? 'Placing order...' : chosen?.id === 'cod' ? `Place order, ${money(t.total)}` : `Pay ${money(t.total)}`}
          </button>
          <Link className="link" to="/cart">Back to bag</Link>
        </Summary>
      </form>
    </section>
  )
}
