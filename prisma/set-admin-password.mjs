#!/usr/bin/env node
/**
 * @file set-admin-password
 * @description Change or verify ONLY the admin password hash — never touches the catalog.
 *
 * Why this exists: `ADMIN_PASSWORD` in `.env` is read by `prisma db seed` only, at seed
 * time. Changing it and restarting the app does NOT change the bcrypt hash stored in the
 * `admins` table. `prisma db seed` must never be used on a live shop (it deletes every
 * catalog row too).
 *
 * This script uses only `pg` + `bcryptjs` (no Prisma client, no generated code), so it
 * works on the cPanel host where only the built `.output` is deployed.
 *
 * Usage (from the app root on the server):
 *   npm install --no-save --no-audit --no-fund pg bcryptjs
 *   node prisma/set-admin-password.mjs 'The-New-Password'        # set
 *   node prisma/set-admin-password.mjs --check 'The-New-Password' # verify (no write)
 *   bash setup.sh --password 'The-New-Password'                   # set + verify + restart
 *
 * If no argument is given, ADMIN_PASSWORD is read literally from `.env` (no shell
 * expansion, so `$`, `!`, spaces, quotes are kept exactly as written).
 */
import fs from 'node:fs'
import path from 'node:path'
import bcrypt from 'bcryptjs'
import pg from 'pg'

/** Minimal .env reader — same rules as app.js (quotes stripped, existing env wins). */
function loadEnv() {
  for (const candidate of [path.join(process.cwd(), '.env'), path.join(process.cwd(), '..', '.env')]) {
    if (!fs.existsSync(candidate)) continue
    for (const line of fs.readFileSync(candidate, 'utf8').split(/\r?\n/)) {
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
    return
  }
}

function describeDatabase(url) {
  try {
    const parsed = new URL(url)
    return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`
  } catch {
    return '(unparseable DATABASE_URL)'
  }
}

loadEnv()

const checkMode = process.argv[2] === '--check'
const password = checkMode ? process.argv[3] || '' : process.argv[2] || process.env.ADMIN_PASSWORD || ''

if (!password) {
  console.error(`ERROR: no password given.`)
  console.error("Usage: node prisma/set-admin-password.mjs 'NewPassword'")
  console.error("       node prisma/set-admin-password.mjs --check 'PasswordToTest'")
  process.exit(1)
}
if (!checkMode && password.length < 8) {
  console.error('ERROR: password must be at least 8 characters.')
  process.exit(1)
}
if (!process.env.DATABASE_URL) {
  console.error('ERROR: DATABASE_URL is not set (no .env next to the app?).')
  process.exit(1)
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })

try {
  await client.connect()
  console.log(`database: ${describeDatabase(process.env.DATABASE_URL)}`)
  console.log(`password length: ${password.length}`)

  if (checkMode) {
    const { rows } = await client.query(
      'SELECT id, username, password_hash FROM admins ORDER BY id LIMIT 5'
    )
    if (rows.length === 0) {
      console.error('NO ADMIN ROW FOUND in the admins table.')
      process.exitCode = 1
    } else {
      for (const admin of rows) {
        const match = bcrypt.compareSync(password, admin.password_hash)
        console.log(
          `admin #${admin.id} (${admin.username}): ${match ? 'MATCH ✔' : 'NO MATCH ✘'}`
        )
      }
      console.log('If every row says NO MATCH, the password you typed is not the one stored.')
    }
  } else {
    const passwordHash = bcrypt.hashSync(password, 10)
    const result = await client.query(
      `INSERT INTO admins (username, password_hash)
       VALUES ($1, $2)
       ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash
       RETURNING id, username`,
      ['admin', passwordHash]
    )
    const admin = result.rows[0]
    console.log(`OK: password updated for admin #${admin.id} (${admin.username}).`)

    // Prove it immediately with the same literal string.
    const verify = await client.query(
      'SELECT password_hash FROM admins WHERE username = $1',
      [admin.username]
    )
    const match = verify.rows[0] ? bcrypt.compareSync(password, verify.rows[0].password_hash) : false
    console.log(`verify: ${match ? 'MATCH ✔' : 'NO MATCH ✘'}`)
  }
} catch (error) {
  console.error('FAILED:', error?.message || error)
  process.exitCode = 1
} finally {
  await client.end().catch(() => {})
}
