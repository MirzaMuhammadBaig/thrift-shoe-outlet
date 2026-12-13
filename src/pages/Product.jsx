import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { finishes } from '../content'
import { useReducedMotion } from '../hooks'
import { api, money } from '../shop/api'
import { useCart } from '../shop/cart'
import { Rating, Reviews, SaveButton, SizeGuide } from '../shop/extras'
import { Notice, Skeleton } from '../shop/Layout'
import { useAsync } from '../shop/useAsync'
import { ProductCard } from './Shop'

const Viewer = lazy(() => import('../shop/Viewer'))

const canWebGL = (() => {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
})()

export default function Product() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const reduced = useReducedMotion()
  const add = useCart((s) => s.add)
  const { data: p, error, loading } = useAsync(() => api.get(`/products/${slug}`), [slug])
  const all = useAsync(() => api.get('/products'), [])
  const [size, setSize] = useState('')
  const [view, setView] = useState('3d')
  const [added, setAdded] = useState(false)
  const [needSize, setNeedSize] = useState(false)

  useEffect(() => {
    setSize('')
    setAdded(false)
    setNeedSize(false)
    setView('3d')
  }, [slug])

  if (loading) return <section className="page"><Skeleton rows={5} /></section>
  if (error)
    return (
      <section className="page">
        <Notice>{error.status === 404 ? 'We could not find that shoe.' : error.message}</Notice>
        <Link className="btn" to="/shop">Back to the shop</Link>
      </section>
    )

  const has3d = canWebGL && finishes.some((f) => f.id === p.modelVariant)
  const show3d = has3d && view === '3d'
  const siblings = (all.data || []).filter((o) => o.name === p.name)
  const others = (all.data || []).filter((o) => o.id !== p.id).slice(0, 3)
  const stock = p.sizes.find((s) => s.size === size)?.stock ?? 0
  const soldOut = p.sizes.every((s) => s.stock <= 0)

  const addToBag = () => {
    if (!size) return setNeedSize(true)
    add(p, size)
    setAdded(true)
  }

  return (
    <section className="page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/shop">Shop</Link>
        <span aria-hidden="true">/</span>
        <span>{p.name} {p.finish}</span>
      </nav>

      <div className="product">
        <div className="product__media">
          <div className="product__stage">
            {show3d ? (
              <Suspense fallback={<img src={p.image} alt="" />}>
                <Viewer finish={p.modelVariant} reduced={reduced} />
                <span className="product__hint">Drag to rotate</span>
              </Suspense>
            ) : (
              <img src={view === '3d' ? p.image : view} alt={`${p.name} in ${p.finish}`} />
            )}
          </div>
          <div className="thumbs">
            {has3d && (
              <button type="button" className="thumb thumb--3d" aria-pressed={view === '3d'} onClick={() => setView('3d')}>
                3D
              </button>
            )}
            {p.gallery.map((g) => (
              <button key={g} type="button" className="thumb" aria-pressed={view === g} onClick={() => setView(g)} aria-label="Show photo">
                <img src={g} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        </div>

        <div className="product__info">
          <p className="product__cat">{p.category}</p>
          <h1>{p.name}</h1>
          <p className="product__finish">{p.finish}</p>
          {p.rating.count > 0 && (
            <a className="product__rating" href="#reviews">
              <Rating rating={p.rating} />
            </a>
          )}
          <p className="product__price">
            {p.compareAt && <s>{money(p.compareAt)}</s>}
            {money(p.price)}
          </p>
          <p className="product__desc">{p.description}</p>

          {siblings.length > 1 && (
            <div className="field">
              <span className="field__label">Finish</span>
              <div className="finish-row">
                {siblings.map((o) => (
                  <Link key={o.id} to={`/product/${o.slug}`} className="finish-pick" aria-current={o.id === p.id ? 'true' : undefined} title={o.finish}>
                    <img src={o.image} alt={o.finish} loading="lazy" />
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="field">
            <span className="field__label field__label--row">
              <span id="size-label">Size (US)</span>
              <SizeGuide />
            </span>
            <div className="sizes" role="group" aria-labelledby="size-label">
              {p.sizes.map((s) => (
                <button key={s.size} type="button" className="size" aria-pressed={s.size === size} disabled={s.stock <= 0} onClick={() => { setSize(s.size); setNeedSize(false); setAdded(false) }}>
                  {s.size}
                </button>
              ))}
            </div>
            {needSize && <p className="field__error" role="alert">Pick a size first.</p>}
            {size && stock > 0 && stock <= 3 && <p className="field__help">Only {stock} left in this size.</p>}
          </div>

          {added ? (
            <div className="added" role="status">
              <p>Added to your bag.</p>
              <button type="button" className="btn" onClick={() => navigate('/cart')}>View bag</button>
              <button type="button" className="btn btn--ghost" onClick={() => setAdded(false)}>Keep shopping</button>
            </div>
          ) : (
            <button type="button" className="btn btn--wide" onClick={addToBag} disabled={soldOut}>
              {soldOut ? 'Sold out' : 'Add to bag'}
            </button>
          )}

          <SaveButton product={p} withLabel />

          <ul className="perks">
            <li>Free returns within 30 days</li>
            <li>Ships in 1 to 2 working days</li>
            <li>Pay by card or cash on delivery</li>
          </ul>
        </div>
      </div>

      <Reviews slug={p.slug} />

      {others.length > 0 && (
        <section className="more">
          <h2>More finishes</h2>
          <div className="pgrid pgrid--3">
            {others.map((o) => (
              <ProductCard key={o.id} p={o} />
            ))}
          </div>
        </section>
      )}
    </section>
  )
}
