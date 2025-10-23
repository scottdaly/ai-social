import type { Hono } from 'hono'
import { getDb } from '../auth/db'
import { addDays, base64url, nowIso, pkceChallenge, randomId } from '../auth/utils'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'

const COOKIE_NAME = 'sid'

function getEnv() {
  return {
    GOOGLE_CLIENT_ID: Bun.env.GOOGLE_CLIENT_ID || '',
    GOOGLE_CLIENT_SECRET: Bun.env.GOOGLE_CLIENT_SECRET || '',
    FRONTEND_ORIGIN: Bun.env.FRONTEND_ORIGIN || 'http://localhost:5173',
    OAUTH_REDIRECT_URI: Bun.env.OAUTH_REDIRECT_URI || 'http://localhost:3000/api/auth/google/callback',
    SESSION_TTL_DAYS: Number(Bun.env.SESSION_TTL_DAYS || '30'),
    SECURE_COOKIE: (Bun.env.NODE_ENV === 'production')
  }
}

async function awaitSha256(s: string) {
  const enc = new TextEncoder().encode(s)
  const buf = await crypto.subtle.digest('SHA-256', enc)
  return new Uint8Array(buf)
}

async function findOrCreateUserByEmail(email: string) {
  const db = getDb()
  const row = db.query('SELECT id, email FROM users WHERE email = ?').get(email) as { id: number; email: string } | undefined
  if (row) return row
  db.query('INSERT INTO users (email, created_at) VALUES (?, ?)').run(email, nowIso())
  const id = db.query('SELECT last_insert_rowid() as id').get() as { id: number }
  return { id: id.id, email }
}

async function createSession(userId: number, ua?: string, ip?: string) {
  const db = getDb()
  const token = randomId(48)
  const tokenHash = base64url(await awaitSha256(token))
  const csrfSecret = randomId(24)
  const created = nowIso()
  const expires = addDays(getEnv().SESSION_TTL_DAYS)
  db.query('INSERT INTO sessions (user_id, token_hash, csrf_secret, created_at, expires_at, user_agent, ip) VALUES (?,?,?,?,?,?,?)')
    .run(userId, tokenHash, csrfSecret, created, expires, ua || null, ip || null)
  return { token, csrfSecret, expires }
}

async function getSession(c: any) {
  const token = getCookie(c, COOKIE_NAME)
  if (!token) return null
  const tokenHash = base64url(await awaitSha256(token))
  const db = getDb()
  const row = db.query('SELECT s.user_id as user_id, s.csrf_secret as csrf_secret, u.email as email FROM sessions s JOIN users u ON u.id = s.user_id WHERE token_hash = ?').get(tokenHash) as any
  return row || null
}

export function registerAuthRoutes(app: Hono) {
  const env = getEnv()

  app.get('/api/auth/session', async (c) => {
    const sess = await getSession(c)
    if (!sess) return c.json(null)
    const db = getDb()
    const row = db.query('SELECT avatar_url FROM users WHERE id = ?').get(sess.user_id) as { avatar_url?: string } | undefined
    return c.json({ id: String(sess.user_id), email: sess.email, avatarUrl: row?.avatar_url || null })
  })

  app.get('/api/auth/csrf', async (c) => {
    const sess = await getSession(c)
    if (!sess) return c.json({ nonce: '', token: '', exp: 0 }, 401)
    const nonce = randomId(18)
    // naive token = H(nonce + secret)
    const tokenBytes = await awaitSha256(nonce + sess.csrf_secret)
    const token = base64url(tokenBytes)
    const exp = Date.now() + 10 * 60 * 1000
    return c.json({ nonce, token, exp })
  })

  app.post('/api/auth/logout', async (c) => {
    const token = getCookie(c, COOKIE_NAME)
    if (token) {
      const tokenHash = base64url(await awaitSha256(token))
      const db = getDb()
      db.query('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash)
      deleteCookie(c, COOKIE_NAME)
    }
    return c.json({ ok: true })
  })

  app.get('/api/auth/google/start', async (c) => {
    const state = randomId(32)
    const codeVerifier = randomId(64)
    const codeChallenge = await pkceChallenge(codeVerifier)
    const nonce = randomId(32)
    getDb().query('INSERT INTO oauth_states (state, code_verifier, nonce, created_at) VALUES (?,?,?,?)')
      .run(state, codeVerifier, nonce, nowIso())

    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: env.OAUTH_REDIRECT_URI,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      access_type: 'offline',
      include_granted_scopes: 'true',
      prompt: 'consent'
    })
    const url = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
    return c.redirect(url, 302)
  })

  app.get('/api/auth/google/callback', async (c) => {
    const url = new URL(c.req.url)
    const code = url.searchParams.get('code') || ''
    const state = url.searchParams.get('state') || ''
    if (!code || !state) return c.text('Missing code/state', 400)

    const row = getDb().query('SELECT code_verifier FROM oauth_states WHERE state = ?').get(state) as { code_verifier: string } | undefined
    if (!row) return c.text('Invalid state', 400)

    // Exchange code
    const env2 = getEnv()
    const body = new URLSearchParams({
      code,
      client_id: env2.GOOGLE_CLIENT_ID,
      client_secret: env2.GOOGLE_CLIENT_SECRET,
      redirect_uri: env2.OAUTH_REDIRECT_URI,
      code_verifier: row.code_verifier,
      grant_type: 'authorization_code'
    })
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    })
    if (!tokenRes.ok) {
      return c.text('Token exchange failed', 400)
    }
    const tokenJson = await tokenRes.json() as any
    const accessToken = tokenJson.access_token

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` }
    })
    if (!userRes.ok) return c.text('Userinfo failed', 400)
    const user = await userRes.json() as any

    const appUser = await findOrCreateUserByEmail(user.email)
    // link oauth (best-effort)
    try {
      getDb().query('INSERT OR IGNORE INTO oauth_accounts (provider, provider_user_id, user_id, created_at) VALUES (?,?,?,?)')
        .run('google', String(user.sub || user.id || user.email), appUser.id, nowIso())
    } catch {}

    const ua = c.req.header('user-agent') || ''
    const ip = c.req.header('x-forwarded-for') || ''
    const session = await createSession(appUser.id, ua, ip)
    const cookieFlags = [
      `Path=/`,
      `HttpOnly`,
      `SameSite=Lax`,
      env2.SECURE_COOKIE ? 'Secure' : ''
    ].filter(Boolean).join('; ')
    setCookie(c, COOKIE_NAME, session.token, { path: '/', httpOnly: true, sameSite: 'Lax', secure: env2.SECURE_COOKIE })
    try {
      const hash = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session.token)))
      console.info('[auth] session created user', appUser.id, 'hashPrefix', hash.slice(0,12))
    } catch {}

    // Cleanup oauth state
    getDb().query('DELETE FROM oauth_states WHERE state = ?').run(state)

    return c.redirect(env2.FRONTEND_ORIGIN + '/', 302)
  })
}
