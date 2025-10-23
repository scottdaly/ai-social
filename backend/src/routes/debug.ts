import type { Hono } from 'hono'
import { getCookie } from 'hono/cookie'
import { base64url } from '../auth/utils'
import { getDb } from '../auth/db'
import { getProviderModelInfo, suggestMaxOutputTokens } from '../llm/modelInfo'
import { readLastLlm } from '../llm/util'

async function getCookieHashPrefix(c: any) {
  const token = getCookie(c, 'sid')
  if (!token) return { hasCookie: false, hashPrefix: null }
  try {
    const hash = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
    return { hasCookie: true, hashPrefix: hash.slice(0, 12) }
  } catch { return { hasCookie: true, hashPrefix: null } }
}

export function registerDebugRoutes(app: Hono) {
  const enabled = Bun.env.NODE_ENV !== 'production' || Bun.env.DEBUG_DEBUG === '1'
  if (!enabled) return

  app.get('/api/debug/whoami', async (c) => {
    const { hasCookie, hashPrefix } = await getCookieHashPrefix(c)
    const db = getDb()
    let session: any = null
    if (hashPrefix) {
      const row = db.query('SELECT s.user_id, u.email, u.avatar_url FROM sessions s JOIN users u ON u.id = s.user_id WHERE substr(s.token_hash,1,12) = ?').get(hashPrefix) as any
      session = row || null
    }
    const headers = {
      origin: c.req.header('origin') || null,
      referer: c.req.header('referer') || null,
      cookiePresent: hasCookie,
      userAgent: c.req.header('user-agent') || null,
    }
    return c.json({ ok: true, hashPrefix, session, headers })
  })

  app.get('/api/debug/cookies', async (c) => {
    const cookieHeader = c.req.header('cookie') || null
    const sid = getCookie(c, 'sid') || null
    let sidHashPrefix: string | null = null
    if (sid) {
      try {
        const hash = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sid)))
        sidHashPrefix = hash.slice(0, 12)
      } catch {}
    }
    return c.json({ cookieHeader, hasSid: !!sid, sidHashPrefix })
  })

  app.get('/api/debug/check-session', async (c) => {
    const sid = getCookie(c, 'sid') || null
    if (!sid) return c.json({ hasSid: false, existsExact: false, rows: [] })
    const db = getDb()
    let hash: string | null = null
    try { hash = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sid))) } catch {}
    if (!hash) return c.json({ hasSid: true, existsExact: false, rows: [] })
    const exact = db.query('SELECT s.id, s.user_id FROM sessions s WHERE token_hash = ?').get(hash) as any
    const rows = db.query('SELECT substr(token_hash,1,12) as token_hash_prefix, id FROM sessions ORDER BY id DESC LIMIT 10').all() as any[]
    return c.json({ hasSid: true, cookieHashPrefix: hash.slice(0,12), existsExact: !!exact, rows })
  })

  app.get('/api/debug/sessions', (c) => {
    const db = getDb()
    const rows = db.query('SELECT s.id, s.user_id, substr(s.token_hash,1,12) as token_hash_prefix, s.created_at, s.expires_at, u.email FROM sessions s JOIN users u ON u.id = s.user_id ORDER BY s.id DESC LIMIT 50').all() as any[]
    return c.json({ count: rows.length, rows })
  })

  app.post('/api/debug/reset-sessions', (c) => {
    const db = getDb()
    db.query('DELETE FROM sessions').run()
    return c.json({ ok: true })
  })

  // LLM connectivity diagnostics (dev-only)
  app.get('/api/debug/llm/health', (c) => {
    const provider = (
      Bun.env.LLM_PROVIDER ||
      (Bun.env.OPENAI_API_KEY ? 'openai' : (Bun.env.GEMINI_API_KEY ? 'gemini' : 'mock'))
    ).toLowerCase()
    return c.json({
      provider,
      hasOpenAIKey: !!Bun.env.OPENAI_API_KEY,
      hasGeminiKey: !!Bun.env.GEMINI_API_KEY,
      openaiModel: Bun.env.LLM_MODEL || 'gpt-4o-mini',
      geminiModel: Bun.env.GEMINI_MODEL || 'gemini-1.5-flash',
      timeoutMs: Number(Bun.env.LLM_TIMEOUT_MS) || null,
      debug: Bun.env.LLM_DEBUG === '1',
      endpoints: {
        openai: 'https://api.openai.com/v1/chat/completions',
        gemini: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'
      }
    })
  })

  // Minimal generation test
  app.get('/api/debug/llm/test/:provider', async (c) => {
    const who = (c.req.param('provider') || '').toLowerCase()
    const modelOpenAI = Bun.env.LLM_MODEL || 'gpt-4o-mini'
    const modelGemini = Bun.env.GEMINI_MODEL || 'gemini-2.5-flash'
    const start = Date.now()
    try {
      if (who === 'openai') {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${Bun.env.OPENAI_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: modelOpenAI,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: 'Return only valid JSON.' },
              { role: 'user', content: 'Return {"ok":true}.' }
            ]
          })
        })
        const text = await res.text().catch(() => '')
        return c.json({ ok: res.ok, status: res.status, ms: Date.now() - start, body: text.slice(0, 800) })
      }
      if (who === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelGemini)}:generateContent`
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': String(Bun.env.GEMINI_API_KEY || '')
          },
          body: JSON.stringify({
            contents: [
              { role: 'user', parts: [{ text: 'Return this exact JSON: {"ok":true}' }] }
            ],
            generationConfig: { responseMimeType: 'application/json' }
          })
        })
        const text = await res.text().catch(() => '')
        return c.json({ ok: res.ok, status: res.status, ms: Date.now() - start, body: text.slice(0, 800) })
      }
      return c.json({ ok: false, error: 'unknown_provider' }, 400)
    } catch (e: any) {
      return c.json({ ok: false, error: String(e), ms: Date.now() - start })
    }
  })

  app.get('/api/debug/llm/ping/:provider', async (c) => {
    const who = (c.req.param('provider') || '').toLowerCase()
    const start = Date.now()
    const ctrl = new AbortController()
    const timeoutMs = Number(Bun.env.LLM_TIMEOUT_MS) || 8000
    const t = setTimeout(() => ctrl.abort('timeout'), timeoutMs)
    try {
      if (who === 'openai') {
        const res = await fetch('https://api.openai.com/v1/models', {
          headers: Bun.env.OPENAI_API_KEY ? { Authorization: `Bearer ${Bun.env.OPENAI_API_KEY}` } : undefined,
          signal: ctrl.signal,
        })
        const body = await res.text().catch(() => '')
        return c.json({ ok: res.ok, status: res.status, ms: Date.now() - start, body: body.slice(0, 500) })
      }
      if (who === 'gemini') {
        const headers = Bun.env.GEMINI_API_KEY ? { 'x-goog-api-key': Bun.env.GEMINI_API_KEY } : undefined
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models`, { signal: ctrl.signal, headers })
        const body = await res.text().catch(() => '')
        return c.json({ ok: res.ok, status: res.status, ms: Date.now() - start, body: body.slice(0, 500) })
      }
      return c.json({ ok: false, error: 'unknown_provider' }, 400)
    } catch (e: any) {
      return c.json({ ok: false, error: String(e), ms: Date.now() - start })
    } finally {
      clearTimeout(t)
    }
  })

  // Show last few raw LLM payloads (dev-only)
  app.get('/api/debug/llm/last', (c) => {
    return c.json({ items: readLastLlm().map((x) => ({ provider: x.provider, method: x.method, when: x.when, preview: x.content.slice(0, 1000) })) })
  })

  // Model capabilities and suggested max tokens
  app.get('/api/debug/llm/model-info', async (c) => {
    try {
      const force = c.req.query('force') === '1'
      const data = await getProviderModelInfo(force)
      const suggestion = suggestMaxOutputTokens(data.info)
      return c.json({ ...data, suggestedMaxOutputTokens: suggestion })
    } catch (e: any) {
      return c.json({ error: String(e) }, 500)
    }
  })
}
