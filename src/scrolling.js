import { PAGES } from './sequence'
import { useSite } from './store'

// Drives the 3D scroll container from regular DOM controls (nav, buttons).
export function scrollToOffset(offset) {
  const el = useSite.getState().scroller
  if (!el) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollTo({
    // offsets are fractions of the 3D journey, which is the first PAGES screens of the page
    top: offset * (PAGES - 1) * el.clientHeight,
    behavior: reduce ? 'auto' : 'smooth',
  })
}
