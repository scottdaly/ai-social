import type { Hono } from 'hono'
import { getDb } from '../auth/db'
import { getCookie } from 'hono/cookie'
import { base64url } from '../auth/utils'
import { signAwsV4, sha256HexOfBuffer } from '../r2/s3sig'

function env() {
  return {
    R2_ACCOUNT_ID: Bun.env.R2_ACCOUNT_ID || '',
    R2_BUCKET: Bun.env.R2_BUCKET || '',
    R2_PUBLIC_BASE_URL: Bun.env.R2_PUBLIC_BASE_URL || '', // e.g., https://<accountid>.r2.dev/<bucket> or CDN
    R2_REGION: Bun.env.R2_REGION || 'auto',
    R2_ACCESS_KEY_ID: Bun.env.R2_ACCESS_KEY_ID || '',
    R2_SECRET_ACCESS_KEY: Bun.env.R2_SECRET_ACCESS_KEY || '',
  }
}

async function getSession(c: any) {
  const token = getCookie(c, 'sid')
  if (!token) return null
  try {
    const tokenHash = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
    const row = getDb().query('SELECT s.user_id as user_id FROM sessions s WHERE token_hash = ?').get(tokenHash) as any
    if (!row) {
      console.warn('[upload] cookie present but session not found; hash prefix:', tokenHash.slice(0, 8))
    }
    return row || null
  } catch (e) {
    console.error('[upload] getSession error:', e)
    return null
  }
}

export function registerUploadRoutes(app: Hono) {
  app.post('/api/profile/avatar', async (c) => {
    const hasSid = !!getCookie(c, 'sid')
    if (!hasSid) {
      console.warn('[upload] unauthorized: missing sid cookie')
    }
    const sess = await getSession(c)
    if (!sess) {
      console.warn('[upload] unauthorized: session not found or expired')
      return c.json({ error: 'unauthorized' }, 401)
    }
    const form = await c.req.formData().catch(() => null)
    if (!form) return c.json({ error: 'invalid_form' }, 400)
    const file = form.get('file') as File | null
    if (!file) {
      console.warn('[upload] no file field in form')
      return c.json({ error: 'file_required' }, 400)
    }
    const type = file.type || 'application/octet-stream'
    if (!type.startsWith('image/')) {
      console.warn('[upload] rejected non-image content-type:', type)
      return c.json({ error: 'not_image' }, 400)
    }
    const arrayBuf = await file.arrayBuffer()
    const buf = Buffer.from(arrayBuf)
    if (buf.byteLength > 5 * 1024 * 1024) {
      console.warn('[upload] file too large:', buf.byteLength)
      return c.json({ error: 'too_large' }, 413)
    }

    const e = env()
    const key = `avatars/${sess.user_id}/${Date.now()}_${Math.random().toString(36).slice(2)}.${type.split('/')[1] || 'bin'}`
    const host = `${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
    const url = new URL(`https://${host}/${e.R2_BUCKET}/${key}`)

    const shaHex = sha256HexOfBuffer(buf)
    const { headers, authorization } = signAwsV4({
      method: 'PUT',
      url,
      region: e.R2_REGION,
      service: 's3',
      accessKeyId: e.R2_ACCESS_KEY_ID,
      secretAccessKey: e.R2_SECRET_ACCESS_KEY,
      headers: { 'content-type': type },
      payloadSha256: shaHex,
    })

    console.info('[upload] putting to R2:', url.toString(), 'size=', buf.byteLength, 'type=', type)
    const putRes = await fetch(url.toString(), {
      method: 'PUT',
      headers: { ...headers, Authorization: authorization, 'content-type': type },
      body: buf,
    })

    if (!putRes.ok) {
      const text = await putRes.text().catch(() => '')
      console.error('[upload] R2 PUT failed', putRes.status, text)
      return c.json({ error: 'upload_failed', status: putRes.status, body: text }, 502)
    }

    const publicUrl = e.R2_PUBLIC_BASE_URL
      ? `${e.R2_PUBLIC_BASE_URL.replace(/\/$/, '')}/${key}`
      : `/api/media/${encodeURIComponent(key)}`

    try {
      getDb().query('UPDATE users SET avatar_url = ? WHERE id = ?').run(publicUrl, sess.user_id)
    } catch (e) {
      console.error('[upload] failed to update avatar_url in DB:', e)
      return c.json({ error: 'db_update_failed' }, 500)
    }

    return c.json({ ok: true, avatarUrl: publicUrl })
  })

  // Proxy GET for media when bucket is private or no public base URL is configured
  app.get('/api/media/:key{.+}', async (c) => {
    const e = env()
    const raw = c.req.param('key')
    const key = decodeURIComponent(raw)
    if (!e.R2_ACCOUNT_ID || !e.R2_BUCKET) return c.json({ error: 'misconfigured_r2' }, 500)
    const host = `${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
    const url = new URL(`https://${host}/${e.R2_BUCKET}/${key}`)
    const emptySha = sha256HexOfBuffer(Buffer.alloc(0))
    const { headers, authorization } = signAwsV4({
      method: 'GET',
      url,
      region: e.R2_REGION,
      service: 's3',
      accessKeyId: e.R2_ACCESS_KEY_ID,
      secretAccessKey: e.R2_SECRET_ACCESS_KEY,
      headers: {},
      payloadSha256: emptySha,
    })
    const res = await fetch(url.toString(), { headers: { ...headers, Authorization: authorization } })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      console.error('[media] R2 GET failed', res.status, key, text.slice(0, 200))
      return c.notFound()
    }
    const contentType = res.headers.get('content-type') || 'application/octet-stream'
    return new Response(res.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  })
}
