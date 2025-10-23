import type { CreatePostParams, GetFeedParams, LlmCommonEnvelope, LlmResponse } from '../types'
import { parseJsonLenient } from '../util'

type ChatMessage = { role: 'system' | 'user'; content: string }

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
  const schemaSummary = method === 'get_feed'
    ? `Schema:
{
  "upserts": {
    "users": [{"userKey","displayName","avatarUrl","bio","followersCount","followingCount","createdAt"}],
    "posts": [{"postKey","authorKey","text","createdAt","likeCount","repostCount","replyCount","media"}],
    "comments": [],
    "follows": [],
    "notifications": []
  },
  "result": { "postKeys": [string] },
  "updates": { "worldSummary"?: string, "trendingTags"?: [{"tag": string, "score": number}] }
}`
    : `Schema:
{
  "upserts": {
    "users": [{"userKey","displayName","avatarUrl","bio","followersCount","followingCount","createdAt"}],
    "posts": [{"postKey","authorKey","text","createdAt","likeCount","repostCount","replyCount","media"}],
    "comments": [],
    "follows": [],
    "notifications": []
  },
  "result": { "postKey": string, "simulatedEngagement": { "likeCountDelta": number, "replyCountDelta": number } },
  "updates": { "worldSummary"?: string }
}`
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
    '- userKey: use a handle-like slug (stable key). Format: lowercase letters/digits/underscore only, 3–15 chars, start with a letter. Examples: "alex_kim", "curious_echo42", "throwaway_4821".',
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
    'Use timestamps around "now". Use stable keys. Limit posts to pageSize for get_feed. Prefer interestTags when present.',
    'Return ONLY the JSON object for the response. No markdown, no code fences.'
  ].join('\n')

  return [
    `Method: ${method}`,
    'Envelope (inputs):',
    JSON.stringify(envelope, null, 2),
    schemaSummary,
    styleRubric,
    userRubric,
    realRefs,
    examples,
    directives,
  ].join('\n')
}

async function callOpenAI(messages: ChatMessage[], { timeoutMs }: { timeoutMs?: number } = {}) {
  const apiKey = Bun.env.OPENAI_API_KEY
  const model = Bun.env.LLM_MODEL || 'gpt-4o-mini'
  if (!apiKey) throw new Error('OPENAI_API_KEY not set')
  const debug = Bun.env.LLM_DEBUG === '1'
  const effTimeout = typeof timeoutMs === 'number' ? timeoutMs : (Number(Bun.env.LLM_TIMEOUT_MS) || 12000)
  const effMaxOutput = Math.max(256, Number(Bun.env.LLM_MAX_OUTPUT_TOKENS) || 4096)

  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort('timeout'), effTimeout)
  try {
    const start = Date.now()
    if (debug) console.log('[LLM][openai] request', { model, effTimeout, max_tokens: effMaxOutput })
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.3,
        max_tokens: effMaxOutput,
        response_format: { type: 'json_object' },
      }),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      throw new Error(`OpenAI HTTP ${res.status}: ${errText}`)
    }
    const json = await res.json()
    const content = json?.choices?.[0]?.message?.content || ''
    if (debug) console.log('[LLM][openai] response', { ms: Date.now() - start, hasContent: !!content })
    return String(content)
  } finally {
    clearTimeout(t)
  }
}

function extractJson<T>(text: string): T {
  return parseJsonLenient<T>(text)
}

export async function openaiGetFeed(
  input: LlmCommonEnvelope<GetFeedParams>
): Promise<LlmResponse<'get_feed'>> {
  const system = makeSystemPrompt()
  const user = makeUserPrompt('get_feed', input)
  const content = await callOpenAI([
    { role: 'system', content: system },
    { role: 'user', content: user },
  ])
  const parsed = extractJson<LlmResponse<'get_feed'>>(content)
  if (!parsed || !parsed.upserts || !Array.isArray(parsed.upserts.posts) || !parsed.result || !Array.isArray((parsed as any).result.postKeys)) {
    throw new Error('Invalid LLM JSON shape for get_feed')
  }
  return parsed
}

export async function openaiCreatePost(
  input: LlmCommonEnvelope<CreatePostParams>
): Promise<LlmResponse<'create_post'>> {
  const system = makeSystemPrompt()
  const user = makeUserPrompt('create_post', input)
  const content = await callOpenAI([
    { role: 'system', content: system },
    { role: 'user', content: user },
  ])
  const parsed = extractJson<LlmResponse<'create_post'>>(content)
  if (!parsed || !parsed.upserts || !Array.isArray(parsed.upserts.posts) || !parsed.result || typeof (parsed as any).result.postKey !== 'string') {
    throw new Error('Invalid LLM JSON shape for create_post')
  }
  return parsed
}
