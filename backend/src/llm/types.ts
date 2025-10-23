// Common types for the LLM-simulated API

export type LlmCommonEnvelope<P> = {
  params: P
  worldSummary: string
  seed: string
  now: string
  client?: { appVersion?: string; platform?: string }
  settings?: { wholesomeMode?: boolean }
}

// Entities (keys only, IDs derived on client)
export type UserUpsert = {
  userKey: string
  displayName: string
  avatarUrl: string
  bio: string
  followersCount: number
  followingCount: number
  createdAt: string
}

export type PostUpsert = {
  postKey: string
  authorKey: string
  text: string
  createdAt: string
  likeCount: number
  repostCount: number
  replyCount: number
  media?: { url: string; alt?: string } | null
}

export type Upserts = {
  users: UserUpsert[]
  posts: PostUpsert[]
  comments: any[]
  follows?: { followerKey: string; followeeKey: string }[]
  notifications?: any[]
}

export type Updates = {
  worldSummary?: string
  trendingTags?: { tag: string; score: number }[]
}

export type GetFeedParams = {
  userId: string
  page: number
  pageSize: number
  lastSeenAt?: string | null
  interestTags: string[]
}

export type GetFeedResult = { postKeys: string[] }

export type CreatePostParams = {
  authorId: string
  text: string
  media?: { url: string; alt?: string } | null
}

export type CreatePostResult = {
  postKey: string
  simulatedEngagement: { likeCountDelta: number; replyCountDelta: number }
}

export type LlmResponseMap = {
  get_feed: { upserts: Upserts; result: GetFeedResult; updates: Updates }
  create_post: { upserts: Upserts; result: CreatePostResult; updates: Updates }
}

export type LlmResponse<K extends keyof LlmResponseMap> = LlmResponseMap[K]
