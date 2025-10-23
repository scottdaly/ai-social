export function base64url(input: ArrayBuffer | Uint8Array | string) {
  let bytes: Uint8Array
  if (typeof input === 'string') bytes = new TextEncoder().encode(input)
  else bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  let str = Buffer.from(bytes).toString('base64')
  return str.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export function randomId(len = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(len))
  return base64url(bytes)
}

export async function pkceChallenge(verifier: string) {
  const data = new TextEncoder().encode(verifier)
  const buf = await crypto.subtle.digest('SHA-256', data)
  return base64url(new Uint8Array(buf))
}

export function nowIso() { return new Date().toISOString() }

export function addDays(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString()
}
