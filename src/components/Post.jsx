import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { GLOW_LAYER, QUALITY } from '../quality'

// Draws the glow source: the whole scene as black occluders, then the emitters on top in
// their real colours. Depth from the first pass stops a glow from shining through objects.
class EmitterPass extends Pass {
  constructor(scene, camera) {
    super()
    this.scene = scene
    this.camera = camera
    this.needsSwap = false
    this.black = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false })
    this.fogColor = new THREE.Color()
    this.clearColor = new THREE.Color()
  }

  render(renderer, writeBuffer, readBuffer) {
    const { scene, camera } = this
    const autoClear = renderer.autoClear
    const shadowAuto = renderer.shadowMap.autoUpdate
    const background = scene.background
    const mask = camera.layers.mask
    const clearAlpha = renderer.getClearAlpha()
    renderer.getClearColor(this.clearColor)
    if (scene.fog) {
      this.fogColor.copy(scene.fog.color)
      scene.fog.color.setScalar(0)
    }

    scene.background = null
    renderer.shadowMap.autoUpdate = false
    renderer.autoClear = false
    renderer.setRenderTarget(readBuffer)
    renderer.setClearColor(0x000000, 1)
    renderer.clear()

    camera.layers.set(0)
    scene.overrideMaterial = this.black
    renderer.render(scene, camera)
    scene.overrideMaterial = null

    camera.layers.set(GLOW_LAYER)
    renderer.render(scene, camera)

    camera.layers.mask = mask
    scene.background = background
    if (scene.fog) scene.fog.color.copy(this.fogColor)
    renderer.setClearColor(this.clearColor, clearAlpha)
    renderer.autoClear = autoClear
    renderer.shadowMap.autoUpdate = shadowAuto
  }

  dispose() {
    this.black.dispose()
  }
}

// Lays the blurred halo over the finished frame. It is composited with a screen blend, so
// dark surroundings pick up the glow while the emitters keep their authored colour.
const HaloShader = {
  uniforms: { tHalo: { value: null }, strength: { value: 1 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tHalo;
    uniform float strength;
    varying vec2 vUv;
    void main() {
      gl_FragColor = vec4(min(texture2D(tHalo, vUv).rgb * strength, 1.0), 1.0);
      #include <colorspace_fragment>
      // A little noise keeps the wide, faint part of the halo from banding on 8-bit displays.
      float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      gl_FragColor.rgb = max(gl_FragColor.rgb + grain / 255.0, 0.0);
    }
  `,
}

const GLOW_STRENGTH = 0.44

// High tier only. Renders the scene exactly as the other tiers do, then lays a selective
// glow over it. Taking a positive frame priority hands the render call to this component.
export function Glow({ enabled }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const dpr = useThree((s) => s.viewport.dpr)

  const { composer, bloom, overlay } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    const composer = new EffectComposer(gl, target)
    composer.renderToScreen = false
    composer.addPass(new EmitterPass(scene, camera))
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 1, 0.34, 0)
    composer.addPass(bloom)

    const material = new THREE.ShaderMaterial({
      ...HaloShader,
      uniforms: THREE.UniformsUtils.clone(HaloShader.uniforms),
      // screen: result = halo * (1 - frame) + frame
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneMinusDstColorFactor,
      blendDst: THREE.OneFactor,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    return { composer, bloom, overlay: new FullScreenQuad(material) }
  }, [gl, scene, camera])

  useEffect(() => {
    // The glow is soft by nature, so half resolution is plenty.
    composer.setPixelRatio(dpr * 0.5)
    composer.setSize(size.width, size.height)
  }, [composer, size, dpr])

  useEffect(
    () => () => {
      composer.dispose()
      overlay.material.dispose()
      overlay.dispose()
    },
    [composer, overlay],
  )

  useFrame(() => {
    if (enabled) composer.render()

    gl.setRenderTarget(null)
    gl.render(scene, camera)

    if (enabled) {
      const u = overlay.material.uniforms
      u.tHalo.value = bloom.renderTargetsHorizontal[0].texture
      u.strength.value = GLOW_STRENGTH
      const autoClear = gl.autoClear
      gl.autoClear = false
      overlay.render(gl)
      gl.autoClear = autoClear
    }
  }, 1)

  return null
}

// Watches the frame rate and trades resolution, then the glow pass, for smoothness. Two slow
// two-second windows in a row trigger a step down; steps are never undone, which keeps the
// picture from oscillating.
export function AdaptiveQuality({ onGlowOff }) {
  const setDpr = useThree((s) => s.setDpr)
  const acc = useRef({
    time: 0,
    frames: 0,
    slow: 0,
    warmup: 3,
    dpr: Math.min(window.devicePixelRatio || 1, QUALITY.dprCap),
    glow: QUALITY.glow,
  })

  useFrame((_, dt) => {
    const a = acc.current
    if (a.warmup > 0) {
      a.warmup -= dt
      return
    }
    // A stalled tab or a long hitch is not a slow GPU.
    if (dt > 0.25) return
    a.time += dt
    a.frames++
    if (a.time < 2) return
    const fps = a.frames / a.time
    a.time = 0
    a.frames = 0
    a.slow = fps < 36 ? a.slow + 1 : 0
    if (a.slow < 2) return
    a.slow = 0
    if (a.dpr > 1) {
      a.dpr = Math.max(1, a.dpr - 0.25)
      setDpr(a.dpr)
    } else if (a.glow) {
      a.glow = false
      onGlowOff()
    }
  })
  return null
}
