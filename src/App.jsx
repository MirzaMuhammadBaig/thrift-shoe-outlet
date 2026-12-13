import { Component, lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { useReducedMotion } from './hooks'
import { useSite } from './store'
import { Fallback, Loader, Nav } from './components/Chrome'
import Layout, { Skeleton } from './shop/Layout'
import Shop, { Saved } from './pages/Shop'
import Product from './pages/Product'
import Cart from './pages/Cart'
import Checkout from './pages/Checkout'
import Order, { TestPay, Track } from './pages/Order'
import { About, Contact, Help, NotFound, Privacy, Stores, Terms } from './pages/Info'

// three.js is the heavy part of the bundle, so the 3D pieces load on demand.
const Experience = lazy(() => import('./components/Experience'))
const Admin = lazy(() => import('./pages/Admin'))
const Studio = lazy(() => import('./shop/Viewer').then((m) => ({ default: m.Studio })))

function hasWebGL2() {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

class SceneBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.error('Veloce scene failed to render:', error)
    useSite.getState().setReady(true)
  }

  render() {
    return this.state.failed ? <Fallback /> : this.props.children
  }
}

// The 3D store. It owns the whole viewport and scrolls inside the canvas, so the page
// itself is locked while it is mounted.
function Home() {
  const reduced = useReducedMotion()
  const navigate = useNavigate()
  const [supported] = useState(hasWebGL2)

  useEffect(() => {
    useSite.setState({ navigate })
    document.documentElement.classList.add('is-home')
    return () => {
      document.documentElement.classList.remove('is-home')
      useSite.setState({ ready: false, beyond: false, pages: 9 })
    }
  }, [navigate])

  if (!supported) return <Fallback />
  return (
    <>
      <div className="stage">
        <SceneBoundary>
          <Suspense fallback={null}>
            <Experience reduced={reduced} />
          </Suspense>
        </SceneBoundary>
      </div>
      <Nav />
      <Loader />
    </>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div className="page"><Skeleton rows={4} /></div>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/studio" element={<Studio />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route element={<Layout />}>
            <Route path="/shop" element={<Shop />} />
            <Route path="/product/:slug" element={<Product />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/checkout" element={<Checkout />} />
            <Route path="/order/:number" element={<Order />} />
            <Route path="/pay/test/:number" element={<TestPay />} />
            <Route path="/track" element={<Track />} />
            <Route path="/saved" element={<Saved />} />
            <Route path="/stores" element={<Stores />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/about" element={<About />} />
            <Route path="/help" element={<Help />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
