import { useEffect, useState } from 'react'
import { Star } from '@phosphor-icons/react'
import { brand, hero } from '../content'
import { useSite } from '../store'
import { api, money, setCurrency } from '../shop/api'

// Everything on the home page after the 3D journey: ordinary content on a solid ground.
// It renders in the scroll layer's own React root, which has no router, so links navigate
// through the store.

function A({ to, children, ...rest }) {
  return (
    <a
      href={to}
      onClick={(e) => {
        e.preventDefault()
        useSite.getState().navigate(to)
      }}
      {...rest}
    >
      {children}
    </a>
  )
}

export function Stars({ value, size = 16 }) {
  const rounded = Math.round(value)
  return (
    <span className="stars" role="img" aria-label={`${value.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} weight={n <= rounded ? 'fill' : 'regular'} aria-hidden="true" />
      ))}
    </span>
  )
}

function Collection({ products }) {
  return (
    <section className="hm-block" aria-labelledby="hm-collection">
      <div className="hm-head">
        <h2 id="hm-collection">Take a pair home.</h2>
        <A to="/shop" className="btn btn--ghost">
          {hero.cta}
        </A>
      </div>
      <ul className="hm-rail">
        {(products || Array.from({ length: 4 })).map((p, i) =>
          p ? (
            <li key={p.id}>
              <A to={`/product/${p.slug}`} className="hm-card">
                <span className="hm-card__media">
                  <img src={p.image} alt={`${p.name} in ${p.finish}`} loading="lazy" width="800" height="600" />
                </span>
                <span className="hm-card__meta">
                  <span>
                    <strong>{p.name}</strong>
                    <em>{p.finish}</em>
                  </span>
                  <span>{money(p.price)}</span>
                </span>
              </A>
            </li>
          ) : (
            <li key={i} className="hm-card hm-card--ghost" aria-hidden="true">
              <span className="hm-card__media" />
            </li>
          ),
        )}
      </ul>
    </section>
  )
}

function Visit({ store }) {
  const lines = [store?.address, store?.hours].filter(Boolean)
  return (
    <section className="hm-block hm-visit" aria-labelledby="hm-visit">
      <div>
        <h2 id="hm-visit">Try them on at the outlet.</h2>
        <p>
          {lines.length
            ? lines.join('. ')
            : 'Walk in, sit down and try a pair. Someone on the floor will bring your size and check the fit with you.'}
        </p>
        <A to="/stores" className="link">
          Store details
        </A>
      </div>
      <dl className="hm-facts">
        <div>
          <dt>Delivery</dt>
          <dd>Ships in 1 to 2 working days.</dd>
        </div>
        <div>
          <dt>Returns</dt>
          <dd>Free within 30 days, worn indoors or not at all.</dd>
        </div>
        <div>
          <dt>Payment</dt>
          <dd>Card, or cash when the courier arrives.</dd>
        </div>
      </dl>
    </section>
  )
}

function Reviews({ reviews }) {
  if (!reviews?.length) return null
  return (
    <section className="hm-block" aria-labelledby="hm-reviews">
      <h2 id="hm-reviews">What buyers say.</h2>
      <ul className="hm-quotes">
        {reviews.slice(0, 3).map((r) => (
          <li key={r.id}>
            <Stars value={r.rating} />
            <blockquote>{r.body}</blockquote>
            <p>
              <strong>{r.name}</strong>
              <A to={`/product/${r.slug}`}>
                {r.product} {r.finish}
              </A>
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Subscribe() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState({})
  const submit = async (e) => {
    e.preventDefault()
    setState({ busy: true })
    try {
      await api.post('/subscribe', { email })
      setState({ done: true })
    } catch (err) {
      setState({ error: err.message })
    }
  }
  if (state.done) return <p className="hm-sub__done">You are on the list. First look at every drop.</p>
  return (
    <form className="hm-sub" onSubmit={submit}>
      <label htmlFor="hm-email">Get early access to new drops</label>
      <div>
        <input id="hm-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <button className="btn" disabled={state.busy}>
          Join
        </button>
      </div>
      {state.error && (
        <p className="hm-sub__error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  )
}

export function HomeMore({ ref }) {
  const [data, setData] = useState({})

  useEffect(() => {
    let live = true
    Promise.allSettled([api.get('/products'), api.get('/reviews'), api.get('/config')]).then(([products, reviews, config]) => {
      if (!live) return
      if (config.value) setCurrency(config.value.currency)
      setData({ products: products.value || [], reviews: reviews.value || [], store: config.value?.store })
    })
    return () => {
      live = false
    }
  }, [])

  return (
    <div ref={ref} className="hm">
      <Collection products={data.products} />
      <Visit store={data.store} />
      <Reviews reviews={data.reviews} />
      <footer className="hm-foot">
        <div className="hm-foot__top">
          <div>
            <span className="footer__mark">{brand.wordmark}</span>
            <p>Running shoes, made light. Designed around one idea: you should forget you are wearing them.</p>
          </div>
          <nav aria-label="Shop">
            <A to="/shop">All shoes</A>
            <A to="/saved">Saved</A>
            <A to="/track">Track an order</A>
            <A to="/help">Shipping and returns</A>
          </nav>
          <nav aria-label="Company">
            <A to="/about">About</A>
            <A to="/stores">Stores</A>
            <A to="/contact">Contact</A>
            <A to="/privacy">Privacy</A>
            <A to="/terms">Terms</A>
          </nav>
          <Subscribe />
        </div>
        <p className="hm-foot__legal">{brand.legal}</p>
      </footer>
    </div>
  )
}
