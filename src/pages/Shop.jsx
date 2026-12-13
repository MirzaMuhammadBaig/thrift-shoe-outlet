import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MagnifyingGlass } from '@phosphor-icons/react'
import { api, money } from '../shop/api'
import { useSaved } from '../shop/cart'
import { Rating, SaveButton } from '../shop/extras'
import { Notice } from '../shop/Layout'
import { useAsync } from '../shop/useAsync'

export function ProductCard({ p }) {
  const soldOut = p.sizes.every((s) => s.stock <= 0)
  return (
    <Link to={`/product/${p.slug}`} className="pcard">
      <div className="pcard__media">
        <img src={p.image} alt={`${p.name} in ${p.finish}`} loading="lazy" width="800" height="600" />
        {soldOut ? <span className="tag">Sold out</span> : p.compareAt ? <span className="tag tag--accent">Sale</span> : p.category === 'Limited' ? <span className="tag">Limited</span> : null}
        <SaveButton product={p} />
      </div>
      <div className="pcard__meta">
        <div>
          <h3>{p.name}</h3>
          <p>{p.finish}</p>
          <Rating rating={p.rating} />
        </div>
        <p className="pcard__price">
          {p.compareAt && <s>{money(p.compareAt)}</s>}
          {money(p.price)}
        </p>
      </div>
    </Link>
  )
}

export function GridSkeleton({ n = 6 }) {
  return (
    <div className="pgrid" aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="pcard pcard--ghost">
          <div className="pcard__media" />
          <div className="pcard__meta">
            <span />
          </div>
        </div>
      ))}
    </div>
  )
}

// Shoes the visitor saved for later. Prices and stock are read fresh from the store.
export function Saved() {
  const saved = useSaved((s) => s.items)
  const { data, loading } = useAsync(() => api.get('/products'), [])
  const list = (data || []).filter((p) => saved.some((s) => s.id === p.id))
  return (
    <section className="page">
      <header className="page__head">
        <h1>Saved</h1>
        <p>Shoes you set aside on this device.</p>
      </header>
      {loading && saved.length > 0 && <GridSkeleton n={saved.length} />}
      {!saved.length || (data && !list.length) ? (
        <div className="empty">
          <p>Nothing saved yet. Tap the heart on any shoe to keep it here.</p>
          <Link className="btn" to="/shop">Shop all shoes</Link>
        </div>
      ) : (
        <div className="pgrid">
          {list.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      )}
    </section>
  )
}

export default function Shop() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') || ''
  const [term, setTerm] = useState(q)
  useEffect(() => setTerm(q), [q])
  const { data, error, loading, reload } = useAsync(() => api.get(q ? `/products?q=${encodeURIComponent(q)}` : '/products'), [q])
  const [category, setCategory] = useState('All')
  const [sort, setSort] = useState('featured')

  const categories = useMemo(() => ['All', ...new Set((data || []).map((p) => p.category))], [data])
  const list = useMemo(() => {
    const rows = (data || []).filter((p) => category === 'All' || p.category === category)
    if (sort === 'low') rows.sort((a, b) => a.price - b.price)
    if (sort === 'high') rows.sort((a, b) => b.price - a.price)
    return rows
  }, [data, category, sort])

  return (
    <section className="page">
      <header className="page__head">
        <h1>{q ? `Results for "${q}"` : 'Shop'}</h1>
        <p>{q ? (data ? `${data.length} ${data.length === 1 ? 'shoe' : 'shoes'} found.` : 'Searching...') : 'One shoe, done properly, in every finish we make.'}</p>
      </header>

      <form
        className="search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          setCategory('All')
          setParams(term.trim() ? { q: term.trim() } : {})
        }}
      >
        <label htmlFor="shop-search" className="sr-only">Search shoes</label>
        <MagnifyingGlass size={18} aria-hidden="true" />
        <input id="shop-search" type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search by name, colour or type" />
        <button className="btn btn--ghost">Search</button>
        {q && (
          <button type="button" className="link" onClick={() => setParams({})}>
            Clear
          </button>
        )}
      </form>

      <div className="toolbar">
        <div className="chips" role="group" aria-label="Category">
          {categories.map((c) => (
            <button key={c} type="button" className="chip" aria-pressed={c === category} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
        </div>
        <label className="sort">
          <span>Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="featured">Featured</option>
            <option value="low">Price, low to high</option>
            <option value="high">Price, high to low</option>
          </select>
        </label>
      </div>

      {loading && <GridSkeleton />}
      {error && (
        <Notice>
          {error.message}{' '}
          <button type="button" className="link" onClick={reload}>
            Try again
          </button>
        </Notice>
      )}
      {data && !list.length && <p className="empty">{q ? 'No shoes match that search. Try a colour, such as "rose", or clear the search.' : 'Nothing in this category yet. Try another filter.'}</p>}
      {data && list.length > 0 && (
        <div className="pgrid">
          {list.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      )}
    </section>
  )
}
