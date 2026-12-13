import express from 'express'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import app, { ready } from './app.js'
import { DATABASE_KIND } from './db.js'
import { cardProvider, codEnabled } from './payments.js'

// Runs the store as one ordinary server: the API, plus the built site from `npm run build`.
// Used by `npm run dev` / `npm start` and by hosts with a disk. On Vercel, api/index.js is
// used instead and the site is served by Vercel itself.

const PORT = Number(process.env.PORT || 8787)

const dist = resolve('dist')
if (existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', setHeaders: (res, path) => /[\\/]assets[\\/]/.test(path) && res.setHeader('Cache-Control', 'public, max-age=31536000, immutable') }))
  app.use((req, res) => res.sendFile(resolve(dist, 'index.html')))
}

app.listen(PORT, () => {
  const card = cardProvider()
  console.log(`[veloce] API on http://localhost:${PORT}  |  database: ${DATABASE_KIND}  |  card payments: ${card ? card.name : 'off'}  |  cash on delivery: ${codEnabled() ? 'on' : 'off'}`)
  // Open the database now, so a problem shows here rather than on the first visit.
  ready().catch((err) => console.error('[veloce] database:', err.message))
})
