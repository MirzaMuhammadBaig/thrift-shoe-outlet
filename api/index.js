// Vercel runs this file as the store's server. vercel.json sends every /api request here.
//
// It needs a database and somewhere to keep photos, which Vercel provides as add-ons:
//   Storage > Turso (database)  sets TURSO_DATABASE_URL and TURSO_AUTH_TOKEN
//   Storage > Blob (public)     sets BLOB_READ_WRITE_TOKEN
// plus ADMIN_PASSWORD under Settings > Environment Variables. See README.md.
import app from '../server/app.js'

export default app
