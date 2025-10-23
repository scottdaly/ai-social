import type { CreatePostParams, GetFeedParams, LlmCommonEnvelope, LlmResponse } from '../types'

type Rng = () => number

function mulberry32(seed: number): Rng {
  return function () {
    let t = (seed += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function seedNumber(seed: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function pick<T>(rng: Rng, arr: T[]): T { return arr[Math.floor(rng() * arr.length)] }

function sampleTags(rng: Rng, preferred: string[], n: number): string[] {
  const pool = [...new Set([...(preferred || []), 'tech', 'coffee', 'music', 'art', 'books', 'fitness', 'ai', 'coding', 'daily'])]
  const out: string[] = []
  while (out.length < n) {
    const t = pick(rng, pool)
    if (!out.includes(t)) out.push(t)
  }
  return out
}

function slugFromName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')
}

type Persona = 'real' | 'pseudo' | 'anon'

function wordFrom(rng: Rng, words: string[]) { return pick(rng, words) }

function makeUsers(rng: Rng, count: number) {
  const first = ['Alex','Sam','Riley','Taylor','Jordan','Casey','Avery','Drew','Quinn','Jamie','Morgan','Lee','Harper','Cameron','Skyler','Jules','Ari','Sasha','Rowan','Parker','Noah','Mia','Liam','Ella','Evan','Zoe','Mason','Nina','Owen','Lena']
  const last = ['Kim','Patel','Garcia','Nguyen','Rivera','Carter','Brooks','Lopez','Bennett','Morgan','Jenkins','Diaz','Reed','Foster','Wright','Cook','Hughes','Ross','Gray','Ward']
  const nouns = ['sparrow','lantern','byte','ember','atlas','comet','river','studio','pixel','echo','delta','falcon','violet','acorn','harbor','canopy','circuit','thread','notebook','syntax','baseline','signal']
  const adjs = ['silent','urban','lucky','midnight','curious','north','paper','sunny','clever','restless','casual','brisk','candid','plain','soft','split']
  const users: { userKey: string; displayName: string; persona: Persona }[] = []
  for (let i = 0; i < count; i++) {
    const p: Persona = (() => { const r = rng(); return r < 0.5 ? 'real' : r < 0.85 ? 'pseudo' : 'anon' })()
    if (p === 'real') {
      const name = `${pick(rng, first)} ${pick(rng, last)}`
      // Twitter-like handle: first_last or firstlast + optional 2-digit suffix
      const base1 = `${name.split(' ')[0]}_${name.split(' ')[1]}`.toLowerCase()
      const base2 = `${name.split(' ')[0]}${name.split(' ')[1]}`.toLowerCase()
      const base = rng() < 0.6 ? base1 : base2
      const handle = base + (rng() < 0.25 ? String(Math.floor(10 + rng()*89)) : '')
      users.push({ userKey: handle, displayName: name, persona: p })
    } else if (p === 'pseudo') {
      // Pseudonymous handle: adjective_noun with optional 2-digit suffix
      const handle = `${pick(rng, adjs)}_${pick(rng, nouns)}${rng() < 0.4 ? String(Math.floor(10 + rng()*89)) : ''}`
      // DisplayName: either a plausible first name + initial, or a cleaned moniker
      if (rng() < 0.5) {
        const dn = `${pick(rng, first)} ${String.fromCharCode(65 + Math.floor(rng()*26))}.`
        users.push({ userKey: handle, displayName: dn, persona: p })
      } else {
        const parts = handle.split('_')
        const dn = parts.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
        users.push({ userKey: handle, displayName: dn, persona: p })
      }
    } else {
      const handle = `throwaway_${Math.floor(1000 + rng()*8999)}`
      users.push({ userKey: handle, displayName: 'Anonymous', persona: p })
    }
  }
  return users
}

function makeBio(rng: Rng, persona: Persona, topicHint: string) {
  const roles = ['designer','engineer','writer','student','analyst','pm','photographer','researcher','marketer','founder','teacher','nurse','artist']
  const places = ['NYC','Berlin','Austin','London','Toronto','Melbourne','Tokyo','Lisbon','Chicago','Seattle','LA']
  const quirks = ['long walks','tiny keyboards','early flights','weird coffee','spreadsheets','film cameras','trail runs','sci-fi']
  if (persona === 'anon') return 'Here for a short while.'
  if (persona === 'pseudo') return `${pick(rng, roles)}. ${pick(rng, places)}. Likes ${pick(rng, quirks)}.`
  return `${pick(rng, roles)} in ${pick(rng, places)}. Notes on ${topicHint}.`
}

const TOPICS = ['tech','design','music','movies','books','sports','travel','food','science','finance','health','productivity','gaming','photography','education','nature','culture','career','startups']

// Curated real references to avoid fabricated names
const REALS: Record<string, string[]> = {
  tech: ['React 18', 'TypeScript', 'Rust', 'Postgres', 'Docker', 'Next.js'],
  design: ['Figma', 'Material Design', 'Design Systems', 'A/B testing'],
  books: ['Dune', 'Sapiens', 'Atomic Habits', 'The Pragmatic Programmer'],
  sports: ['Premier League', 'NBA', 'Tour de France', 'US Open'],
  travel: ['Japan Rail Pass', 'Eurostar', 'Yosemite', 'Iceland Ring Road'],
  music: ['The Beatles', 'Beyoncé', 'Tiny Desk', 'Spotify'],
  movies: ['Studio Ghibli', 'A24', 'IMAX', 'Rotten Tomatoes'],
  science: ['NASA', 'James Webb Telescope', 'CRISPR', 'Nature journal'],
  finance: ['S&P 500', 'Bitcoin', 'Federal Reserve', 'Warren Buffett'],
  productivity: ['GTD', 'Pomodoro', 'Second Brain', 'Deep Work'],
  gaming: ['Zelda: Breath of the Wild', 'Elden Ring', 'Steam Deck', 'Switch'],
  photography: ['Fujifilm X100V', 'Lightroom', '35mm film', 'Golden hour'],
  education: ['Khan Academy', 'Coursera', 'edX', 'Duolingo'],
  nature: ['Yellowstone', 'Yosemite', 'Grand Canyon', 'PCT'],
  culture: ['The New Yorker', 'TED', 'SXSW', 'Cannes'],
  career: ['LinkedIn', 'One-on-ones', 'FAANG', 'IC vs Manager'],
  startups: ['Y Combinator', 'Product Hunt', 'Sequoia', 'MVP'],
}

function pickTopics(rng: Rng, interestTags: string[], n: number) {
  const pool = Array.from(new Set([...(interestTags||[]), ...TOPICS]))
  const out: string[] = []
  while (out.length < n) {
    const w = pick(rng, pool)
    if (!out.includes(w)) out.push(w)
  }
  return out
}

function postText(rng: Rng, topic: string, persona: Persona) {
  const realRefs = REALS[topic] || []
  const maybeRef = realRefs.length && rng() < 0.35 ? ` (${pick(rng, realRefs)})` : ''
  const bases = [
    () => `Hot take: ${topic} isn’t about doing more, it’s about choosing less${maybeRef}.`,
    () => `A small thing I learned in ${topic} today: focus on the boring parts first${maybeRef}.`,
    () => `Unpopular opinion on ${topic}: constraints are a feature, not a bug${maybeRef}.`,
    () => `Anyone else stuck between two options in ${topic}? What pushed you over the line${maybeRef}?`,
    () => `A year from now you’ll wish you started today. Re: ${topic}${maybeRef}.`,
    () => `I dropped a habit in ${topic} and everything got 10% easier${maybeRef}.`,
    () => `Quick tip for ${topic}: remove one tool before adding a new one${maybeRef}.`,
    () => `Most underrated skill in ${topic}: noticing when you’re guessing${maybeRef}.`,
    () => `Best advice I ignored in ${topic}… then tried… now I recommend it${maybeRef}.`,
  ]
  let base = pick(rng, bases)()
  return stylize(rng, base, topic, persona)
}

// Intentionally no emojis in generated text

function stylize(rng: Rng, text: string, topic: string, persona: Persona): string {
  // Persona influences style randomness
  const casualBias = persona === 'real' ? 0.35 : persona === 'pseudo' ? 0.6 : 0.75
  let s = text

  // Maybe lowercase start or entire text
  if (rng() < casualBias) {
    if (rng() < 0.6) s = s.charAt(0).toLowerCase() + s.slice(1)
    if (rng() < 0.25) s = s.toLowerCase()
  }

  // Maybe drop terminal punctuation
  if (rng() < casualBias) s = s.replace(/[.!?]+$/,'')

  // Avoid acronyms; keep language plain

  // Fragment/choppy style
  if (rng() < casualBias * 0.35) {
    const parts = s.split(/: |, | – | — |\. /)
    if (parts.length > 1) {
      const keep = parts.slice(0, Math.min(parts.length, 3))
      const roll = rng()
      const joiner = roll < 0.6 ? ' ' : roll < 0.85 ? ' ... ' : ' — '
      s = keep.join(joiner)
    }
  }

  // Add a short prompt/question occasionally
  if (rng() < 0.25) s += (rng() < 0.5 ? ' what do you think?' : ' thoughts?')

  // No emojis

  // Trim and enforce length
  s = s.trim()
  if (s.length > 180) s = s.slice(0, 179)
  return s
}

export function mockGetFeed(input: LlmCommonEnvelope<GetFeedParams>): LlmResponse<'get_feed'> {
  // Include a time bucket based on "now" so that refreshing the feed
  // yields new, varied content while remaining deterministic within a short window.
  const nowDate = new Date(input.now)
  const secondBucket = isNaN(nowDate.getTime())
    ? 'now'
    : `${nowDate.getUTCFullYear()}-${String(nowDate.getUTCMonth()+1).padStart(2,'0')}-${String(nowDate.getUTCDate()).padStart(2,'0')}T${String(nowDate.getUTCHours()).padStart(2,'0')}:${String(nowDate.getUTCMinutes()).padStart(2,'0')}:${String(nowDate.getUTCSeconds()).padStart(2,'0')}`
  const seed = `${input.seed}|${secondBucket}|${input.params.page}|${input.params.pageSize}|${(input.params.interestTags||[]).join(',')}`
  const rng = mulberry32(seedNumber(seed))
  const pageSize = input.params.pageSize

  const authors = makeUsers(rng, Math.max(6, Math.ceil(pageSize/2)))
  const topicHint = pickTopics(rng, input.params.interestTags, 1)[0]
  const upsertUsers = authors.map((a) => ({
    userKey: a.userKey,
    displayName: a.displayName,
    avatarUrl: `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(a.userKey)}`,
    bio: makeBio(rng, a.persona, topicHint),
    followersCount: 100 + Math.floor(rng()*5000),
    followingCount: 50 + Math.floor(rng()*1500),
    createdAt: new Date(Date.now() - Math.floor(rng()*1e10)).toISOString(),
  }))

  const topicsPool = pickTopics(rng, input.params.interestTags, 6)
  const posts = Array.from({ length: pageSize }, (_, idx) => {
    const author = pick(rng, authors)
    const createdAt = new Date(new Date(input.now).getTime() - Math.floor(rng()*3.6e6)).toISOString()
    const ordinal = (idx + 1) + (input.params.page - 1)*pageSize
    const postKey = `${author.userKey}:${createdAt}:${ordinal}`
    const topic = pick(rng, topicsPool)
    const text = postText(rng, topic, author.persona)
    return {
      postKey,
      authorKey: author.userKey,
      text,
      createdAt,
      likeCount: Math.floor(5 + rng()*200),
      repostCount: Math.floor(rng()*40),
      replyCount: Math.floor(rng()*60),
      media: null as const,
    }
  })

  const result = {
    upserts: { users: upsertUsers, posts, comments: [], notifications: [], follows: [] },
    result: { postKeys: posts.map(p => p.postKey) },
    updates: {
      worldSummary: `Following ${upsertUsers.length} creators; topics ${topicsPool.slice(0,4).join(' ')}`,
      trendingTags: topicsPool.map((t, i) => ({ tag: t, score: 50 - i*7 + Math.floor(rng()*10) })),
    },
  }
  return result
}

function meAuthorKey(seed: string) {
  const rng = mulberry32(seedNumber(seed))
  const base = ['maker','reader','coder','artist','hiker','brewer']
  return `me.${base[Math.floor(rng()*base.length)]}.${seed.slice(0,6)}`
}

export function mockCreatePost(input: LlmCommonEnvelope<CreatePostParams>): LlmResponse<'create_post'> {
  const now = new Date(input.now).toISOString()
  const authorKey = meAuthorKey(input.seed)
  const text = String(input.params.text || '').slice(0, 400)
  const tagsInText = Array.from(new Set((text.match(/#([a-z0-9_]+)/gi) || []).map(t => t.replace('#','').toLowerCase())))
  const rng = mulberry32(seedNumber(`${input.seed}|${text}|${now}`))
  const tags = tagsInText.length ? tagsInText.slice(0,2) : sampleTags(rng, [], 2)
  const postKey = `${authorKey}:${now}:1`
  const baseLikes = Math.floor(rng()*8)
  const likeDelta = baseLikes + (input.settings?.wholesomeMode ? 3 : 0)
  const replyDelta = Math.floor(rng()*3)

  const upPost = {
    postKey,
    authorKey,
    text,
    createdAt: now,
    likeCount: likeDelta,
    repostCount: 0,
    replyCount: replyDelta,
    media: input.params.media || null,
  }

  const upUser = {
    userKey: authorKey,
    displayName: 'You',
    avatarUrl: `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(authorKey)}`,
    bio: 'Here to explore AI social.',
    followersCount: 1 + Math.floor(rng()*50),
    followingCount: 5 + Math.floor(rng()*100),
    createdAt: new Date(Date.now() - 1000).toISOString(),
  }

  return {
    upserts: { users: [upUser], posts: [upPost], comments: [], follows: [], notifications: [] },
    result: { postKey, simulatedEngagement: { likeCountDelta: likeDelta, replyCountDelta: replyDelta } },
    updates: { worldSummary: `You posted about ${tags.join(' ')}` },
  }
}

// --- Additional mock endpoints ---
export function mockGetUser(input: LlmCommonEnvelope<{ userKeyOrId: string }>) {
  const key = String(input.params.userKeyOrId || 'user.anon')
  const rng = mulberry32(seedNumber(`${input.seed}|${key}`))
  const displayName = (() => {
    const first = ['Alex','Sam','Riley','Jordan','Mina','Ari']
    const last = ['Kim','Patel','Garcia','Nguyen','Diaz','Reed']
    return `${pick(rng, first)} ${pick(rng, last)}`
  })()
  const user = {
    userKey: key,
    displayName,
    avatarUrl: `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(key)}`,
    bio: 'Exploring ideas.',
    followersCount: 100 + Math.floor(rng()*4000),
    followingCount: 50 + Math.floor(rng()*1200),
    createdAt: new Date(Date.now() - Math.floor(rng()*1e10)).toISOString(),
  }
  const topPostKeys: string[] = []
  return { upserts: { users: [user], posts: [], comments: [], follows: [], notifications: [] }, result: { userKey: key, topPostKeys }, updates: {} }
}

export function mockGetPost(input: LlmCommonEnvelope<{ postKeyOrId: string }>) {
  const postKey = String(input.params.postKeyOrId || 'anon:now:1')
  const parts = postKey.split(':')
  const authorKey = parts[0] || 'anon_user'
  const rng = mulberry32(seedNumber(`${input.seed}|${postKey}`))
  const post = {
    postKey,
    authorKey,
    text: postText(rng, pick(rng, TOPICS), 'real'),
    createdAt: new Date(input.now).toISOString(),
    likeCount: Math.floor(5 + rng()*200),
    repostCount: Math.floor(rng()*40),
    replyCount: Math.floor(rng()*60),
    media: null as const,
  }
  const user = {
    userKey: authorKey,
    displayName: 'User',
    avatarUrl: `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(authorKey)}`,
    bio: 'Notes and thoughts.',
    followersCount: 100,
    followingCount: 50,
    createdAt: new Date(Date.now() - 100000).toISOString(),
  }
  return { upserts: { users: [user], posts: [post], comments: [], follows: [], notifications: [] }, result: { postKey, commentKeys: [] }, updates: {} }
}

export function mockGetNotifications(input: LlmCommonEnvelope<{ userId: string; since: string }>) {
  // Simplified: no real notification entities; return empty upserts and a few IDs
  const rng = mulberry32(seedNumber(`${input.seed}|notif|${input.params.since}`))
  const ids = Array.from({ length: Math.floor(1 + rng()*5) }, (_, i) => `n_${Math.floor(rng()*1e9)}_${i}`)
  return { upserts: { users: [], posts: [], comments: [], follows: [], notifications: [] }, result: { notificationIds: ids }, updates: {} }
}

export function mockSearch(input: LlmCommonEnvelope<{ query: string; type?: string; page: number; pageSize: number }>) {
  const rng = mulberry32(seedNumber(`${input.seed}|${input.params.query}|${input.params.page}|${input.params.pageSize}`))
  const users = Array.from({ length: Math.floor(rng()*3) }, () => `user_${Math.floor(rng()*1e6)}`)
  const posts = Array.from({ length: Math.min(5, input.params.pageSize) }, (_, i) => `post_${Math.floor(rng()*1e9)}_${i}`)
  return { upserts: { users: [], posts: [], comments: [], follows: [], notifications: [] }, result: { userKeys: users, postKeys: posts }, updates: {} }
}

export function mockWorldTick(_input: LlmCommonEnvelope<{ since: string; now: string }>) {
  return { upserts: { users: [], posts: [], comments: [], follows: [], notifications: [] }, result: { suggestedEvents: [] }, updates: {} }
}
