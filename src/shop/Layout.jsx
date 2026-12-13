import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { brand } from '../content'
import { api, setCurrency } from './api'
import { cartCount, useCart, useSaved } from './cart'
import { useAsync } from './useAsync'

export function Notice({ kind = 'error', children }) {
  return (
    <p className={`notice notice--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </p>
  )
}

export function Skeleton({ rows = 3 }) {
  return (
    <div className="skeleton" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} style={{ width: `${90 - i * 14}%` }} />
      ))}
    </div>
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
  if (state.done) return <p className="footer-note">You are on the list. First look at every drop.</p>
  return (
    <form className="subscribe" onSubmit={submit}>
      <label htmlFor="sub-email">Get early access to new drops</label>
      <div className="subscribe__row">
        <input id="sub-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <button className="btn" disabled={state.busy}>
          Join
        </button>
      </div>
      {state.error && <Notice>{state.error}</Notice>}
    </form>
  )
}

// Shell for every page except the 3D home experience.
export default function Layout() {
  const count = useCart(cartCount)
  const saved = useSaved((s) => s.items.length)
  const { pathname } = useLocation()
  const config = useAsync(() => api.get('/config'), [])
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (config.data) setCurrency(config.data.currency)
  }, [config.data])
  useEffect(() => {
    window.scrollTo(0, 0)
    setOpen(false)
  }, [pathname])

  return (
    <div className="site">
      {config.data?.notice && <p className="site__notice">{config.data.notice}</p>}
      <header className="site__head">
        <Link to="/" className="nav__logo" aria-label={`${brand.name} home`}>
          {brand.wordmark}
        </Link>
        <button type="button" className="site__menu" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen(!open)}>
          Menu
        </button>
        <nav id="site-nav" className={`site__nav${open ? ' is-open' : ''}`} aria-label="Primary">
          <NavLink to="/shop">Shop</NavLink>
          <NavLink to="/stores">Stores</NavLink>
          <NavLink to="/about">About</NavLink>
          <NavLink to="/track">Track order</NavLink>
          <NavLink to="/saved">Saved{saved > 0 ? ` (${saved})` : ''}</NavLink>
        </nav>
        <Link to="/cart" className="nav__bag" aria-label={`Bag, ${count} ${count === 1 ? 'item' : 'items'}`}>
          Bag <span aria-hidden="true">{count}</span>
        </Link>
      </header>

      <main className="site__main">
        <Outlet context={config.data} />
      </main>

      <footer className="site__foot">
        <div className="site__foot-grid">
          <div>
            <span className="footer__mark">{brand.wordmark}</span>
            <p className="footer-note">Running shoes, made light. Designed around one idea: you should forget you are wearing them.</p>
          </div>
          <nav aria-label="Shop">
            <Link to="/shop">All shoes</Link>
            <Link to="/saved">Saved</Link>
            <Link to="/track">Track an order</Link>
            <Link to="/help">Shipping and returns</Link>
          </nav>
          <nav aria-label="Company">
            <Link to="/about">About</Link>
            <Link to="/stores">Stores</Link>
            <Link to="/contact">Contact</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/">The 3D store</Link>
          </nav>
          <Subscribe />
        </div>
        <p className="site__legal">{brand.legal}</p>
      </footer>
    </div>
  )
}
