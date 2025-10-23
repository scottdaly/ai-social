import { loadWorld, saveWorld } from '../state/world'

type CommonEnvelope<P> = {
  params: P
  worldSummary: string
  seed: string
  now: string
  client: { appVersion: string; platform: string }
  settings: { wholesomeMode: boolean }
}

type GetFeedParams = {
  userId: string
  page: number
  pageSize: number
  lastSeenAt?: string | null
  interestTags: string[]
}

type UserUpsert = {
  userKey: string
  displayName: string
  avatarUrl: string
  bio: string
  followersCount: number
  followingCount: number
  createdAt: string
}

type PostUpsert = {
  postKey: string
  authorKey: string
  text: string
  createdAt: string
  likeCount: number
  repostCount: number
  replyCount: number
  media?: { url: string; alt?: string } | null
}

type GetFeedResponse = {
  upserts: { users: UserUpsert[]; posts: PostUpsert[]; comments: any[] }
  result: { postKeys: string[] }
  updates: { worldSummary?: string; trendingTags?: { tag: string; score: number }[] }
}

async function postJson<T>(path: string, body: any): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export async function getFeed(page = 1, pageSize = 10): Promise<GetFeedResponse> {
  const world = loadWorld()
  const envelope: CommonEnvelope<GetFeedParams> = {
    params: { userId: 'me', page, pageSize, lastSeenAt: null, interestTags: world.interestTags },
    worldSummary: world.worldSummary,
    seed: world.seed,
    now: new Date().toISOString(),
    client: { appVersion: '0.0.1', platform: 'web' },
    settings: world.settings,
  }
  const data = await postJson<GetFeedResponse>('/api/llm/get_feed', envelope)
  if (data?.updates?.worldSummary) saveWorld({ worldSummary: data.updates.worldSummary })
  return data
}

type Media = { url: string; alt?: string }
type CreatePostParams = { authorId: string; text: string; media?: Media | null }
type CreatePostResponse = {
  upserts: { users: UserUpsert[]; posts: PostUpsert[]; comments: any[] }
  result: { postKey: string; simulatedEngagement: { likeCountDelta: number; replyCountDelta: number } }
  updates: { worldSummary?: string }
}

export async function createPost(text: string, media?: Media | null): Promise<CreatePostResponse> {
  const world = loadWorld()
  const envelope: CommonEnvelope<CreatePostParams> = {
    params: { authorId: 'me', text, media: media ?? null },
    worldSummary: world.worldSummary,
    seed: world.seed,
    now: new Date().toISOString(),
    client: { appVersion: '0.0.1', platform: 'web' },
    settings: world.settings,
  }
  const data = await postJson<CreatePostResponse>('/api/llm/create_post', envelope)
  if (data?.updates?.worldSummary) saveWorld({ worldSummary: data.updates.worldSummary })
  return data
}
