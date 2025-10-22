PRD: LLM-Simulated Social App (React + Vite + Node on VPS)

Document status

    Version: 1.0 (MVP)
    Owner: You
    Goal date (MVP): 3–4 weeks from start
    Target audience: Curious users, developers, researchers

    Product vision

    Build a social media experience powered entirely by an LLM as the “backend.” No traditional database. The Node server only adapts/validates requests to an LLM API and returns structured JSON as if from a real backend.
    The client holds the “world state” (seed, summaries, light indices) to maintain continuity and determinism across sessions.

2. Goals

    Deliver a convincing, low-latency simulated social app: feed, profiles, posting, notifications, search.
    Keep costs low and responses consistent by using compact prompts and deterministic key->ID mapping on the client.
    Be safe-by-default (content guidelines and light moderation) and resilient (JSON validation/repair, caching).
    Be deployable on a single VPS with a Node server; no managed/edge platforms required.

3. Non-goals (MVP)

    No real user accounts, passwords, OAuth, or persistent backend data.
    No image generation or large media uploads (use placeholder images/avatars).
    No fully real-time features (e.g., websockets) beyond basic periodic polling.

4. User personas

    Explorer: wants to experience a novel AI-driven social feed.
    Tinkerer/Developer: wants to inspect requests/responses and modify prompts/schemas.
    Casual user: wants a friendly, safe feed with simple interactions.

5. Core user stories and acceptance criteria

    Onboarding
        As a new user, I can choose interests and a display name.
        Acceptance: App stores a seed, interests, and a small world summary in local storage; first feed loads within 5 seconds P95.

    Home feed
        As a user, I see a plausible feed of posts from simulated accounts and interests.
        Acceptance: Feed returns 10–15 posts, with valid authors, timestamps, and counters; scroll/paginate loads the next page; no JSON or UI errors.

    Profile
        As a user, I can view any simulated profile with avatar, bio, and top posts.
        Acceptance: Profile loads under 3 seconds P95; post list belongs to profile; user IDs are consistent across pages.

    Create post
        As a user, I can create a post and immediately see it in my feed/profile.
        Acceptance: Local optimistic render; server response returns plausible engagements and updates worldSummary.

    Notifications
        As a user, I can view simulated likes/follows/replies since last visit.
        Acceptance: Notifications have valid actors and targets; pagination works; no duplicates.

    Search
        As a user, I can search for posts and users by keywords or tags.
        Acceptance: Results appear under 3 seconds P95; results consistent with seed/interests; no broken links.

    Settings and safety
        As a user, I can toggle “wholesome mode” to bias content tone.
        Acceptance: Model output adheres to content guidelines; unsafe content is filtered or replaced.

6. KPIs / success metrics

    Time to first feed render P95 ≤ 5s (cold), ≤ 3s (warm).
    Error rate: < 2% requests with JSON validation failure after repair.
    Cost per average session (10 calls) ≤ target (configurable; aim for low-cent range).
    Engagement proxy: average 2+ pages of feed per session.

7. Functional requirements

7.1 Client (React + Vite + TS)

    Routing (react-router-dom): /, /profile/:id, /post/:id, /notifications, /search
    Data fetching (TanStack Query)
    Local world state (Zustand): seed, now, interestTags, worldSummary, indices, counts
    Local persistence: localStorage (with optional IndexedDB for caching)
    JSON Validation: zod
    Deterministic IDs: key->id mapping using stable hash (e.g., xxhash or murmur)
    Optional compression for stored summaries: lz-string
    Minimal moderation step (configurable client-side): simple text filter or server-side moderation call
    Dev-only LLM inspector panel (toggleable) to view request/response and token usage

7.2 Node server (VPS-hosted)

    Fastify (or Express) with:
        Endpoints: POST /api/llm/:method (method in {get_feed, get_user, get_post, create_post, get_notifications, search, world_tick})
        Health: GET /api/health
    Responsibilities:
        Validate input with zod; enforce method whitelist and body size limits
        Compose system + developer prompts; attach compact user message with passed params + worldSummary
        Enforce JSON schema responses via provider’s JSON mode if supported; otherwise instruct strictly and validate
        Call LLM provider with timeouts and retry policy
        Return validated JSON or a repaired version; on failure return standardized error
        Rate limiting per IP; CORS for your domain; gzip compression
        Structured logs (pino): latency, token counts, cost estimate, status
        Optional: cache recent responses per (method, params hash) with short TTL (memory or Redis if available) to reduce costs

7.3 LLM provider

    Pluggable (OpenAI, Anthropic, others). Use a small JSON-friendly model for routine calls.
    JSON-only responses; avoid prose.
    Content guardrails in system prompt; optional moderation endpoint for high-risk text.

8. Non-functional requirements

    Performance:
        P95 latency per endpoint ≤ 3s (steady state); ≤ 8s hard timeout
        Token budget per call: prompt ≤ 1.5K tokens, response ≤ 800 tokens
    Reliability:
        Retries: 1 retry with jitter for 5xx or rate-limit
        Graceful fallback: cached feed or last good response
    Security:
        API key only on server; never sent to client
        CORS restricted to your site; rate limit and basic bot protections
        Sanitize user inputs passed to prompts; strip HTML/JS
    Privacy:
        No PII collection beyond optional display name; store locally
        Log redaction for prompts if they could contain user text
    Moderation:
        Strict content policy in system prompt; fallback to safe placeholders if content disallowed

9. Data model (client-owned entities)

    User: { id, userKey, slug, displayName, avatarUrl, bio, followersCount, followingCount, createdAt }
    Post: { id, postKey, authorId, text, media?, createdAt, tags[], likeCount, repostCount, replyCount }
    Comment: { id, commentKey, postId, authorId, text, createdAt, likeCount, parentCommentId? }
    Follow: { followerId, followeeId }
    Notification: { id, type, actorId, targetId, createdAt, read }
    World state: { seed, now, userId, interestTags[], indices{ userKey->id, postKey->id }, worldSummary (<= 600 chars), counts, trendingTags[] }

10. Determinism and dedup

    Ask LLM to return stable keys, not IDs:
        userKey: slug-like “renee.woodworking”
        postKey: “{authorKey}:{yyyy-mm-ddThh:mm}:{ordinal}”
        commentKey: “{postKey}:{authorKey}:{ordinal}”
    Client maps keys to IDs with a stable hash: id = prefix + hash(key)
    Upsert logic ignores duplicates if key already indexed; merges counters conservatively

11. API contract (Node)

    Base: POST /api/llm/:method with JSON body
        Common input: { params: {...}, worldSummary: string, seed: string, now: ISOString, client: { appVersion, platform }, settings: { wholesomeMode: boolean } }
        Common output: { upserts: { users[], posts[], comments[], follows?, notifications? }, result: { ...endpointSpecific }, updates: { worldSummary?, trendingTags? } }
    Methods and specific params:
        get_feed: { userId, page, pageSize, lastSeenAt, interestTags[] }
            result: { postKeys[] }
        get_user: { userKeyOrId }
            result: { userKey, topPostKeys[] }
        get_post: { postKeyOrId }
            result: { postKey, commentKeys[] }
        create_post: { authorId, text, media? }
            result: { postKey, simulatedEngagement: { likeCountDelta, replyCountDelta } }
        get_notifications: { userId, since }
            result: { notificationIds[] | notificationKeys[] }
        search: { query, type?: “all|users|posts”, page, pageSize }
            result: { userKeys[], postKeys[] }
        world_tick: { since, now }
            result: { suggestedEvents[] }

12. JSON schemas and validation

    Define zod schemas for input/output per method.
    Convert zod to JSON Schema for LLM instruction (if provider supports response_format json_schema).
    Validation flow:
        Validate request body on server
        Validate LLM response against zod; if invalid, run one “repair” pass with strict instruction (“return valid JSON only, same schema, no comments”)
        If still invalid, return 502 with a friendly client fallback strategy

13. Prompting strategy

    System prompt (server-fixed, summarized)
        “You are the backend of a simulated social media app. Respond only with a single JSON object that exactly matches the provided schema. Maintain continuity using the provided worldSummary and seed. Reuse stable keys. Keep numbers plausible. Respect content policy (no hate, sexual content, illegal activities, real PII). Keep updates.worldSummary ≤ 600 chars.”
    Developer message
        “Generate concise, realistic data. For feeds, limit to pageSize. Prefer posts relevant to interestTags. Use timestamps around ‘now’. Use stable keys. Do not invent IDs; only keys. No prose outside JSON.”
    User message
        Includes method name, params, current worldSummary, seed, now, user settings, and a few recent keys for continuity.

14. Content safety guidelines (MVP)

    Disallow: hate, harassment, sexual content, doxxing/PII, self-harm instructions, illegal activities
    Tone guidance: default friendly/neutral; “wholesome mode” biases toward supportive/helpful content
    Enforcement order:
        LLM content rules in system prompt
        Optional moderation pass on server (inexpensive classifier) before returning to client
        Client-side filter fallback: replace unsafe text with a safe placeholder

15. Architecture and deployment

15.1 Client stack

    React + Vite + TypeScript
    Libraries: react-router-dom, @tanstack/react-query, zustand, zod, idb-keyval, lz-string, xxhashjs (or similar), nanoid (optional)
    Structure:
        src/lib/llmClient.ts (HTTP client to Node)
        src/lib/schemas.ts (zod schemas shared via openapi-type or manually mirrored)
        src/lib/ids.ts (key->id hashing)
        src/state/worldStore.ts
        src/hooks/useFeed.ts, useUser.ts, usePost.ts
        src/pages/Feed.tsx, Profile.tsx, Post.tsx, Notifications.tsx, Search.tsx, Settings.tsx
        src/components/PostCard.tsx, Composer.tsx, UserChip.tsx, DevInspector.tsx

15.2 Server stack (Node 20+)

    Fastify, fastify-cors, fastify-rate-limit (or rate-limiter-flexible), fastify-compress, pino, zod
    File layout:
        server/index.ts (bootstrap, routes, health)
        server/routes/llm.ts (POST /api/llm/:method)
        server/llm/providers/openai.ts (adapter)
        server/llm/prompts.ts (system/dev prompts)
        server/llm/schemas.ts (zod + json-schema generation)
        server/llm/validate.ts (validation, repair)
        server/middleware/{cors,rateLimit,auth?}.ts
        server/config.ts (env, timeouts, model selection)
        server/logger.ts
    Environment:
        LLM_API_KEY, LLM_PROVIDER, MODEL_NAME, PORT, ORIGIN, RATE_LIMIT, LOG_LEVEL
    Ops:
        Nginx reverse proxy with TLS
        Process manager: pm2 or systemd
        Log rotation, health check endpoint /api/health
        Backups not required (no DB), but keep config backups

15.3 VPS sizing

    Single small instance (e.g., 1–2 vCPU, 1–2 GB RAM) is sufficient initially
    Scale by vertical upgrade and/or simple Node clustering if needed

16. Performance and cost controls

    Default pageSize 10–12; server enforces max 20
    Token budgets: hard cutoffs with truncation in prompts
    Timeouts: 8s hard, 6s soft with graceful UI fallback
    Caching: in-memory LRU cache per (method, paramsHash) TTL 30–60s for read endpoints
    Cost telemetry: log prompt/response token counts; daily rollup

17. Error handling UX

    If LLM fails or JSON invalid after repair:
        Feed: show cached last-good page + banner “Live engine cooling off”
        Profile/Post: show skeleton + retry button
        Composer: keep post locally and retry background; if still failing, mark as “draft”

18. Testing and QA

    Unit tests:
        Key->ID hashing determinism
        Zod schemas validate and narrow as expected
        Prompt builder includes required fields; truncates summaries
    Integration tests:
        Contract tests with fixed seed/now; snapshot LLM responses via mock to ensure stability
        JSON repair path tests
    Load tests:
        Simulate 20–50 concurrent sessions; verify P95 latency and rate-limits behave
    Manual QA:
        Safety red team: attempt to elicit disallowed content; verify mitigation

19. Rollout plan

    Phase 1 (Week 1): Node skeleton, health endpoint, get_feed end-to-end; React shell with feed page and inspector
    Phase 2 (Week 2): Profiles, post detail, create_post (optimistic), deterministic IDs, caching, basic moderation
    Phase 3 (Week 3): Notifications, search, world_tick, settings (wholesome mode), error handling polish, metrics
    Beta: invite small group; gather latency/cost/safety metrics; iterate prompts and schemas

20. Risks and mitigations

    JSON malformation: Strict JSON mode + zod + repair pass; keep schemas simple
    Non-determinism/duplicates: stable keys + client-side key->ID mapping
    Cost spikes: rate limits, caching, small models, page limits, token budgeting
    Prompt injection: sanitize user input before including in prompts; instruction hierarchy enforcing schema-only outputs
    Safety violations: clear policy in system prompt; optional moderation pass; client filter fallback
    Latency: small models, caching, prefetching, short timeouts, minimal worldSummary

21. Open questions

    Which LLM provider/model for MVP? (Choose based on cost/latency and JSON compliance)
    Add lightweight auth to differentiate multiple users on the same VPS? (Optional anonymous session IDs)
    Add SSE streaming later for progressive rendering? (Not needed MVP)
    Keep server fully stateless or add an optional Redis for caching? (Stateless MVP; Redis optional later)

22. Example schemas (shapes, abbreviated)

Request (common envelope)

    { params: object, worldSummary: string, seed: string, now: string, client: { appVersion: string, platform: string }, settings: { wholesomeMode: boolean } }

get_feed response (example)

    { upserts: { users: [ { userKey, displayName, avatarUrl, bio, followersCount, followingCount, createdAt } ], posts: [ { postKey, authorKey, text, media?, createdAt, tags, likeCount, repostCount, replyCount } ], comments: [] }, result: { postKeys: [ "alice.coffee:2025-01-15T09:00:00:1", ... ] }, updates: { worldSummary: "You follow 34 users; trending #coffee", trendingTags: [ { tag: "coffee", score: 42 } ] } }

create_post response (example)

    { upserts: { users: [], posts: [ { postKey, authorKey, text, createdAt, tags, likeCount, replyCount, repostCount } ], comments: [] }, result: { postKey: "me.username:2025-01-15T10:04:00:1", simulatedEngagement: { likeCountDelta: 7, replyCountDelta: 1 } }, updates: { worldSummary: "You posted about pour-over; peers responded positively." } }

23. Content and assets

    Avatars: dicebear seeded with userKey
    Post images (optional): picsum.photos or unsplash with deterministic query built from tags
    Timestamps: near now with slight jitter for plausibility

24. Acceptance for MVP completion

    End-to-end flows working: onboarding, feed pagination, profile view, post creation, notifications, search
    Average P95 latency ≤ 3s; JSON error rate < 2% after repair
    Safety checks enabled and effective in manual tests
    Deployable on VPS with TLS, rate limits, logs, health endpoint
    Docs: runbook for .env, deployment steps, and prompt/schema editing
