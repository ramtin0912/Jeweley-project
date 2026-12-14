/**
 * Passenger / cPanel Node.js entry point.
 *
 * cPanel's "Setup Node.js App" runs `node app.js` and hands us the port to listen on.
 * Environment variables can come from the cPanel UI; any that are missing are read from
 * a `.env` file next to this file, so deploying needs no per-variable typing.
 * The real server is the Nitro production build in ./.output/server/index.mjs —
 * nothing is installed or compiled here (the build is self-contained, 13 MB).
 */
const fs = require('node:fs')
const path = require('node:path')

const envPath = path.join(__dirname, '.env')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (!match || !match[1]) continue
    let value = match[2] ?? ''
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (process.env[match[1]] === undefined) process.env[match[1]] = value
  }
}

process.env.NITRO_PORT ||= process.env.PORT || '3000'

import('./.output/server/index.mjs').catch((error) => {
  console.error('[evtag] failed to start Nitro server', error)
  process.exit(1)
})
