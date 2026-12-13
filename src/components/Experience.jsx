import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Lightformer, Scroll, ScrollControls, useScroll } from '@react-three/drei'
import { PAGES, PHASE, journeyOf } from '../sequence'
import { useSite } from '../store'
import { GLOW_LAYER, QUALITY } from '../quality'
import { CameraRig } from './CameraRig'
import { Customers } from './Customers'
import { Overlay } from './Overlay'
import { AdaptiveQuality, Glow } from './Post'
import { Showcase } from './Showcase'
import { StoreLights, StoreSet } from './StoreSet'

const BG = '#0a0a0c'

function Scene({ reduced }) {
  const scroll = useScroll()
  const store = useRef()

  useEffect(() => {
    const el = scroll.el
    useSite.getState().setScroller(el)

    // ?o=0.48 opens the page at that point of the scroll (0 = store, 1 = footer).
    const o = Number(new URLSearchParams(window.location.search).get('o'))
    let raf = 0
    if (o > 0) {
      const jump = () => {
        const range = el.scrollHeight - el.clientHeight
        if (range > 0) el.scrollTop = Math.min(1, o) * (PAGES - 1) * el.clientHeight
        else raf = requestAnimationFrame(jump)
      }
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(jump)
      })
    }
    return () => {
      cancelAnimationFrame(raf)
      useSite.getState().setScroller(null)
    }
  }, [scroll])

  useFrame(() => {
    if (store.current) store.current.visible = journeyOf(scroll) < PHASE.storeHide
    // Once the page content after the journey reaches the top, the navigation needs a ground.
    const site = useSite.getState()
    const beyond = scroll.offset * (site.pages - 1) > PAGES - 0.1
    if (beyond !== site.beyond) useSite.setState({ beyond })
  })

  return (
    <>
      <ambientLight intensity={0.4} />
      <hemisphereLight args={['#dfe6ff', '#1a1512', 0.5]} />
      <StoreLights low={QUALITY.low} />

      {/* Procedural studio environment: soft boxes only, nothing fetched over the network. */}
      <Environment resolution={128} environmentIntensity={0.75}>
        <Lightformer form="rect" intensity={2.4} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 10, 1]} />
        <Lightformer
          form="rect"
          intensity={1.5}
          color="#ffd9c2"
          position={[-6, 1.5, 3]}
          rotation-y={Math.PI / 2}
          scale={[8, 3, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#cfe0ff"
          position={[6, 2, -2]}
          rotation-y={-Math.PI / 2}
          scale={[8, 3, 1]}
        />
        <Lightformer form="ring" intensity={1.6} position={[0, 2, 7]} scale={3} />
      </Environment>

      <group ref={store}>
        <StoreSet low={QUALITY.low} reduced={reduced} />
        <Customers low={QUALITY.low} reduced={reduced} />
      </group>

      <Showcase low={QUALITY.low} reduced={reduced} />
      <CameraRig reduced={reduced} />
    </>
  )
}

function Ready() {
  useEffect(() => {
    useSite.getState().setReady(true)
  }, [])
  return null
}

export default function Experience({ reduced }) {
  const pages = useSite((s) => s.pages)
  const [glow, setGlow] = useState(QUALITY.glow)
  const glowOff = useCallback(() => setGlow(false), [])

  return (
    <Canvas
      shadows
      dpr={[1, QUALITY.dprCap]}
      camera={{ fov: 46, near: 0.1, far: 150, position: [0, 3.8, 11] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ camera, gl, scene }) => {
        if (import.meta.env.DEV) window.__veloce = { camera, gl, scene }
        // Glow-only effects live on a second layer; the main camera has to see it on every tier.
        camera.layers.enable(GLOW_LAYER)
        // Shader validation is a development aid; skipping it in production speeds up start-up.
        gl.debug.checkShaderErrors = import.meta.env.DEV
      }}
    >
      <color attach="background" args={[BG]} />
      <fog attach="fog" args={[BG, 16, 72]} />
      <Suspense fallback={null}>
        <ScrollControls
          pages={pages}
          damping={0.22}
          style={{ scrollbarWidth: 'thin', scrollbarColor: '#3a3a40 transparent' }}
        >
          <Scene reduced={reduced} />
          <Scroll html style={{ width: '100%' }}>
            <Overlay />
          </Scroll>
        </ScrollControls>
        <Ready />
      </Suspense>
      {QUALITY.glow && <Glow enabled={glow} />}
      <AdaptiveQuality onGlowOff={glowOff} />
    </Canvas>
  )
}
