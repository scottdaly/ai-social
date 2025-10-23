import { z } from 'zod'

// Common primitives
const Media = z.object({ url: z.string().min(1), alt: z.string().optional() }).strict()
  .nullable()

export const UserUpsert = z.object({
  userKey: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.string().min(1),
  bio: z.string().default(''),
  followersCount: z.coerce.number().nonnegative(),
  followingCount: z.coerce.number().nonnegative(),
  createdAt: z.string().min(1),
}).strict()

export const PostUpsert = z.object({
  postKey: z.string().min(1),
  authorKey: z.string().min(1),
  text: z.string().min(1),
  createdAt: z.string().min(1),
  likeCount: z.coerce.number().nonnegative(),
  repostCount: z.coerce.number().nonnegative(),
  replyCount: z.coerce.number().nonnegative(),
  media: Media.optional(),
}).strict()

export const Upserts = z.object({
  users: z.array(UserUpsert),
  posts: z.array(PostUpsert),
  comments: z.array(z.any()),
  follows: z.array(z.object({ followerKey: z.string(), followeeKey: z.string() }).strict()).optional().default([]),
  notifications: z.array(z.any()).optional().default([]),
}).strict()

export const Updates = z.object({
  worldSummary: z.string().max(600).optional(),
  trendingTags: z.array(z.object({ tag: z.string(), score: z.coerce.number() }).strict()).optional(),
}).strict()

// Envelopes
export const CommonEnvelopeBase = z.object({
  worldSummary: z.string().max(600).default(''),
  seed: z.string().min(1),
  now: z.string().min(1),
  client: z.object({ appVersion: z.string().optional(), platform: z.string().optional() }).partial().default({}),
  settings: z.object({ wholesomeMode: z.coerce.boolean().default(true) }).partial().default({}),
}).strict()

// get_feed
export const GetFeedParams = z.object({
  userId: z.string().min(1),
  page: z.coerce.number().int().min(1),
  pageSize: z.coerce.number().int().min(1).max(50),
  lastSeenAt: z.string().nullable().optional(),
  interestTags: z.array(z.string()).max(20).default([]),
}).strict()

export const GetFeedEnvelope = CommonEnvelopeBase.extend({ params: GetFeedParams })

export const GetFeedResult = z.object({ postKeys: z.array(z.string()) }).strict()

export const GetFeedResponse = z.object({
  upserts: Upserts,
  result: GetFeedResult,
  updates: Updates.optional().default({}),
}).strict()

// create_post
export const CreatePostParams = z.object({
  authorId: z.string().min(1),
  text: z.string().min(1).max(500),
  media: z.object({ url: z.string().min(1), alt: z.string().optional() }).strict().nullable().optional(),
}).strict()

export const CreatePostEnvelope = CommonEnvelopeBase.extend({ params: CreatePostParams })

export const CreatePostResult = z.object({
  postKey: z.string().min(1),
  simulatedEngagement: z.object({ likeCountDelta: z.coerce.number(), replyCountDelta: z.coerce.number() }).strict(),
}).strict()

export const CreatePostResponse = z.object({
  upserts: Upserts,
  result: CreatePostResult,
  updates: z.object({ worldSummary: z.string().max(600).optional() }).strict().optional().default({}),
}).strict()

export type TGetFeedEnvelope = z.infer<typeof GetFeedEnvelope>
export type TCreatePostEnvelope = z.infer<typeof CreatePostEnvelope>
export type TGetFeedResponse = z.infer<typeof GetFeedResponse>
export type TCreatePostResponse = z.infer<typeof CreatePostResponse>

// Additional endpoints (PRD)

// get_user
export const GetUserParams = z.object({ userKeyOrId: z.string().min(1) }).strict()
export const GetUserEnvelope = CommonEnvelopeBase.extend({ params: GetUserParams })
export const GetUserResult = z.object({ userKey: z.string(), topPostKeys: z.array(z.string()).default([]) }).strict()
export const GetUserResponse = z.object({ upserts: Upserts, result: GetUserResult, updates: Updates.optional().default({}) }).strict()

// get_post
export const GetPostParams = z.object({ postKeyOrId: z.string().min(1) }).strict()
export const GetPostEnvelope = CommonEnvelopeBase.extend({ params: GetPostParams })
export const GetPostResult = z.object({ postKey: z.string(), commentKeys: z.array(z.string()).default([]) }).strict()
export const GetPostResponse = z.object({ upserts: Upserts, result: GetPostResult, updates: Updates.optional().default({}) }).strict()

// get_notifications
export const GetNotificationsParams = z.object({ userId: z.string().min(1), since: z.string().min(1) }).strict()
export const GetNotificationsEnvelope = CommonEnvelopeBase.extend({ params: GetNotificationsParams })
export const GetNotificationsResult = z.object({ notificationIds: z.array(z.string()).default([]) }).strict()
export const GetNotificationsResponse = z.object({ upserts: Upserts, result: GetNotificationsResult, updates: Updates.optional().default({}) }).strict()

// search
export const SearchParams = z.object({
  query: z.string().min(1),
  type: z.enum(['all','users','posts']).optional().default('all'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(20).default(10),
}).strict()
export const SearchEnvelope = CommonEnvelopeBase.extend({ params: SearchParams })
export const SearchResult = z.object({ userKeys: z.array(z.string()).default([]), postKeys: z.array(z.string()).default([]) }).strict()
export const SearchResponse = z.object({ upserts: Upserts, result: SearchResult, updates: Updates.optional().default({}) }).strict()

// world_tick
export const WorldTickParams = z.object({ since: z.string().min(1), now: z.string().min(1) }).strict()
export const WorldTickEnvelope = CommonEnvelopeBase.extend({ params: WorldTickParams })
export const WorldTickResult = z.object({ suggestedEvents: z.array(z.string()).default([]) }).strict()
export const WorldTickResponse = z.object({ upserts: Upserts, result: WorldTickResult, updates: Updates.optional().default({}) }).strict()
