import { create } from 'zustand'
import { ACCENT, colorways } from './content'

export const EMBER = ACCENT
export const COLORWAYS = colorways

// Small shared state between the 3D scene and the DOM.
export const useSite = create((set) => ({
  colorway: 0,
  setColorway: (colorway) => set({ colorway }),
  // The ScrollControls scroll container, registered from inside the canvas
  // so DOM-side navigation can drive it.
  scroller: null,
  setScroller: (scroller) => set({ scroller }),
  // Flips once the scene has resolved its assets and committed its first frame.
  ready: false,
  setReady: (ready) => set({ ready }),
  // Total scroll length of the home page in screens: the 3D journey (9, see sequence.js) plus
  // however tall the sections after it turn out to be.
  pages: 9,
  setPages: (pages) => set({ pages }),
  // True while the visitor is reading the sections after the journey.
  beyond: false,
  // Router navigation, registered by the home page. The scroll overlay renders in its own
  // React root (outside the router), so it navigates through this instead of <Link>.
  navigate: (to) => window.location.assign(to),
}))
