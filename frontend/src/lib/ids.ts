// Simple deterministic key->id hashing using djb2 variant
export function hash32(input: string): number {
  let h = 5381
  for (let i = 0; i < input.length; i++) h = (h * 33) ^ input.charCodeAt(i)
  return h >>> 0
}

export function idFromKey(key: string, prefix: 'usr' | 'pst' | 'cmt' = 'pst'): string {
  const n = hash32(key).toString(16).padStart(8, '0')
  return `${prefix}_${n}`
}

