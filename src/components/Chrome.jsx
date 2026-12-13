import { useEffect, useState } from 'react'
import { brand, hero, nav } from '../content'
import { PHASE, STATIONS } from '../sequence'
import { COLORWAYS, useSite } from '../store'
import { scrollToOffset } from '../scrolling'
import { cartCount, useCart } from '../shop/cart'

// Fixed page chrome that sits outside the canvas: navigation and the loading curtain.

export function Nav() {
  const count = useCart(cartCount)
  const navigate = useSite((s) => s.navigate)
  const beyond = useSite((s) => s.beyond)
  return (
    <header className={`nav${beyond ? ' nav--solid' : ''}`}>
      <button
        type="button"
        className="nav__logo"
        onClick={() => scrollToOffset(0)}
        aria-label={`${brand.name}, back to the store`}
      >
        {brand.wordmark}
      </button>
      <nav className="nav__links" aria-label="Primary">
        <button type="button" onClick={() => navigate('/shop')}>
          {nav.shop}
        </button>
        <button type="button" onClick={() => scrollToOffset(STATIONS[0].center)}>
          {nav.anatomy}
        </button>
        <button type="button" onClick={() => scrollToOffset(PHASE.colorway)}>
          {nav.colorways}
        </button>
        <button
          type="button"
          className="nav__bag"
          onClick={() => navigate('/cart')}
          aria-label={`${nav.bag}, ${count} ${count === 1 ? 'item' : 'items'}`}
        >
          {nav.bag} <span aria-hidden="true">{count}</span>
        </button>
      </nav>
    </header>
  )
}

export function Loader() {
  const ready = useSite((s) => s.ready)
  const [gone, setGone] = useState(false)

  useEffect(() => {
    if (!ready) return
    const id = setTimeout(() => setGone(true), 900)
    return () => clearTimeout(id)
  }, [ready])

  if (gone) return null
  return (
    <div className={`loader${ready ? ' is-done' : ''}`} role="status" aria-live="polite">
      <span className="loader__mark">{brand.wordmark}</span>
      <span className="loader__bar" aria-hidden="true" />
      <span className="sr-only">{ready ? 'Store ready' : 'Opening the store'}</span>
    </div>
  )
}

// Shown when WebGL is unavailable or the scene fails: the same story, told flat.
export function Fallback() {
  return (
    <main className="flat">
      <header className="flat__head">
        <span className="nav__logo">{brand.wordmark}</span>
        <a className="btn" href="/shop">
          {nav.shop}
        </a>
      </header>
      <section className="flat__hero">
        <h1>{hero.title}</h1>
        <p>{hero.body}</p>
        <p className="flat__note">
          The 3D store needs WebGL, which this browser has switched off. Here is the short version.
        </p>
      </section>
      <section className="flat__grid" aria-label="Inside the shoe">
        {STATIONS.map((st) => (
          <article key={st.id}>
            <h2>{st.title}</h2>
            <p>{st.body}</p>
          </article>
        ))}
        <article>
          <h2>Finishes</h2>
          <p>{COLORWAYS.map((c) => c.name).join(', ')}.</p>
        </article>
      </section>
      <footer className="footer footer--flat">
        <span className="footer__mark">{brand.wordmark}</span>
        <p>{brand.legal}</p>
      </footer>
    </main>
  )
}
