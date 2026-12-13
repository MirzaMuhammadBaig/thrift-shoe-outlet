import { Link, useOutletContext } from 'react-router-dom'
import { money } from '../shop/api'
import { cartSubtotal, useCart } from '../shop/cart'
import { PromoBox } from '../shop/extras'

export function totals(subtotal, config, discount = 0) {
  const after = Math.max(0, subtotal - discount)
  const shipping = !config || subtotal === 0 ? 0 : after >= config.freeShippingOver ? 0 : config.shippingFlat
  return { subtotal, discount, shipping, total: after + shipping }
}

export function Summary({ config, children }) {
  const subtotal = useCart(cartSubtotal)
  const promo = useCart((s) => s.promo)
  const t = totals(subtotal, config, promo?.discount)
  const toFree = config ? config.freeShippingOver - (subtotal - t.discount) : 0
  return (
    <aside className="summary" aria-label="Order summary">
      <h2>Summary</h2>
      <dl>
        <div><dt>Subtotal</dt><dd>{money(t.subtotal)}</dd></div>
        {t.discount > 0 && <div><dt>Discount</dt><dd>-{money(t.discount)}</dd></div>}
        <div><dt>Shipping</dt><dd>{t.shipping ? money(t.shipping) : 'Free'}</dd></div>
        <div className="summary__total"><dt>Total</dt><dd>{money(t.total)}</dd></div>
      </dl>
      {toFree > 0 && subtotal > 0 && <p className="summary__hint">Add {money(toFree)} more for free shipping.</p>}
      {subtotal > 0 && <PromoBox />}
      {children}
    </aside>
  )
}

export default function Cart() {
  const config = useOutletContext()
  const { items, setQty, remove } = useCart()

  if (!items.length)
    return (
      <section className="page page--narrow">
        <header className="page__head"><h1>Your bag</h1></header>
        <div className="empty">
          <p>Your bag is empty. The shoes are this way.</p>
          <Link className="btn" to="/shop">Shop all shoes</Link>
        </div>
      </section>
    )

  return (
    <section className="page">
      <header className="page__head"><h1>Your bag</h1></header>
      <div className="split">
        <ul className="lines">
          {items.map((i) => (
            <li key={i.key} className="line">
              <Link to={`/product/${i.slug}`} className="line__img"><img src={i.image} alt="" /></Link>
              <div className="line__body">
                <Link to={`/product/${i.slug}`}><strong>{i.name}</strong> {i.finish}</Link>
                <p>Size {i.size}</p>
                <div className="qty">
                  <button type="button" onClick={() => setQty(i.key, i.qty - 1)} disabled={i.qty <= 1} aria-label="Decrease quantity">-</button>
                  <span aria-live="polite">{i.qty}</span>
                  <button type="button" onClick={() => setQty(i.key, i.qty + 1)} disabled={i.qty >= 10} aria-label="Increase quantity">+</button>
                  <button type="button" className="link" onClick={() => remove(i.key)}>Remove</button>
                </div>
              </div>
              <p className="line__price">{money(i.price * i.qty)}</p>
            </li>
          ))}
        </ul>
        <Summary config={config}>
          <Link className="btn btn--wide" to="/checkout">Checkout</Link>
          <Link className="link" to="/shop">Keep shopping</Link>
        </Summary>
      </div>
    </section>
  )
}
