import { useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { bag, finishCopy, hero, product } from '../content'
import { PAGES, PHASE, STATIONS } from '../sequence'
import { COLORWAYS, useSite } from '../store'
import { useReveal } from '../hooks'
import { HomeMore } from './HomeMore'

function Hero() {
  const ref = useReveal(0.2)
  return (
    <section ref={ref} className="hero reveal" aria-labelledby="hero-title">
      <div className="hero__copy">
        <h1 id="hero-title">{hero.title}</h1>
        <p>{hero.body}</p>
        <button type="button" className="btn" onClick={() => useSite.getState().navigate('/shop')}>
          {hero.cta}
        </button>
      </div>
    </section>
  )
}

function StationCard({ station }) {
  const ref = useReveal(0.35)
  return (
    <div className={`pin pin--${station.side}`} style={{ '--o': station.center }}>
      <article ref={ref} className="card reveal">
        <h2>{station.title}</h2>
        <p>{station.body}</p>
      </article>
    </div>
  )
}

function Colorways() {
  const ref = useReveal(0.3)
  const colorway = useSite((s) => s.colorway)
  const setColorway = useSite((s) => s.setColorway)
  return (
    <div className="pin pin--left pin--wide" style={{ '--o': PHASE.colorway }}>
      <section ref={ref} className="finish reveal" aria-labelledby="finish-title">
        <h2 id="finish-title">{finishCopy.title}</h2>
        <p>{finishCopy.body}</p>
        <div className="swatches" role="group" aria-label="Colorway">
          {COLORWAYS.map((c, i) => (
            <button
              key={c.name}
              type="button"
              className="swatch"
              aria-pressed={i === colorway}
              aria-label={c.name}
              style={{ '--a': c.swatch[0], '--b': c.swatch[1] }}
              onClick={() => setColorway(i)}
            />
          ))}
        </div>
        <p className="finish__name" aria-live="polite">
          {COLORWAYS[colorway].name}
        </p>
      </section>
    </div>
  )
}

function Outro() {
  const ref = useReveal(0.25)
  const colorway = useSite((s) => s.colorway)
  return (
    <section ref={ref} className="outro reveal" aria-labelledby="outro-title">
      <div className="outro__body">
        <h2 id="outro-title">{product.name}</h2>
        <div className="outro__buy">
          <p className="outro__price">
            <span>{product.price}</span>
            <span className="outro__finish">{COLORWAYS[colorway].name}</span>
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => useSite.getState().navigate(`/product/veloce-one-${COLORWAYS[colorway].name.toLowerCase()}`)}
          >
            {bag.choose}
          </button>
        </div>
      </div>
    </section>
  )
}

// Everything here lives in the scrolling HTML layer above the canvas. Vertical positions are
// expressed in page heights of the canvas (--ph), which is what the scroll layer moves by.
export function Overlay() {
  const height = useThree((s) => s.size.height)
  const pages = useSite((s) => s.pages)
  const more = useRef(null)

  // The sections after the journey are as tall as their content. Their height, in screens,
  // is added to the scroll length so the page ends exactly where the footer does.
  useEffect(() => {
    const el = more.current
    if (!el || !height) return
    const measure = () => useSite.getState().setPages(PAGES + Math.max(0, el.offsetHeight) / height)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [height])

  return (
    <div
      className="overlay"
      style={{ '--ph': `${height}px`, '--travel': `${height * (PAGES - 1)}px`, height: height * pages }}
    >
      <Hero />
      {STATIONS.map((st) => (
        <StationCard key={st.id} station={st} />
      ))}
      <Colorways />
      <Outro />
      <HomeMore ref={more} />
    </div>
  )
}
