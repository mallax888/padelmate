'use client'
// Your profile photo: pick one from the phone, it's cut to a square and shrunk to 400 × 400 here, then saved.
import { useRef, useState } from 'react'
import Glyph from '@/components/ui/Glyph'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'

const SIDE = 400

export function squareJpeg(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight)
      const c = document.createElement('canvas'); c.width = SIDE; c.height = SIDE
      const ctx = c.getContext('2d')
      if (!ctx || !s) { URL.revokeObjectURL(url); reject(new Error('bad image')); return }
      ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, SIDE, SIDE)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')) }
    img.src = url
  })
}

export default function PhotoEditor({ hasPhoto }: { hasPhoto: boolean }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function pick(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) { toast.error('Pick a photo.'); return }
    setBusy(true)
    try {
      const data = await squareJpeg(file)
      const res = await fetch('/api/profile/photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) toast.error(d.error ?? 'Could not save your photo.')
      else { toast.success('Photo saved.'); router.refresh() }
    } catch { toast.error("That photo couldn't be read. Try another one.") }
    setBusy(false)
    if (input.current) input.current.value = ''
  }
  async function remove() {
    setBusy(true)
    const res = await fetch('/api/profile/photo', { method: 'DELETE' }).catch(() => null)
    setBusy(false)
    if (res?.ok) { toast.success('Photo removed.'); router.refresh() } else toast.error('Could not remove it. Please try again.')
  }

  return (
    <div className="flex items-center gap-2" data-testid="photo-editor">
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={e => pick(e.target.files?.[0])} data-testid="photo-input" />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className="btn-main disabled:opacity-50 flex-1"
        style={{ borderRadius: 999, minHeight: 44, background: 'var(--bg-raised)', color: 'var(--text-primary)', borderColor: 'var(--border)', boxShadow: 'none' }} data-testid="photo-pick">
        <Glyph name="camera" /> {busy ? 'Saving…' : hasPhoto ? 'Change photo' : 'Add a photo'}
      </button>
      {hasPhoto && <button type="button" disabled={busy} onClick={remove} className="text-[13.5px] font-extrabold px-3 min-h-[44px] disabled:opacity-50" style={{ color: 'var(--text-muted)' }} data-testid="photo-remove">Remove</button>}
    </div>
  )
}

// The club team's "Remove photo" on a player's profile, for a photo that shouldn't be there.
export function RemovePlayerPhoto({ userId }: { userId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  async function go() {
    if (!window.confirm('Remove this player’s photo? They will be told.')) return
    setBusy(true)
    const res = await fetch(`/api/profile/photo?userId=${encodeURIComponent(userId)}`, { method: 'DELETE' }).catch(() => null)
    setBusy(false)
    if (res?.ok) { toast.success('Photo removed.'); router.refresh() } else toast.error('Could not remove it.')
  }
  return <button type="button" onClick={go} disabled={busy} className="text-[12.5px] font-extrabold mt-2 min-h-[36px] disabled:opacity-50" style={{ color: '#dbe7ff', textDecoration: 'underline' }} data-testid="team-remove-photo">Remove photo</button>
}
