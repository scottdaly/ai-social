import type { MiddlewareHandler } from 'hono'

type Options = {
  windowMs: number
  max: number
}

type Entry = { count: number; resetAt: number }
const buckets = new Map<string, Entry>()

function now() { return Date.now() }

function clientIp(c: any): string {
  const xff = c.req.header('x-forwarded-for') || ''
  if (xff) return xff.split(',')[0].trim()
  const cf = c.req.header('cf-connecting-ip') || ''
  if (cf) return cf
  const xr = c.req.header('x-real-ip') || ''
  if (xr) return xr
  // Fallback to user-agent hash to avoid collapsing everything
  return c.req.header('user-agent') || 'unknown'
}

export function rateLimit(opts: Options): MiddlewareHandler {
  const windowMs = Math.max(1000, opts.windowMs)
  const max = Math.max(1, opts.max)
  return async (c, next) => {
    const ip = clientIp(c)
    const t = now()
    let e = buckets.get(ip)
    if (!e || t >= e.resetAt) {
      e = { count: 0, resetAt: t + windowMs }
      buckets.set(ip, e)
    }
    e.count++
    if (e.count > max) {
      const retryAfter = Math.ceil((e.resetAt - t) / 1000)
      return c.json({ error: 'rate_limited', retryAfter }, 429)
    }
    await next()
  }
}

