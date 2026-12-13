import { useEffect, useRef, useState } from 'react'
import { Heart, X } from '@phosphor-icons/react'
import { Stars } from '../components/HomeMore'
import { api, money } from './api'
import { useCart, useSaved } from './cart'
import { useAsync } from './useAsync'

// Smaller pieces shared by the shop pages: ratings, saving a shoe for later, the size guide,
// reviews and the promo code box.

export function Rating({ rating, withCount = true }) {
  if (!rating?.count) return null
  return (
    <span className="rating">
      <Stars value={rating.average} size={14} />
      <span>
        {rating.average.toFixed(1)}
        {withCount && ` (${rating.count})`}
      </span>
    </span>
  )
}

export function SaveButton({ product, withLabel = false }) {
  const saved = useSaved((s) => s.items.some((i) => i.id === product.id))
  const toggle = useSaved((s) => s.toggle)
  return (
    <button
      type="button"
      className={`save${withLabel ? ' save--label' : ''}`}
      aria-pressed={saved}
      aria-label={withLabel ? undefined : saved ? `Remove ${product.name} ${product.finish} from saved` : `Save ${product.name} ${product.finish}`}
      onClick={(e) => {
        e.preventDefault()
        toggle(product)
      }}
    >
      <Heart size={18} weight={saved ? 'fill' : 'regular'} aria-hidden="true" />
      {withLabel && (saved ? 'Saved' : 'Save for later')}
    </button>
  )
}

// Standard men's sizing. Foot length is heel to longest toe.
const SIZES = [
  ['6', '5.5', '38.5', '24'],
  ['7', '6', '40', '25'],
  ['8', '7', '41', '26'],
  ['9', '8', '42.5', '27'],
  ['10', '9', '44', '28'],
  ['11', '10', '45', '29'],
  ['12', '11', '46', '30'],
]

export function SizeGuide() {
  const dialog = useRef(null)
  return (
    <>
      <button type="button" className="link" onClick={() => dialog.current.showModal()}>
        Size guide
      </button>
      <dialog ref={dialog} className="dialog" aria-labelledby="size-guide-title" onClick={(e) => e.target === dialog.current && dialog.current.close()}>
        <div className="dialog__body">
          <button type="button" className="dialog__close" aria-label="Close size guide" onClick={() => dialog.current.close()}>
            <X size={18} aria-hidden="true" />
          </button>
          <h2 id="size-guide-title">Size guide</h2>
          <p>The Veloce One fits true to size. Between two sizes, take the larger one.</p>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">US</th>
                <th scope="col">UK</th>
                <th scope="col">EU</th>
                <th scope="col">Foot length, cm</th>
              </tr>
            </thead>
            <tbody>
              {SIZES.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell, i) => (
                    <td key={i}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="field__help">To measure, stand on a sheet of paper with your heel against a wall and mark your longest toe.</p>
        </div>
      </dialog>
    </>
  )
}

function ReviewForm({ slug, onSent }) {
  const [form, setForm] = useState({ name: '', email: '', rating: 0, title: '', body: '' })
  const [state, setState] = useState({})
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  const submit = async (e) => {
    e.preventDefault()
    if (!form.rating) return setState({ error: 'Choose a rating from one to five stars.' })
    setState({ busy: true })
    try {
      await api.post(`/products/${slug}/reviews`, form)
      onSent()
    } catch (err) {
      setState({ error: err.message })
    }
  }
  return (
    <form className="form-grid review-form" onSubmit={submit}>
      <fieldset className="input input--full stars-pick">
        <legend>Your rating</legend>
        <div>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n}>
              <input type="radio" name="rating" value={n} checked={form.rating === n} onChange={() => setForm({ ...form, rating: n })} />
              <span>{n}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="input">
        <label htmlFor="r-name">Name</label>
        <input id="r-name" required autoComplete="name" value={form.name} onChange={set('name')} />
      </div>
      <div className="input">
        <label htmlFor="r-email">Email (optional)</label>
        <input id="r-email" type="email" autoComplete="email" value={form.email} onChange={set('email')} aria-describedby="r-email-help" />
        <p className="field__help" id="r-email-help">Never shown. Use your order email to be marked as a verified buyer.</p>
      </div>
      <div className="input input--full">
        <label htmlFor="r-title">Headline (optional)</label>
        <input id="r-title" maxLength="90" value={form.title} onChange={set('title')} />
      </div>
      <div className="input input--full">
        <label htmlFor="r-body">Your review</label>
        <textarea id="r-body" rows="4" required minLength="10" maxLength="1500" value={form.body} onChange={set('body')} />
      </div>
      {state.error && (
        <p className="notice notice--error input--full" role="alert">
          {state.error}
        </p>
      )}
      <div className="input input--full">
        <button className="btn" disabled={state.busy}>
          {state.busy ? 'Sending...' : 'Send review'}
        </button>
      </div>
    </form>
  )
}

export function Reviews({ slug }) {
  const { data, error } = useAsync(() => api.get(`/products/${slug}/reviews`), [slug])
  const [mode, setMode] = useState('list')
  useEffect(() => setMode('list'), [slug])

  return (
    <section className="reviews" id="reviews" aria-labelledby="reviews-title">
      <div className="reviews__head">
        <div>
          <h2 id="reviews-title">Reviews</h2>
          {data?.count > 0 && (
            <p className="reviews__score">
              <Stars value={data.average} size={18} />
              {data.average.toFixed(1)} from {data.count} {data.count === 1 ? 'review' : 'reviews'}
            </p>
          )}
        </div>
        {mode === 'list' && (
          <button type="button" className="btn btn--ghost" onClick={() => setMode('write')}>
            Write a review
          </button>
        )}
      </div>

      {mode === 'write' && <ReviewForm slug={slug} onSent={() => setMode('sent')} />}
      {mode === 'sent' && (
        <p className="notice notice--ok" role="status">
          Thank you. Your review will appear here once we have checked it.
        </p>
      )}
      {error && (
        <p className="notice notice--error" role="alert">
          {error.message}
        </p>
      )}
      {data && !data.count && mode === 'list' && <p className="empty">No reviews yet. If you own a pair, be the first to write one.</p>}
      {data?.count > 0 && (
        <ul className="review-list">
          {data.reviews.map((r) => (
            <li key={r.id}>
              <Stars value={r.rating} size={15} />
              {r.title && <h3>{r.title}</h3>}
              <p>{r.body}</p>
              <p className="review__by">
                {r.name}
                {r.verified && <span className="tag">Verified buyer</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// Promo code entry for the bag and checkout. The server works out what a code is worth, and
// checks it again when the order is placed.
export function PromoBox() {
  const items = useCart((s) => s.items)
  const promo = useCart((s) => s.promo)
  const setPromo = useCart((s) => s.setPromo)
  const [code, setCode] = useState('')
  const [state, setState] = useState({})
  const lines = items.map((i) => ({ productId: i.productId, size: i.size, qty: i.qty }))
  const signature = items.map((i) => `${i.key}x${i.qty}`).join()

  // A code depends on what is in the bag, so it is checked again whenever the bag changes.
  useEffect(() => {
    if (!promo?.code) return
    let live = true
    api
      .post('/promo', { code: promo.code, items: lines })
      .then((p) => live && p.discount !== promo.discount && setPromo(p))
      .catch((err) => {
        if (!live) return
        setPromo(null)
        setState({ error: err.message })
      })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  const apply = async () => {
    if (!code.trim()) return
    setState({ busy: true })
    try {
      setPromo(await api.post('/promo', { code, items: lines }))
      setCode('')
      setState({})
    } catch (err) {
      setState({ error: err.message })
    }
  }

  if (promo)
    return (
      <p className="promo promo--on">
        <span>
          Code <strong>{promo.code}</strong> saves {money(promo.discount)}
        </span>
        <button type="button" className="link" onClick={() => setPromo(null)}>
          Remove
        </button>
      </p>
    )
  return (
    <div className="promo">
      <label htmlFor="promo-code">Promo code</label>
      <div className="promo__row">
        <input
          id="promo-code"
          value={code}
          autoCapitalize="characters"
          autoComplete="off"
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              apply()
            }
          }}
        />
        <button type="button" className="btn btn--ghost" onClick={apply} disabled={state.busy}>
          Apply
        </button>
      </div>
      {state.error && (
        <p className="field__error" role="alert">
          {state.error}
        </p>
      )}
    </div>
  )
}
