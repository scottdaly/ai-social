import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Smile } from 'lucide-react'
// Full-featured emoji picker
// @ts-ignore - types provided via package
import data from '@emoji-mart/data'
// @ts-ignore - types provided via package
import Picker from '@emoji-mart/react'

type Media = { url: string; alt?: string }
type Props = {
  onSubmit: (payload: { text: string; media?: Media | null }) => Promise<void> | void
  placeholder?: string
  disabled?: boolean
}

export default function Composer({ onSubmit, placeholder, disabled }: Props) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const [media, setMedia] = useState<Media | null>(null)
  const [mediaBytes, setMediaBytes] = useState<number | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const toolbarRef = useRef<HTMLDivElement | null>(null)

  function adjustHeight() {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }

  useEffect(() => { adjustHeight() }, [text])

  // Close emoji popover on outside click or Escape
  useEffect(() => {
    if (!emojiOpen) return
    function onDocClick(e: MouseEvent) {
      const el = toolbarRef.current
      if (el && e.target instanceof Node && !el.contains(e.target)) {
        setEmojiOpen(false)
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setEmojiOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [emojiOpen])

  function insertAtCursor(s: string) {
    const el = textareaRef.current
    if (!el) {
      setText((t) => t + s)
      return
    }
    const start = el.selectionStart ?? el.value.length
    const end = el.selectionEnd ?? el.value.length
    const next = text.slice(0, start) + s + text.slice(end)
    setText(next)
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + s.length
      el.setSelectionRange(pos, pos)
      adjustHeight()
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const content = text.trim()
    if (!content || disabled || busy) return
    setBusy(true)
    try {
      await onSubmit({ text: content, media })
      setText('')
      setMedia(null)
    } finally {
      setBusy(false)
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const max = 4 * 1024 * 1024 // 4MB simple cap (raw file)
    if (file.size > max) {
      alert('Image too large (max 4MB).')
      e.currentTarget.value = ''
      return
    }
    try {
      const compressed = await compressImageFile(file, { maxWidth: 1600, maxHeight: 1600, targetBytes: 900 * 1024 })
      setMedia(compressed.media)
      setMediaBytes(compressed.bytes)
    } catch {
      // fallback to raw as data URL if compression fails
      const url = await readFileAsDataURL(file)
      setMedia({ url, alt: '' })
      setMediaBytes(dataUrlSize(url))
    } finally {
      // reset input so the same file can be re-selected
      e.currentTarget.value = ''
    }
  }

  function dataUrlSize(dataUrl: string): number {
    // approximate bytes of base64 data URL
    const i = dataUrl.indexOf(',')
    const b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl
    return Math.ceil((b64.length * 3) / 4)
  }

  function readFileAsDataURL(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = () => reject(reader.error)
      reader.onload = () => resolve(String(reader.result || ''))
      reader.readAsDataURL(file)
    })
  }

  function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = reject
      img.src = src
    })
  }

  async function compressImageFile(file: File, opts: { maxWidth: number; maxHeight: number; targetBytes: number }) {
    const rawUrl = await readFileAsDataURL(file)
    const img = await loadImage(rawUrl)
    const { width, height } = img
    const scale = Math.min(1, opts.maxWidth / width, opts.maxHeight / height)
    const outW = Math.max(1, Math.round(width * scale))
    const outH = Math.max(1, Math.round(height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = outW
    canvas.height = outH
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, outW, outH)
    const type = 'image/webp'
    let quality = 0.85
    let url = canvas.toDataURL(type, quality)
    let bytes = dataUrlSize(url)
    // Try to reduce quality to hit target size
    while (bytes > opts.targetBytes && quality > 0.5) {
      quality -= 0.1
      url = canvas.toDataURL(type, Math.max(quality, 0.5))
      bytes = dataUrlSize(url)
    }
    return { media: { url, alt: '' } as Media, bytes }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-card text-card-foreground rounded-lg p-4 mb-6 shadow-sm">
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onInput={adjustHeight}
        placeholder={placeholder || 'Share something...'}
        rows={1}
        className="w-full rounded p-3 focus:outline-none focus:ring-2 focus:ring-blue-100 resize-none bg-muted placeholder-muted"
        disabled={disabled || busy}
        style={{ overflow: 'hidden' }}
      />
      {media && (
        <div className="mt-3">
          <img src={media.url} alt={media.alt || ''} className="max-h-64 w-full object-cover rounded" />
          <div className="mt-2 flex items-center justify-between">
            <input
              type="text"
              value={media.alt || ''}
              onChange={(e) => setMedia({ ...media, alt: e.target.value })}
              placeholder="Add a description (alt text)"
              className="w-full mr-3 rounded px-3 py-2 bg-muted focus:outline-none focus:ring-2 focus:ring-blue-100 placeholder-muted"
            />
            <div className="flex items-center gap-3">
              {mediaBytes != null && (
                <span className="text-xs text-muted-foreground">{(mediaBytes/1024).toFixed(0)} KB</span>
              )}
              <button type="button" onClick={() => { setMedia(null); setMediaBytes(null) }} className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground">Remove</button>
            </div>
          </div>
        </div>
      )}
      <div className="mt-3 flex items-center justify-between">
        <div ref={toolbarRef} className="relative flex items-center gap-1">
          <label
            className="inline-flex items-center cursor-pointer"
            title="Add image"
            aria-label="Add image"
          >
            <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            <span className="inline-flex items-center justify-center w-9 h-9 rounded hover:bg-muted">
              <ImagePlus size={20} className="text-muted-foreground" />
            </span>
          </label>

          <button
            type="button"
            title="Add emoji"
            aria-label="Add emoji"
            className="inline-flex items-center justify-center w-9 h-9 rounded hover:bg-muted"
            onClick={() => setEmojiOpen((v) => !v)}
            disabled={disabled || busy}
          >
            <Smile size={20} className="text-muted-foreground" />
          </button>

          {emojiOpen && (
            <div className="absolute z-20 mt-2 left-0 top-full">
              <Picker
                data={data}
                onEmojiSelect={(e: any) => {
                  const emoji = e?.native || e?.shortcodes || ''
                  if (emoji) insertAtCursor(emoji)
                  setEmojiOpen(false)
                }}
                theme="light"
                previewPosition="none"
                searchPosition="top"
                navPosition="bottom"
                skinTonePosition="none"
              />
            </div>
          )}
        </div>
        <div>
          <button
            type="submit"
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            disabled={disabled || busy || !text.trim()}
          >
            {busy ? 'Posting…' : 'Post'}
          </button>
        </div>
      </div>
    </form>
  )
}

// (Using @emoji-mart picker instead of a custom grid)
