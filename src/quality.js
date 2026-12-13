import * as THREE from 'three'
import { LOW_POWER } from './hooks'

// Quality tiers.
//   high    desktop with headroom: glow pass, reflective floor, shadows
//   medium  desktop: reflective floor, shadows
//   low     phones, tablets, small windows: no reflections, small shadow map, fewer customers
// ?q=high | medium | low forces a tier, which is handy when comparing them.
const forced = new URLSearchParams(window.location.search).get('q')
const cores = navigator.hardwareConcurrency || 4
const memory = navigator.deviceMemory ?? 8 // only Chromium reports this

export const TIER = ['high', 'medium', 'low'].includes(forced)
  ? forced
  : LOW_POWER
    ? 'low'
    : window.innerWidth >= 1280 && cores >= 8 && memory >= 8
      ? 'high'
      : 'medium'

export const QUALITY = {
  tier: TIER,
  glow: TIER === 'high',
  low: TIER === 'low',
  dprCap: 1.5,
}

// Light emitters (sign, LED strips, rings, comet trail) are tagged with a second render layer.
// The glow pass blurs only that layer into halos; everything else is left exactly as rendered.
export const GLOW_LAYER = 1

// Solid emitters stay on the default layer as well, so they still show in floor reflections.
export const GLOWS = new THREE.Layers()
GLOWS.enable(GLOW_LAYER)

// Additive effects live on the glow layer only, which also keeps them out of contact shadows.
export const GLOW_ONLY = new THREE.Layers()
GLOW_ONLY.set(GLOW_LAYER)
