export function formatHandle(key: string): string {
  try {
    let s = String(key || '')
    // Drop common prefixes
    s = s.replace(/^(user:|me\.|usr\.|user\.)/i, '')
    // Replace non [a-z0-9_] with underscores
    s = s.toLowerCase().replace(/[^a-z0-9_]+/g, '_')
    // Collapse multiple underscores
    s = s.replace(/_+/g, '_').replace(/^_+|_+$/g, '')
    // Ensure starts with a letter
    if (!/^[a-z]/.test(s)) s = 'u_' + s
    // Trim to typical handle length
    if (s.length > 15) s = s.slice(0, 15).replace(/_+$/,'')
    return s || 'user'
  } catch {
    return 'user'
  }
}

