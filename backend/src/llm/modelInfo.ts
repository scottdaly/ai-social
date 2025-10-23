type GeminiModelInfo = {
  name: string
  version?: string
  displayName?: string
  inputTokenLimit?: number
  outputTokenLimit?: number
  supportedGenerationMethods?: string[]
}

type OpenAIModelInfo = {
  id: string
  created?: number
  // OpenAI's model endpoint doesn't expose token limits; we'll return unknowns.
}

let cache: { provider: string; model: string; info: any; fetchedAt: number } | null = null

function providerName() {
  return (
    Bun.env.LLM_PROVIDER ||
    (Bun.env.OPENAI_API_KEY ? 'openai' : (Bun.env.GEMINI_API_KEY ? 'gemini' : 'mock'))
  ).toLowerCase()
}

export async function getProviderModelInfo(force = false) {
  const provider = providerName()
  const now = Date.now()
  const ttlMs = Number(Bun.env.LLM_MODELINFO_TTL_MS) || 5 * 60 * 1000

  if (!force && cache && cache.provider === provider && now - cache.fetchedAt < ttlMs) {
    return cache
  }

  if (provider === 'gemini') {
    const model = Bun.env.GEMINI_MODEL || 'gemini-1.5-flash'
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`
    const res = await fetch(url, { headers: { 'x-goog-api-key': String(Bun.env.GEMINI_API_KEY || '') } })
    const info: GeminiModelInfo = await res.json()
    cache = { provider, model, info, fetchedAt: now }
    return cache
  }

  if (provider === 'openai') {
    const model = Bun.env.LLM_MODEL || 'gpt-4o-mini'
    const url = `https://api.openai.com/v1/models/${encodeURIComponent(model)}`
    const res = await fetch(url, { headers: { Authorization: `Bearer ${String(Bun.env.OPENAI_API_KEY || '')}` } })
    const info: OpenAIModelInfo = await res.json()
    cache = { provider, model, info, fetchedAt: now }
    return cache
  }

  cache = { provider, model: 'mock', info: { note: 'mock provider' }, fetchedAt: now }
  return cache
}

export function suggestMaxOutputTokens(info: any): number | null {
  // Prefer env override
  const envOverride = Number(Bun.env.LLM_MAX_OUTPUT_TOKENS)
  if (!Number.isNaN(envOverride) && envOverride > 0) return envOverride

  const provider = providerName()
  if (provider === 'gemini') {
    const cap = Number(info?.outputTokenLimit)
    if (cap && cap > 0) return Math.max(512, Math.min(8192, cap - 512))
    return 4096
  }
  if (provider === 'openai') {
    // OpenAI API doesn't expose token caps via model endpoint; return a conservative default
    return 4096
  }
  return null
}

