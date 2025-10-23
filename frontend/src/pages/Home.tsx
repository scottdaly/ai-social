import { useEffect, useMemo, useState } from 'react'
import { createPost, getFeed } from '../lib/llmClient'
import { idFromKey } from '../lib/ids'
import { loadWorld } from '../state/world'
import { Heart, Repeat2, MessageCircle } from 'lucide-react'
import Composer from '../components/Composer'
import { formatHandle } from '../lib/handles'
import { formatRelative } from '../lib/time'
import Modal from '../components/Modal'
import { useAuth } from '../contexts/auth'

type Media = { url: string; alt?: string }
type FeedItem = {
  id: string
  author: { id: string; name: string; avatar: string; handle: string }
  text: string
  createdAt: string
  likeCount: number
  repostCount: number
  replyCount: number
  pending?: boolean
  media?: Media | null
  liked?: boolean
}

export default function Home() {
  const { user } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<FeedItem[]>([])
  const [page, setPage] = useState(1)

  const world = useMemo(() => loadWorld(), [])
  const [showLoginPrompt, setShowLoginPrompt] = useState(false)
  const [lastLikedId, setLastLikedId] = useState<string | null>(null)
  const [likedSet, setLikedSet] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('liked_posts_v1')
      return new Set<string>(raw ? JSON.parse(raw) : [])
    } catch { return new Set<string>() }
  })

  function persistLikes(next: Set<string>) {
    try { localStorage.setItem('liked_posts_v1', JSON.stringify(Array.from(next))) } catch {}
  }

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    // Request a larger page size to populate the feed more fully
    getFeed(page, 15)
      .then((res) => {
        if (!alive) return
        const byUserKey = new Map(res.upserts.users.map(u => [u.userKey, u]))
        const mapped = res.upserts.posts.map((p) => {
          const u = byUserKey.get(p.authorKey)
          return {
            id: idFromKey(p.postKey, 'pst'),
            author: {
              id: idFromKey(p.authorKey, 'usr'),
              name: u?.displayName || p.authorKey,
              avatar: u?.avatarUrl || '/avatar-placeholder.svg',
              handle: formatHandle(p.authorKey),
            },
            text: p.text,
            createdAt: p.createdAt,
            likeCount: p.likeCount,
            repostCount: p.repostCount,
            replyCount: p.replyCount,
            liked: likedSet.has(idFromKey(p.postKey, 'pst')),
          }
        })
        setItems((prev) => page === 1 ? mapped : [...prev, ...mapped])
      })
      .catch(() => setError('Error loading posts'))
      .finally(() => setLoading(false))
    return () => { alive = false }
  }, [page])

  async function handlePost(payload: { text: string; media?: Media | null }) {
    if (!user) { setShowLoginPrompt(true); return }
    const content = payload.text
    const now = new Date().toISOString()
  const tmp: FeedItem = {
    id: 'tmp_' + Date.now(),
      author: {
        id: idFromKey(world.seed, 'usr'),
        name: 'You',
        avatar: '/avatar-placeholder.svg',
        handle: formatHandle('you'),
      },
    text: content,
    createdAt: now,
    likeCount: 0,
    repostCount: 0,
    replyCount: 0,
    pending: true,
    media: payload.media || null,
  }
    setItems((prev) => [tmp, ...prev])
    try {
      const res = await createPost(content, payload.media || null)
      const byUserKey = new Map(res.upserts.users.map(u => [u.userKey, u]))
      const p = res.upserts.posts[0]
      if (p) {
        const u = byUserKey.get(p.authorKey)
        const item: FeedItem = {
          id: idFromKey(p.postKey, 'pst'),
          author: {
            id: idFromKey(p.authorKey, 'usr'),
            name: u?.displayName || 'You',
            avatar: u?.avatarUrl || '/avatar-placeholder.svg',
            handle: formatHandle(p.authorKey),
          },
          text: p.text,
          createdAt: p.createdAt,
          likeCount: p.likeCount,
          repostCount: p.repostCount,
          replyCount: p.replyCount,
          pending: false,
          media: p.media || null,
          liked: false,
        }
        setItems((prev) => [item, ...prev.filter(it => it.id !== tmp.id)])

        // Persist to "my posts" for the profile page
        try {
          const raw = localStorage.getItem('my_posts_v1')
          const arr = raw ? JSON.parse(raw) : []
          arr.unshift({
            id: item.id,
            text: item.text,
            createdAt: item.createdAt,
            likeCount: item.likeCount,
            repostCount: item.repostCount,
            replyCount: item.replyCount,
            media: item.media || null,
          })
          localStorage.setItem('my_posts_v1', JSON.stringify(arr))
        } catch {}
      }
    } catch (err) {
      // revert optimistic insert on failure
      setItems((prev) => prev.filter(it => it.id !== tmp.id))
      setError(String(err))
    }
  }

  function toggleLike(postId: string) {
    if (!user) { setShowLoginPrompt(true); return }
    setItems((prev) => prev.map(it => {
      if (it.id !== postId) return it
      const liked = !it.liked
      return { ...it, liked, likeCount: it.likeCount + (liked ? 1 : -1) }
    }))
    setLikedSet((prev) => {
      const next = new Set(prev)
      if (next.has(postId)) next.delete(postId); else next.add(postId)
      persistLikes(next)
      return next
    })
    // trigger pop animation when liking
    const nowLiked = !likedSet.has(postId)
    if (nowLiked) {
      setLastLikedId(postId)
      setTimeout(() => setLastLikedId((cur) => (cur === postId ? null : cur)), 250)
    }
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">

      <Composer onSubmit={handlePost} />

      {loading && (
        <ul className="space-y-4 mb-4" aria-hidden>
          {Array.from({ length: 5 }).map((_, i) => (
            <li key={i} className="bg-card rounded-lg p-4 shadow-sm animate-pulse">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-8 h-8 rounded-full bg-muted" />
                <div className="flex-1">
                  <div className="h-3 w-32 bg-muted rounded mb-2" />
                  <div className="h-2 w-24 bg-muted rounded" />
                </div>
              </div>
              <div className="h-3 w-full bg-muted rounded mb-2" />
              <div className="h-3 w-5/6 bg-muted rounded mb-2" />
              <div className="h-3 w-2/3 bg-muted rounded" />
              <div className="flex items-center gap-4 mt-3">
                <div className="h-4 w-10 bg-muted rounded" />
                <div className="h-4 w-10 bg-muted rounded" />
                <div className="h-4 w-10 bg-muted rounded" />
              </div>
            </li>
          ))}
        </ul>
      )}

      {items.length === 0 && !loading && !error && (
        <div className="text-muted-foreground">No posts yet.</div>
      )}

      <ul className="space-y-4">
        {items.map((it) => (
          <li key={it.id} className="bg-card text-card-foreground rounded-lg p-4 shadow-sm">
            <div className="flex items-center gap-3 mb-2">
              <img
                src={it.author.avatar || '/avatar-placeholder.svg'}
                alt=""
                className="w-8 h-8 rounded-full"
                onError={(e) => {
                  const img = e.currentTarget as HTMLImageElement
                  if (!img.src.endsWith('/avatar-placeholder.svg')) img.src = '/avatar-placeholder.svg'
                }}
              />
              <div>
                <div className="font-medium text-foreground">{it.author.name}</div>
                <div className="text-xs text-muted-foreground">@{it.author.handle} · {formatRelative(it.createdAt)}</div>
              </div>
            </div>
            <div className="text-foreground whitespace-pre-wrap">{it.text}</div>
            {it.media?.url && (
              <img src={it.media.url} alt={it.media.alt || ''} className="mt-3 rounded-lg w-full max-h-80 object-cover" />)
            }
            {it.pending && (
              <div className="text-xs text-blue-600 mt-1">Posting…</div>
            )}
            <div className="text-xs text-muted-foreground mt-2 flex items-center gap-4">
              <button
                type="button"
                className="inline-flex items-center gap-1 hover:text-foreground hover:cursor-pointer"
                onClick={() => toggleLike(it.id)}
                aria-label={it.liked ? 'Unlike' : 'Like'}
                aria-pressed={it.liked}
              >
                <Heart
                  size={16}
                  className={(it.liked ? 'text-red-500 ' : 'text-muted-foreground ') + (lastLikedId === it.id && it.liked ? 'like-pop' : '')}
                  fill={it.liked ? 'currentColor' : 'none'}
                />
                <span className={lastLikedId === it.id && it.liked ? 'count-bump' : ''}>
                  {it.likeCount}
                </span>
              </button>
              <span className="inline-flex items-center gap-1">
                <Repeat2 size={16} className="text-muted-foreground" /> {it.repostCount}
              </span>
              <span className="inline-flex items-center gap-1">
                <MessageCircle size={16} className="text-muted-foreground" /> {it.replyCount}
              </span>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex items-center gap-3">
        {!loading && (
          <button
            onClick={() => setPage((p) => p + 1)}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
          >
            {items.length ? 'Load more' : 'Load feed'}
          </button>
        )}
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>

      <Modal isOpen={showLoginPrompt} onClose={() => setShowLoginPrompt(false)} title="Sign in required" size="sm">
        <p className="text-muted-foreground mb-4">Sign in so you can start posting!</p>
        <div className="flex justify-end gap-3">
          <button className="px-4 py-2 rounded bg-muted" onClick={() => setShowLoginPrompt(false)}>Cancel</button>
          <button className="btn btn-primary" onClick={() => { window.location.href = '/api/auth/google/start' }}>
            Continue with Google
          </button>
        </div>
      </Modal>
    </div>
  )
}
