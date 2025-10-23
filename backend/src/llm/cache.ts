// Simple in-memory TTL cache suitable for small read endpoints

type Entry<T> = { value: T; expiresAt: number }

export class TtlCache<T = any> {
  private map = new Map<string, Entry<T>>()
  constructor(private defaultTtlMs: number) {}

  get(key: string): T | undefined {
    const e = this.map.get(key)
    if (!e) return undefined
    if (Date.now() >= e.expiresAt) { this.map.delete(key); return undefined }
    return e.value
  }

  set(key: string, val: T, ttlMs?: number) {
    const ttl = Math.max(100, ttlMs || this.defaultTtlMs)
    this.map.set(key, { value: val, expiresAt: Date.now() + ttl })
    // opportunistic cleanup of oldest when size grows
    if (this.map.size > 500) {
      const first = this.map.keys().next().value
      if (first) this.map.delete(first)
    }
  }
}

export function stableKey(obj: any): string {
  const seen = new WeakSet()
  const s = JSON.stringify(obj, (_k, v) => {
    if (v && typeof v === 'object') {
      if (seen.has(v)) return undefined
      seen.add(v)
      return Object.keys(v).sort().reduce((acc: any, k: string) => { acc[k] = (v as any)[k]; return acc }, {})
    }
    return v
  })
  return s
}

const DEFAULT_TTL = Math.max(5000, Number(Bun.env.LLM_CACHE_TTL_MS || 30000))
export const llmCache = new TtlCache<any>(DEFAULT_TTL)

