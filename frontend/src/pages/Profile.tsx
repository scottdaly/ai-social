import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../contexts/auth'
import Composer from '../components/Composer'
import { loadWorld } from '../state/world'
import { apiFetch } from '../http'
import { formatRelative } from '../lib/time'
import { Pencil } from 'lucide-react'

type Media = { url: string; alt?: string }
type MyPost = {
  id: string
  text: string
  createdAt: string
  likeCount: number
  repostCount: number
  replyCount: number
  media?: Media | null
}

const STORAGE_KEY = 'my_posts_v1'

function readMyPosts(): MyPost[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') } catch { return [] }
}

function hash32(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = (h ^ s.charCodeAt(i)) * 16777619
  return (h >>> 0) % 360
}
function gradientFor(seed: string) {
  const h1 = hash32(seed)
  const h2 = (h1 + 40) % 360
  const c1 = `hsl(${h1} 75% 55%)`
  const c2 = `hsl(${h2} 75% 45%)`
  return `linear-gradient(135deg, ${c1}, ${c2})`
}

export default function Profile() {
  const { user, refresh } = useAuth()
  const world = useMemo(() => loadWorld(), [])
  const [posts, setPosts] = useState<MyPost[]>(() => readMyPosts())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setPosts(readMyPosts())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) { setError('Please select an image.'); return }
    if (file.size > 5 * 1024 * 1024) { setError('Max size is 5MB.'); return }
    setError(null)
    setBusy(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await apiFetch('/api/profile/avatar', { method: 'POST', body: fd })
      if (!res.ok) throw new Error('Upload failed')
      await refresh()
    } catch (e: any) {
      setError(e?.message || 'Upload failed')
    } finally { setBusy(false); if (fileRef.current) fileRef.current.value = '' }
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center gap-4 mb-6">
        <div
          className="relative group w-16 h-16 rounded-full shadow-sm overflow-hidden cursor-pointer"
          style={{ backgroundImage: gradientFor(user?.email || 'me') }}
          onClick={() => !busy && fileRef.current?.click()}
          title={busy ? 'Uploading…' : 'Change photo'}
          aria-label="Change profile photo"
        >
          <img
            src={user?.avatarUrl || '/avatar-placeholder.svg'}
            alt=""
            className="w-full h-full object-cover"
            onError={(e) => {
              const img = e.currentTarget as HTMLImageElement
              if (!img.src.endsWith('/avatar-placeholder.svg')) img.src = '/avatar-placeholder.svg'
            }}
          />
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPick} />
          <div className={`absolute inset-0 flex items-center justify-center transition-opacity ${busy ? 'opacity-100 bg-black/50' : 'opacity-0 group-hover:opacity-100 bg-black/40'}`}>
            {busy ? (
              <span className="text-white text-xs">Uploading…</span>
            ) : (
              <Pencil size={18} className="text-white" />
            )}
          </div>
        </div>
        <div className="flex-1">
          <div className="text-xl font-semibold">You</div>
          <div className="text-sm text-muted-foreground">{user?.email}</div>
          {error && <div className="text-xs text-red-600 mt-1">{error}</div>}
        </div>
      </div>

      <Composer onSubmit={() => { /* view-only here */ }} disabled />

      <h2 className="text-lg font-semibold mb-3">Your posts</h2>
      {posts.length === 0 && (
        <div className="text-muted-foreground">You haven't posted yet. Share something on the Home feed!</div>
      )}
      <ul className="space-y-4">
        {posts.map((p) => (
          <li key={p.id} className="bg-card text-card-foreground rounded-lg p-4 shadow-sm">
            <div className="text-xs text-muted-foreground mb-1">{formatRelative(p.createdAt)}</div>
            <div className="text-foreground whitespace-pre-wrap">{p.text}</div>
            {p.media?.url && (
              <img src={p.media.url} alt={p.media.alt || ''} className="mt-3 rounded-lg w-full max-h-80 object-cover" />
            )}
            <div className="text-xs text-muted-foreground mt-2">❤️ {p.likeCount} · 🔁 {p.repostCount} · 💬 {p.replyCount}</div>
          </li>
        ))}
      </ul>
    </div>
  )
}
