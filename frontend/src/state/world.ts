export type World = {
  seed: string
  now: string
  worldSummary: string
  interestTags: string[]
  settings: { wholesomeMode: boolean }
}

// Bump key to refresh defaults (interests/personas) for existing users
const KEY = 'world_state_v2'

function randomSeed() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

function defaultWorld(): World {
  return {
    seed: randomSeed(),
    now: new Date().toISOString(),
    worldSummary: 'You are exploring a simulated social feed.',
    // Broader default interests to reduce initial topic bias
    interestTags: ['tech', 'design', 'books', 'sports', 'travel', 'music'],
    settings: { wholesomeMode: true },
  }
}

export function loadWorld(): World {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw)
  } catch {}
  const world = defaultWorld()
  try { localStorage.setItem(KEY, JSON.stringify(world)) } catch {}
  return world
}

export function saveWorld(patch: Partial<World>) {
  let cur: World | null = null
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) cur = JSON.parse(raw)
  } catch {}
  if (!cur) cur = defaultWorld()
  const next: World = {
    ...cur,
    ...patch,
    settings: { ...cur.settings, ...(patch.settings || {}) },
  }
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch {}
}
