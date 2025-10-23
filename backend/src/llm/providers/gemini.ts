import type { CreatePostParams, GetFeedParams, LlmCommonEnvelope, LlmResponse } from '../types'
import { parseJsonLenient, recordLastLlm } from '../util'

function makeSystemPrompt() {
  return [
    'You are the backend of a simulated social media app. Respond ONLY with a single JSON object that exactly matches the provided schema. No prose, no markdown, no comments.',
    'Maintain continuity using worldSummary and seed. Reuse stable keys. Use timestamps around "now". Do not invent IDs—only keys.',
    'Style: No emojis. No hashtags. Avoid clichés like: "truly inspiring", "pure gold", "what a ride", "breathtaking", "highly recommend", "must read", "game changer".',
    'Register mix (post.text): Casual ~65% (lowercase starts, fragments, minimal punctuation; usually no final period; minimal slang; avoid acronyms—prefer plain words; avoid overusing em‑dashes), Mid ~25% (brief, clean, maybe one period), Polished ~10%.',
    'Constraints: post.text < 180 chars. If naming books/apps/events/companies/people, ensure they are real and widely known; if unsure, omit the name.',
    'Diversity: Prefer interestTags when present; otherwise vary across tech, design, music, movies, books, sports, travel, science, finance, productivity, gaming, photography, education, nature, culture, career, startups. Do not overuse the same topics (avoid defaulting to AI/coffee).',
    'Return JSON minified on a single line, ASCII only.'
  ].join(' ')
}

function makeUserPrompt(method: string, envelope: any) {
  const structure = method === 'get_feed'
    ? '{"upserts":{"users":[User],"posts":[Post],"comments":[],"follows":[],"notifications":[]},"result":{"postKeys":[string]},"updates":{"worldSummary"?:string,"trendingTags"?:[{"tag":string,"score":number}]}}'
    : '{"upserts":{"users":[User],"posts":[Post],"comments":[],"follows":[],"notifications":[]},"result":{"postKey":string,"simulatedEngagement":{"likeCountDelta":number,"replyCountDelta":number}},"updates":{"worldSummary"?:string}}'

  const fieldHints = 'User={userKey,displayName,avatarUrl,bio,followersCount,followingCount,createdAt}; Post={postKey,authorKey,text,createdAt,likeCount,repostCount,replyCount,media|null}'
  const styleRubric = [
    'Post.text rubric (must follow):',
    '- No emojis. No hashtags. < 180 chars.',
    '- Register mix: ~65% casual / ~25% mid / ~10% polished.',
    '- Casual: lowercase starts, fragments, minimal punctuation, usually no final period; avoid acronyms (e.g., tbh/ngl/imo/idk/fr/lol/wdyt); prefer plain words (e.g., "honestly", "what do you think"). Use ellipses occasionally. Em‑dash usage should be rare.',
    '- Joiner variety: do not overuse one joiner. Prefer no joiner or simple breaks; ellipses "..." sometimes; em‑dash "—" in < 20% of posts.',
    '- Specificity & stance: Prefer a claim + because + concrete example. If referencing a real book/app/event/company/person, anchor the post to a specific idea, feature, chapter, metric, or trade‑off. Avoid generic summaries or recommendations.',
    '- Avoid generic stems: do not start with "Just finished", "Listening to", "Planning to", "What a ride", "Highly recommend". Use a position or observation instead.',
    '- Avoid clichés: "truly inspiring", "pure gold", "what a ride", "breathtaking", "highly recommend", "must read", "game changer".',
    '- Real references only. If unsure, omit the name.',
  ].join('\n')

  const userRubric = [
    'User naming & handles:',
    '- displayName distribution: ~70% real person names ("First Last"), ~15% abbreviated ("First L."), ~10% single given name ("Mina"), ~5% short moniker (1–2 simple words).',
    '- Avoid title-like or grandiose monikers: do NOT use words like "Globetrotter", "Explorer", "Whisperer", "Master", "Ninja", "Guru", "Wizard", "Maven", "Savant", "Hacker", "Pro", "Enthusiast" as displayName.',
    '- If userKey resembles first_last or firstlast, prefer matching "First Last" displayName; otherwise for pseudonymous keys use a simple 1–2 word display like "Curious Echo" (not a job title).',
    '- Keep displayName <= 24 chars; ASCII; no emojis/hashtags/markdown.',
    '- userKey: use a handle-like slug to identify the user (stable key). Format: lowercase letters/digits/underscore only, 3–15 chars, start with a letter. Examples: "alex_kim", "curious_echo42", "throwaway_4821".',
  ].join('\n')

  const realRefs = [
    'Real references (examples):',
    'tech: React 18, TypeScript, Rust, Postgres, Docker, Next.js',
    'design: Figma, Material Design, Design Systems, A/B testing',
    'books: Dune, Sapiens, Atomic Habits, The Pragmatic Programmer',
    'sports: Premier League, NBA, Tour de France, US Open',
    'travel: Japan Rail Pass, Eurostar, Yosemite, Iceland Ring Road',
    'music: The Beatles, Beyoncé, Tiny Desk, Spotify',
    'movies: Studio Ghibli, A24, IMAX, Rotten Tomatoes',
    'science: NASA, James Webb Telescope, CRISPR, Nature journal',
    'finance: S&P 500, Bitcoin, Federal Reserve, Warren Buffett',
    'productivity: GTD, Pomodoro, Second Brain, Deep Work',
    'gaming: Zelda: Breath of the Wild, Elden Ring, Steam Deck, Switch',
    'photography: Fujifilm X100V, Lightroom, 35mm film, Golden hour',
  ].join('\n')

  const examples = [
    'Good (casual):',
    "kinda over 'inbox zero' honestly it’s a treadmill",
    'dropped 3 tools in my workflow. speed went up. go figure',
    'pomodoro works for focus... the break math is kinda fake, fight me',
    'took eurostar last week — nicer than i expected, not cheap tho',
    'Specific (books):',
    "'Sapiens' nails imagined orders but the 'agriculture trap' point skips famine resilience — tradeoffs matter",
    'Specific (tech): typescript 5.5 predicate guards removed 40 lines in my reducers — fewer unsafe casts',
    'Specific (travel): skip day 1 in tokyo, do kyoto → kanazawa → takayama — better rhythm',
    'Mid:',
    'Lightroom’s masking tools save so much time',
    'Second Brain only works if you review weekly',
    'Polished (rare):',
    'Constraints force clarity; they are not a limitation',
    'Bad (avoid):',
    'What a ride! / Highly recommend! / Pure gold! / Truly inspiring!',
  ].join('\n')

  const directives = [
    'Style Mix: target ~65% casual, ~25% mid, ~10% polished across posts. Prefer fragments and lowercase starts for casual. Do not end every post with a period.',
    'Specificity Mix: ~50% posts should present a stance (claim + because + concrete example), ~30% may ask a pointed question with a visible stance, ~20% can be practical tips/observations.',
    'Joiner Mix: avoid repetitive em‑dash. Use no joiner or short sentences by default; use "..." sometimes; use "—" in < 20% of posts.',
    'Topic Variety: distribute across interestTags and at least 4 distinct general topics when interestTags are empty. Avoid repeating the same adjective or claim across posts.',
    'Use timestamps near now. Stable keys. posts.length == pageSize for get_feed. Only include minimal users referenced by posts.',
    'Return ONLY the JSON object. No markdown.'
  ].join('\n')

  return [
    `Method: ${method}`,
    'Inputs:',
    JSON.stringify(envelope, null, 2),
    `Structure: ${structure}`,
    fieldHints,
    styleRubric,
    userRubric,
    realRefs,
    examples,
    directives,
  ].join('\n')
}

// Minimal JSON Schema for LLM responses (standard JSON Schema form)
const userSchema = {
  type: 'object',
  properties: {
    userKey: { type: 'string' },
    displayName: { type: 'string' },
    avatarUrl: { type: 'string' },
    bio: { type: 'string' },
    followersCount: { type: 'number' },
    followingCount: { type: 'number' },
    createdAt: { type: 'string' },
  },
  required: ['userKey','displayName','avatarUrl','bio','followersCount','followingCount','createdAt']
}

const mediaSchema = {
  anyOf: [
    { type: 'null' },
    { type: 'object', properties: { url: { type: 'string' }, alt: { type: 'string' } }, required: ['url'] }
  ]
}

const postSchema = {
  type: 'object',
  properties: {
    postKey: { type: 'string' },
    authorKey: { type: 'string' },
    text: { type: 'string' },
    createdAt: { type: 'string' },
    likeCount: { type: 'number' },
    repostCount: { type: 'number' },
    replyCount: { type: 'number' },
    media: mediaSchema,
  },
  required: ['postKey','authorKey','text','createdAt','likeCount','repostCount','replyCount']
}

function getFeedResponseSchema() {
  return {
    type: 'object',
    properties: {
      upserts: {
        type: 'object',
        properties: {
          users: { type: 'array', items: userSchema },
          posts: { type: 'array', items: postSchema },
          // Use simple types for unused collections to satisfy Gemini's schema requirements
          comments: { type: 'array', items: { type: 'string' } },
          follows: { type: 'array', items: { type: 'object', properties: { followerKey: { type: 'string' }, followeeKey: { type: 'string' } } } },
          notifications: { type: 'array', items: { type: 'string' } },
        },
        required: ['users','posts','comments']
      },
      result: {
        type: 'object',
        properties: { postKeys: { type: 'array', items: { type: 'string' } } },
        required: ['postKeys']
      },
      updates: {
        type: 'object',
        properties: {
          worldSummary: { type: 'string' },
          trendingTags: { type: 'array', items: { type: 'object', properties: { tag: { type: 'string' }, score: { type: 'number' } }, required: ['tag','score'] } }
        }
      }
    },
    required: ['upserts','result']
  }
}

function createPostResponseSchema() {
  return {
    type: 'object',
    properties: {
      upserts: {
        type: 'object',
        properties: {
          users: { type: 'array', items: userSchema },
          posts: { type: 'array', items: postSchema },
          comments: { type: 'array', items: { type: 'string' } },
          follows: { type: 'array', items: { type: 'object', properties: { followerKey: { type: 'string' }, followeeKey: { type: 'string' } } } },
          notifications: { type: 'array', items: { type: 'string' } },
        },
        required: ['users','posts','comments']
      },
      result: {
        type: 'object',
        properties: {
          postKey: { type: 'string' },
          simulatedEngagement: { type: 'object', properties: { likeCountDelta: { type: 'number' }, replyCountDelta: { type: 'number' } }, required: ['likeCountDelta','replyCountDelta'] }
        },
        required: ['postKey','simulatedEngagement']
      },
      updates: { type: 'object', properties: { worldSummary: { type: 'string' } } }
    },
    required: ['upserts','result']
  }
}

async function callGemini(system: string, user: string, { timeoutMs, responseSchema }: { timeoutMs?: number; responseSchema?: any } = {}) {
  const apiKey = Bun.env.GEMINI_API_KEY
  const model = Bun.env.GEMINI_MODEL || 'gemini-1.5-flash'
  if (!apiKey) throw new Error('GEMINI_API_KEY not set')
  const debug = Bun.env.LLM_DEBUG === '1'
  const effTimeout = typeof timeoutMs === 'number' ? timeoutMs : (Number(Bun.env.LLM_TIMEOUT_MS) || 15000)
  const effMaxOutput = Math.max(256, Number(Bun.env.LLM_MAX_OUTPUT_TOKENS) || 4096)

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort('timeout'), effTimeout)
  try {
    const start = Date.now()
    if (debug) console.log('[LLM][gemini] request', { model, effTimeout, url, maxOutputTokens: effMaxOutput })
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        // Simpler prompt shape for broader compatibility: merge system + user into a single user message
        contents: [
          { role: 'user', parts: [{ text: `${system}\n\n${user}` }] }
        ],
        ...(Bun.env.LLM_SAFETY_RELAX === '1' ? {
          safetySettings: [
            { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
          ],
        } : {}),
        generationConfig: {
          temperature: 0.3,
          responseMimeType: 'application/json',
          maxOutputTokens: effMaxOutput,
          candidateCount: 1,
          ...(responseSchema ? { responseSchema } : {})
        }
      }),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      throw new Error(`Gemini HTTP ${res.status}: ${errText}`)
    }
    const data = await res.json()
    const parts: any[] = data?.candidates?.[0]?.content?.parts || []
    const texts = parts.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean)
    const text = texts.join('')
    const ms = Date.now() - start
    if (debug) console.log('[LLM][gemini] response', { ms, hasText: !!text, parts: parts.length, chars: text.length })
    const content = String(text || JSON.stringify(data))
    if (Bun.env.NODE_ENV !== 'production') recordLastLlm('gemini', 'generateContent', content)
    return content
  } finally {
    clearTimeout(t)
  }
}

function extractJson<T>(text: string): T {
  return parseJsonLenient<T>(text)
}

export async function geminiGetFeed(
  input: LlmCommonEnvelope<GetFeedParams>
): Promise<LlmResponse<'get_feed'>> {
  const system = makeSystemPrompt()
  const attempt = async (pageSize: number) => {
    const env = { ...input, params: { ...input.params, pageSize } }
    const user = makeUserPrompt('get_feed', env)
    const content = await callGemini(system, user, { responseSchema: getFeedResponseSchema() })
    // If Gemini returned API object (no text parts previously), detect MAX_TOKENS and bail for retry
    if (content && content.startsWith('{') && content.includes('"finishReason":"MAX_TOKENS"')) {
      throw new Error('max_tokens')
    }
  const parsed = extractJson<LlmResponse<'get_feed'>>(content)
    if (!parsed || !parsed.upserts || !Array.isArray(parsed.upserts.posts) || !parsed.result || !Array.isArray((parsed as any).result.postKeys)) {
      throw new Error('invalid_shape')
    }
    return parsed
  }

  const initialSize = input.params.pageSize
  try {
    return await attempt(initialSize)
  } catch (e: any) {
    // Retry once with smaller page size if over max tokens or invalid shape
    if (e && (String(e).includes('max_tokens') || String(e).includes('invalid_shape'))) {
      const reduced = Math.max(1, Math.min(initialSize - 1, Math.floor(initialSize * 0.6))) || 1
      if (Bun.env.LLM_DEBUG === '1') console.warn('[LLM][gemini] retrying get_feed with smaller pageSize', { initialSize, reduced })
      const parsed = await attempt(reduced)
      // Ensure result.postKeys length matches reduced size (some models might under-produce)
      if (parsed.result.postKeys.length > reduced) parsed.result.postKeys = parsed.result.postKeys.slice(0, reduced)
      if (parsed.upserts.posts.length > reduced) parsed.upserts.posts = parsed.upserts.posts.slice(0, reduced)
      return parsed
    }
    throw e
  }
}

export async function geminiCreatePost(
  input: LlmCommonEnvelope<CreatePostParams>
): Promise<LlmResponse<'create_post'>> {
  const system = makeSystemPrompt()
  const user = makeUserPrompt('create_post', input)
  const content = await callGemini(system, user, { responseSchema: createPostResponseSchema() })
  const parsed = extractJson<LlmResponse<'create_post'>>(content)
  if (!parsed || !parsed.upserts || !Array.isArray(parsed.upserts.posts) || !parsed.result || typeof (parsed as any).result.postKey !== 'string') {
    throw new Error('Invalid LLM JSON shape for create_post: ' + String(content).slice(0, 200))
  }
  return parsed
}
