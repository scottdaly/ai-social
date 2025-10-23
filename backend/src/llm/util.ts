export function parseJsonLenient<T = any>(raw: string): T {
  let text = (raw ?? '').toString()
  const original = text
  // Trim and strip common code fences
  text = text.trim()
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim()
  // Normalize whitespace (avoid raw newlines in strings causing invalid JSON)
  text = text.replace(/\r\n|\r|\n/g, ' ')
  // Normalize smart quotes to straight quotes
  text = text
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u2036]/g, '"')
    .replace(/[\u2018\u2019\u2032\u2035]/g, "'")

  // Try direct parse
  try { return JSON.parse(text) as T } catch {}

  // If the whole content is a quoted JSON string, unquote once and parse again
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    try {
      const unq = JSON.parse(text)
      if (typeof unq === 'string') {
        return JSON.parse(unq) as T
      }
    } catch {}
  }

  // Extract the largest JSON object substring
  {
    // Try to find the first complete, balanced JSON object by scanning braces,
    // ignoring braces inside strings and escaped quotes.
    let depth = 0
    let inString = false
    let escape = false
    let startIdx = -1
    for (let i = 0; i < text.length; i++) {
      const ch = text[i]
      if (inString) {
        if (escape) {
          escape = false
        } else if (ch === '\\') {
          escape = true
        } else if (ch === '"') {
          inString = false
        }
        continue
      }
      if (ch === '"') { inString = true; continue }
      if (ch === '{') {
        if (depth === 0) startIdx = i
        depth++
      } else if (ch === '}') {
        depth--
        if (depth === 0 && startIdx !== -1) {
          const candidate = text.slice(startIdx, i + 1)
          try { return JSON.parse(candidate) as T } catch {}
        }
      }
    }
    // Fallback: use naive first/last brace slice
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start >= 0 && end > start) {
      const slice = text.slice(start, end + 1)
      try { return JSON.parse(slice) as T } catch {}
    }
  }

  // As a last resort, try to fix common trailing commas
  try {
    let fixed = text.replace(/,\s*([}\]])/g, '$1')
    // Balance unmatched closing braces/brackets if the model truncated output
    const openCurly = (fixed.match(/\{/g) || []).length
    const closeCurly = (fixed.match(/\}/g) || []).length
    if (closeCurly < openCurly) fixed = fixed + '}'.repeat(openCurly - closeCurly)
    const openSq = (fixed.match(/\[/g) || []).length
    const closeSq = (fixed.match(/\]/g) || []).length
    if (closeSq < openSq) fixed = fixed + ']'.repeat(openSq - closeSq)
    // Ensure even number of unescaped double quotes
    const unescapedQuotes = (fixed.match(/(?<!\\)"/g) || []).length
    if (unescapedQuotes % 2 === 1) fixed = fixed + '"'
    return JSON.parse(fixed) as T
  } catch {}

  throw new Error('Failed to parse JSON from LLM response: ' + original.slice(0, 200))
}

// Dev-only: keep last raw LLM payloads for inspection
let lastPayloads: { provider: string; method: string; content: string; when: number }[] = []

export function recordLastLlm(provider: string, method: string, content: string) {
  try {
    lastPayloads.unshift({ provider, method, content, when: Date.now() })
    if (lastPayloads.length > 5) lastPayloads = lastPayloads.slice(0, 5)
  } catch {}
}

export function readLastLlm() {
  return lastPayloads
}
