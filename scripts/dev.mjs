// Runs the API and the Vite dev server together: npm run dev
import { spawn } from 'node:child_process'

const run = (name, args) => {
  const child = spawn(process.execPath, args, { stdio: 'inherit' })
  child.on('exit', (code) => {
    console.log(`[dev] ${name} stopped`)
    process.exit(code ?? 0)
  })
  return child
}

const kids = [
  run('api', ['--env-file-if-exists=.env', '--watch', 'server/index.js']),
  run('web', ['node_modules/vite/bin/vite.js']),
]
const stop = () => kids.forEach((k) => k.kill())
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
