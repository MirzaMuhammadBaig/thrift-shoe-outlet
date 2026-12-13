import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei'
import { Shoe } from '../components/Shoe'
import { useShoe } from '../shoe/model'

function Lights() {
  return (
    <>
      <ambientLight intensity={0.5} />
      <directionalLight position={[4, 6, 5]} intensity={2.2} />
      <directionalLight position={[-5, 3, -4]} intensity={0.8} color="#ffd9c2" />
      <Environment resolution={128}>
        <Lightformer form="rect" intensity={3} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 10, 1]} />
        <Lightformer form="rect" intensity={2} position={[-6, 2, 3]} rotation-y={Math.PI / 2} scale={[8, 4, 1]} />
        <Lightformer form="rect" intensity={1.6} position={[6, 2, -2]} rotation-y={-Math.PI / 2} scale={[8, 4, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[0, 2, 7]} scale={[8, 4, 1]} />
      </Environment>
    </>
  )
}

function Centred({ finish }) {
  const shoe = useShoe()
  return <Shoe finish={finish} castShadow={false} position={[0, -shoe.height / 2, 0]} />
}

// Drag-to-rotate product viewer used on the product page.
export default function Viewer({ finish, reduced }) {
  return (
    <Canvas dpr={[1, 1.75]} camera={{ fov: 32, position: [3.4, 1.7, 5.4] }} gl={{ antialias: true, alpha: true }}>
      <Lights />
      <Suspense fallback={null}>
        <Centred finish={finish} />
        <ContactShadows position={[0, -0.82, 0]} scale={8} far={2.4} blur={2.6} opacity={0.55} resolution={512} />
      </Suspense>
      <OrbitControls enablePan={false} enableZoom={false} autoRotate={!reduced} autoRotateSpeed={1.1} minPolarAngle={0.5} maxPolarAngle={1.75} />
    </Canvas>
  )
}

// Fixed camera angles on a transparent background. Used once, by scripts/render-products.mjs,
// to photograph every finish for the catalogue: /studio?finish=street&view=side
const VIEWS = {
  side: [0, 0.2, 4.7],
  angle: [2.9, 1.4, 3.3],
  top: [0.3, 4.6, 1.1],
  back: [-3.6, 1.1, 2.4],
}

export function Studio() {
  const q = new URLSearchParams(window.location.search)
  const finish = q.get('finish') || 'street'
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'transparent' }} className="studio">
      <Canvas dpr={2} camera={{ fov: 30, position: VIEWS[q.get('view')] || VIEWS.side }} gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }} onCreated={({ camera }) => camera.lookAt(0, 0, 0)}>
        <Lights />
        <Suspense fallback={null}>
          <Centred finish={finish} />
          <Ready />
        </Suspense>
      </Canvas>
    </div>
  )
}

function Ready() {
  useShoe()
  // The page background has to go for the screenshot to keep its alpha channel.
  document.documentElement.style.background = 'transparent'
  document.body.style.background = 'transparent'
  document.documentElement.dataset.studio = 'ready'
  return null
}
