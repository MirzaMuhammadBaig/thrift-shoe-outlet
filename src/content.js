// ============================================================
// Veloce One: central content source.
// Edit text, price and colourways here and they update across
// both the 3D scene (sign, light box, shoe colours) and the page.
// ============================================================

export const ACCENT = '#ff5a2a' // keep in sync with --ember in src/styles.css

export const brand = {
  name: 'Veloce',
  wordmark: 'VELOCE', // nav, footer, loader and the neon sign in the store
  signSub: 'OUTLET', // second line of the neon sign
  legal: '© 2026 Veloce Footwear. All rights reserved.',
}

export const product = {
  name: 'Veloce One',
  short: 'ONE', // light box on the back wall
  price: '$180',
}

export const hero = {
  title: 'Built to vanish.',
  body: 'The Veloce One is a street racer in a daily shoe’s body. Light enough to forget, grippy enough to trust.',
  cta: 'Shop the Veloce One',
}

// Anatomy stations. The keys are the station ids used by the camera track in src/sequence.js,
// which also decides their order and which side of the screen each card sits on.
export const stations = {
  knit: {
    title: 'Engineered knit',
    body: 'One woven panel wraps the whole foot. Dense where you load it, open where you run hot.',
  },
  laces: {
    title: 'Lockdown lacing',
    body: 'Round laces run through knit eyelets and two pull loops, so the fit holds from the first step to the last.',
  },
  foam: {
    title: 'Nimbus foam',
    body: 'A thick, soft midsole that gives back the push you put in, stride after stride.',
  },
  traction: {
    title: 'One-piece sole',
    body: 'A single slab of foam, cut with diagonal sipes for grip. No glued-on rubber, nothing to peel away.',
  },
  heel: {
    title: 'Held heel',
    body: 'A padded collar and a firm heel cup keep the foot planted while everything ahead of it moves.',
  },
}

export const finishCopy = {
  title: 'Six finishes.',
  body: 'Same chassis, six moods. Pick one and watch it change.',
}

export const bag = {
  choose: 'Choose your size',
}

export const nav = {
  shop: 'Shop',
  anatomy: 'Anatomy',
  colorways: 'Colorways',
  bag: 'Bag',
}

export const footerLinks = [
  ['Shop', '/shop'],
  ['Returns', '/help'],
  ['Contact', '/contact'],
]

// Finishes. `variant` names a material variant baked into the shoe model (street, midnight,
// beach). A `tint` recolours that variant, which is how the extra finishes are made.
// `id` must match the product's "3D finish" field in the admin panel.
export const finishes = [
  { id: 'street', name: 'Carbon', variant: 'street', swatch: ['#2a2224', '#ff5a5f'] },
  { id: 'midnight', name: 'Cobalt', variant: 'midnight', swatch: ['#1f7fc4', '#14213d'] },
  { id: 'beach', name: 'Rose', variant: 'beach', swatch: ['#e3aeb0', '#b9787c'] },
  { id: 'ember', name: 'Ember', variant: 'street', tint: '#ff7a4d', swatch: ['#2a2224', '#ff7a4d'] },
  { id: 'glacier', name: 'Lagoon', variant: 'midnight', tint: '#8fe6cf', swatch: ['#1fa39a', '#0f3d4a'] },
  { id: 'moss', name: 'Sand', variant: 'beach', tint: '#dcc898', swatch: ['#c9a57e', '#8a6a55'] },
]

// Kept as an alias for older imports.
export const colorways = finishes
