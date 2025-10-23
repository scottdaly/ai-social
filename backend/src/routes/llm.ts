import type { Hono } from 'hono'
import { mockGetFeed, mockCreatePost, mockGetUser, mockGetPost, mockGetNotifications, mockSearch, mockWorldTick } from '../llm/providers/mock'
import { openaiGetFeed, openaiCreatePost } from '../llm/providers/openai'
import { geminiGetFeed, geminiCreatePost } from '../llm/providers/gemini'
import type { LlmCommonEnvelope, GetFeedParams, LlmResponse, CreatePostParams, LlmResponseMap } from '../llm/types'
import { z } from 'zod'
import { llmCache, stableKey } from '../llm/cache'
import {
  GetFeedEnvelope,
  GetFeedResponse,
  CreatePostEnvelope,
  CreatePostResponse,
} from '../llm/schemas'

const METHODS = new Set(['get_feed', 'create_post', 'get_user', 'get_post', 'get_notifications', 'search', 'world_tick'])

function parseJsonSafe<T = any>(value: string): T | null {
  try { return JSON.parse(value) as T } catch { return null }
}

export function registerLlmRoutes(app: Hono) {
  function stripEmojis(s: string): string {
    try {
      // Remove common emoji ranges and variation selectors
      return s.replace(/[\uFE0F\u200D]|[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1F5FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
    } catch {
      // Fallback without unicode escapes
      return s
    }
  }

  function hash32(s: string): number {
    let h = 2166136261 >>> 0
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    return h >>> 0
  }

  function rngFrom(seed: string) {
    let state = hash32(seed) || 1
    return function () {
      // xorshift32
      state ^= state << 13; state >>>= 0
      state ^= state >> 17; state >>>= 0
      state ^= state << 5;  state >>>= 0
      return (state >>> 0) / 4294967296
    }
  }

  function casualize(text: string, r: () => number): string {
    let s = text
    // lowercase start or whole
    if (r() < 0.6 && s.length) s = s.charAt(0).toLowerCase() + s.slice(1)
    if (r() < 0.2) s = s.toLowerCase()
    // drop terminal punctuation
    if (r() < 0.6) s = s.replace(/[.!?]+$/,'')
    // Avoid acronyms; keep language plain
    // fragment joiners
    if (r() < 0.25) {
      const parts = s.split(/: |, | – | — |\. /)
      if (parts.length > 1) {
        const keep = parts.slice(0, Math.min(parts.length, 3))
        const roll = r()
        const joiner = roll < 0.6 ? ' ' : roll < 0.85 ? ' ... ' : ' — '
        s = keep.join(joiner)
      }
    }
    // short question tail sometimes
    if (r() < 0.25) s += (r() < 0.5 ? ' what do you think?' : ' thoughts?')
    // enforce constraints
    s = s.replace(/#[^\s#]+/g, '') // no hashtags
    s = stripEmojis(s) // no emojis
    s = s.trim()
    if (s.length > 180) s = s.slice(0, 179)
    return s
  }

  function sanitizeResponse<K extends keyof LlmResponseMap>(resp: any, { casualizePosts }: { casualizePosts: boolean }): any {
    try {
      if (resp && (resp as any).upserts && Array.isArray((resp as any).upserts.posts)) {
        for (const p of (resp as any).upserts.posts) {
          if (typeof p.text === 'string') {
            let t = stripEmojis(p.text)
            if (casualizePosts && p && typeof p.authorKey === 'string' && typeof p.postKey === 'string') {
              // 65% chance to casualize, deterministic per post
              const r = rngFrom(`${p.authorKey}|${p.postKey}`)
              const chance = r()
              if (chance < 0.65) t = casualize(t, r)
            }
            p.text = t
          }
        }
      }
      if (resp && (resp as any).updates && typeof (resp as any).updates.worldSummary === 'string') {
        (resp as any).updates.worldSummary = stripEmojis((resp as any).updates.worldSummary)
      }
    } catch {}
    return resp
  }
  app.post('/api/llm/:method', async (c) => {
    const method = c.req.param('method')
    if (!METHODS.has(method)) return c.json({ error: 'unknown_method' }, 404)

    const body = await c.req.text()
    if (body && body.length > (Number(Bun.env.LLM_BODY_MAX || 64 * 1024))) {
      return c.json({ error: 'body_too_large' }, 413)
    }
    const json = parseJsonSafe<LlmCommonEnvelope<any>>(body)
    if (!json || typeof json !== 'object') return c.json({ error: 'invalid_json' }, 400)

    // Light input checking for MVP
    const seed = String(json.seed || '')
    const now = String(json.now || new Date().toISOString())
    const worldSummary = typeof json.worldSummary === 'string' ? json.worldSummary.slice(0, 300) : ''
    const settings = json.settings && typeof json.settings === 'object' ? json.settings : { wholesomeMode: true }

    const provider = (
      Bun.env.LLM_PROVIDER ||
      (Bun.env.OPENAI_API_KEY ? 'openai' : (Bun.env.GEMINI_API_KEY ? 'gemini' : 'mock'))
    ).toLowerCase()

    if (method === 'get_feed') {
      const parsedEnv = GetFeedEnvelope.safeParse(json)
      if (!parsedEnv.success) {
        return c.json({ error: 'invalid_input', issues: Bun.env.NODE_ENV !== 'production' ? parsedEnv.error.issues : undefined }, 400)
      }
      const envIn = parsedEnv.data
      const params = envIn.params as GetFeedParams
      const page = Math.max(1, Math.min(Number(params.page) || 1, 50))
      const reqPageSize = Math.max(1, Math.min(Number(params.pageSize) || 10, 20))
      const pageSizeCap = Math.max(1, Math.min(Number(Bun.env.LLM_PAGE_SIZE_MAX) || 8, 30))
      const pageSize = Math.min(reqPageSize, pageSizeCap)
      const interestTags = Array.isArray(params.interestTags) ? params.interestTags.slice(0, 10).map(String) : []
      const userId = String(params.userId || 'me')

      const envelope: LlmCommonEnvelope<GetFeedParams> = {
        seed,
        now,
        worldSummary,
        settings,
        params: { userId, page, pageSize, lastSeenAt: params.lastSeenAt || null, interestTags },
      }

      // Cache key for read endpoint
      const cacheKey = 'get_feed:' + stableKey(envelope)
      const cached = llmCache.get(cacheKey)
      if (cached) return c.json(cached)

      if (provider === 'openai') {
        try {
          const response = await openaiGetFeed(envelope)
          const sanitized = sanitizeResponse(response, { casualizePosts: true })
          const out = GetFeedResponse.safeParse(sanitized)
          if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
          llmCache.set(cacheKey, out.data)
          return c.json(out.data)
        } catch (e: any) {
          console.error('openai get_feed failed:', e)
          return c.json({ error: 'llm_failed', detail: Bun.env.NODE_ENV !== 'production' ? String(e) : undefined }, 502)
        }
      }
      if (provider === 'gemini') {
        try {
          const response = await geminiGetFeed(envelope)
          const sanitized = sanitizeResponse(response, { casualizePosts: true })
          const out = GetFeedResponse.safeParse(sanitized)
          if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
          llmCache.set(cacheKey, out.data)
          return c.json(out.data)
        } catch (e: any) {
          console.error('gemini get_feed failed:', e)
          return c.json({ error: 'llm_failed', detail: Bun.env.NODE_ENV !== 'production' ? String(e) : undefined }, 502)
        }
      }

      // Explicit mock provider
      const response: LlmResponse<'get_feed'> = mockGetFeed(envelope)
      const sanitized = sanitizeResponse(response, { casualizePosts: true })
      const out = GetFeedResponse.safeParse(sanitized)
      if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
      llmCache.set(cacheKey, out.data)
      return c.json(out.data)
    }

    if (method === 'create_post') {
      const parsedEnv = CreatePostEnvelope.safeParse(json)
      if (!parsedEnv.success) {
        return c.json({ error: 'invalid_input', issues: Bun.env.NODE_ENV !== 'production' ? parsedEnv.error.issues : undefined }, 400)
      }
      const envIn = parsedEnv.data
      const params = (envIn.params || {}) as CreatePostParams
      const text = (params.text || '').toString().slice(0, 500)
      const authorId = (params.authorId || 'me').toString()
      const media = params.media && typeof params.media === 'object' ? params.media : null
      const envelope: LlmCommonEnvelope<CreatePostParams> = {
        seed,
        now,
        worldSummary,
        settings,
        params: { authorId, text, media },
      }
      if (provider === 'openai') {
        try {
          const response = await openaiCreatePost(envelope)
          const sanitized = sanitizeResponse(response, { casualizePosts: false })
          const out = CreatePostResponse.safeParse(sanitized)
          if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
          return c.json(out.data)
        } catch (e: any) {
          console.error('openai create_post failed:', e)
          return c.json({ error: 'llm_failed', detail: Bun.env.NODE_ENV !== 'production' ? String(e) : undefined }, 502)
        }
      }
      if (provider === 'gemini') {
        try {
          const response = await geminiCreatePost(envelope)
          const sanitized = sanitizeResponse(response, { casualizePosts: false })
          const out = CreatePostResponse.safeParse(sanitized)
          if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
          return c.json(out.data)
        } catch (e: any) {
          console.error('gemini create_post failed:', e)
          return c.json({ error: 'llm_failed', detail: Bun.env.NODE_ENV !== 'production' ? String(e) : undefined }, 502)
        }
      }
      const response: LlmResponse<'create_post'> = mockCreatePost(envelope)
      const sanitized = sanitizeResponse(response, { casualizePosts: false })
      const out = CreatePostResponse.safeParse(sanitized)
      if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
      return c.json(out.data)
    }

    // get_user
    if (method === 'get_user') {
      const { GetUserEnvelope, GetUserResponse } = await import('../llm/schemas')
      const parsedEnv = GetUserEnvelope.safeParse(json)
      if (!parsedEnv.success) return c.json({ error: 'invalid_input' }, 400)
      const envelope = parsedEnv.data
      const cacheKey = 'get_user:' + stableKey(envelope)
      const cached = llmCache.get(cacheKey)
      if (cached) return c.json(cached)
      if (provider === 'openai' || provider === 'gemini') return c.json({ error: 'not_implemented' }, 501)
      const response = mockGetUser(envelope as any)
      const out = GetUserResponse.safeParse(response)
      if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
      llmCache.set(cacheKey, out.data)
      return c.json(out.data)
    }

    // get_post
    if (method === 'get_post') {
      const { GetPostEnvelope, GetPostResponse } = await import('../llm/schemas')
      const parsedEnv = GetPostEnvelope.safeParse(json)
      if (!parsedEnv.success) return c.json({ error: 'invalid_input' }, 400)
      const envelope = parsedEnv.data
      const cacheKey = 'get_post:' + stableKey(envelope)
      const cached = llmCache.get(cacheKey)
      if (cached) return c.json(cached)
      if (provider === 'openai' || provider === 'gemini') return c.json({ error: 'not_implemented' }, 501)
      const response = mockGetPost(envelope as any)
      const out = GetPostResponse.safeParse(response)
      if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
      llmCache.set(cacheKey, out.data)
      return c.json(out.data)
    }

    // get_notifications
    if (method === 'get_notifications') {
      const { GetNotificationsEnvelope, GetNotificationsResponse } = await import('../llm/schemas')
      const parsedEnv = GetNotificationsEnvelope.safeParse(json)
      if (!parsedEnv.success) return c.json({ error: 'invalid_input' }, 400)
      const envelope = parsedEnv.data
      const cacheKey = 'get_notifications:' + stableKey(envelope)
      const cached = llmCache.get(cacheKey)
      if (cached) return c.json(cached)
      if (provider === 'openai' || provider === 'gemini') return c.json({ error: 'not_implemented' }, 501)
      const response = mockGetNotifications(envelope as any)
      const out = GetNotificationsResponse.safeParse(response)
      if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
      llmCache.set(cacheKey, out.data)
      return c.json(out.data)
    }

    // search
    if (method === 'search') {
      const { SearchEnvelope, SearchResponse } = await import('../llm/schemas')
      const parsedEnv = SearchEnvelope.safeParse(json)
      if (!parsedEnv.success) return c.json({ error: 'invalid_input' }, 400)
      const envelope = parsedEnv.data
      const cacheKey = 'search:' + stableKey(envelope)
      const cached = llmCache.get(cacheKey)
      if (cached) return c.json(cached)
      if (provider === 'openai' || provider === 'gemini') return c.json({ error: 'not_implemented' }, 501)
      const response = mockSearch(envelope as any)
      const out = SearchResponse.safeParse(response)
      if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
      llmCache.set(cacheKey, out.data)
      return c.json(out.data)
    }

    // world_tick
    if (method === 'world_tick') {
      const { WorldTickEnvelope, WorldTickResponse } = await import('../llm/schemas')
      const parsedEnv = WorldTickEnvelope.safeParse(json)
      if (!parsedEnv.success) return c.json({ error: 'invalid_input' }, 400)
      const envelope = parsedEnv.data
      const cacheKey = 'world_tick:' + stableKey(envelope)
      const cached = llmCache.get(cacheKey)
      if (cached) return c.json(cached)
      if (provider === 'openai' || provider === 'gemini') return c.json({ error: 'not_implemented' }, 501)
      const response = mockWorldTick(envelope as any)
      const out = WorldTickResponse.safeParse(response)
      if (!out.success) return c.json({ error: 'invalid_llm_json' }, 502)
      llmCache.set(cacheKey, out.data)
      return c.json(out.data)
    }

    return c.json({ error: 'not_implemented' }, 501)
  })
}
