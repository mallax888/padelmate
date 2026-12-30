'use client'
// Your profile photo: pick one from the phone, it's cut to a square and shrunk to 400 × 400 here, then saved.
import { useRef, useState } from 'react'
import Glyph from '@/components/ui/Glyph'
import Sheet from '@/components/ui/Sheet'
import { useRouter } from 'next/navigation'
import { ask } from '@/components/ui/AskHost'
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

// The lime camera on your own picture. No photo yet: it opens your photos. With one: change it or take it off.
export default function PhotoEditor({ hasPhoto }: { hasPhoto: boolean }) {
  const [open, setOpen] = useState(false)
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
      else { toast.success('Photo saved.'); setOpen(false); router.refresh() }
    } catch { toast.error("That photo couldn't be read. Try another one.") }
    setBusy(false)
    if (input.current) input.current.value = ''
  }
  async function remove() {
    setBusy(true)
    const res = await fetch('/api/profile/photo', { method: 'DELETE' }).catch(() => null)
    setBusy(false)
    if (res?.ok) { toast.success('Photo removed.'); setOpen(false); router.refresh() } else toast.error('Could not remove it. Please try again.')
  }

  const choose = () => input.current?.click()
  return (
    <span data-testid="photo-editor">
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={e => pick(e.target.files?.[0])} data-testid="photo-input" />
      <button type="button" disabled={busy} onClick={hasPhoto ? () => setOpen(true) : choose} aria-label={hasPhoto ? 'Change photo' : 'Add a photo'} data-testid="photo-pick"
        className="absolute grid place-items-center rounded-full disabled:opacity-60" style={{ right: -8, bottom: -6, width: 44, height: 44 }}>
        <span className="grid place-items-center rounded-full" style={{ width: 34, height: 34, background: '#d4f53c', color: '#17240a', border: '3px solid #2557ab' }}><Glyph name="camera" size={16} /></span>
      </button>
      {open && (
        <Sheet label="Your profile" title="Your photo" onClose={() => setOpen(false)} action="Choose a new photo" onAction={choose} busy={busy} testId="photo-sheet">
          <button type="button" disabled={busy} onClick={remove} data-testid="photo-remove" className="mt-4 text-[14.5px] font-extrabold disabled:opacity-50" style={{ minHeight: 44, color: 'var(--brand-crimson)' }}>Take my photo off</button>
        </Sheet>
      )}
    </span>
  )
}

// The club team's "Remove photo" on a player's profile, for a photo that shouldn't be there.
export function RemovePlayerPhoto({ userId }: { userId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  async function go() {
    if (!(await ask({ label: 'Photo', title: 'Remove this photo?', body: 'The player is told.', action: 'Remove photo', keep: 'Keep it' }))) return
    setBusy(true)
    const res = await fetch(`/api/profile/photo?userId=${encodeURIComponent(userId)}`, { method: 'DELETE' }).catch(() => null)
    setBusy(false)
    if (res?.ok) { toast.success('Photo removed.'); router.refresh() } else toast.error('Could not remove it.')
  }
  return <button type="button" onClick={go} disabled={busy} className="text-[12.5px] font-extrabold mt-2 min-h-[36px] disabled:opacity-50" style={{ color: '#dbe7ff', textDecoration: 'underline' }} data-testid="team-remove-photo">Remove photo</button>
}
