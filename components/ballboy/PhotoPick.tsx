'use client'
// Add one photo. It's made small on the phone before it's sent (which also drops where it was taken).
import { useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { PHOTO_MAX } from '@/lib/ball-boy'

async function small(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((yes, no) => { const i = new Image(); i.onload = () => yes(i); i.onerror = no; i.src = url })
    for (const [edge, q] of [[1280, 0.72], [900, 0.6], [640, 0.5]]) {
      const k = Math.min(1, edge / Math.max(img.width, img.height)), c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k))
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      const out = c.toDataURL('image/jpeg', q)
      if (out.length < PHOTO_MAX) return out
    }
    throw new Error('too big')
  } finally { URL.revokeObjectURL(url) }
}

export default function PhotoPick({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false)
  const pick = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    try { onChange(await small(f)) } catch { toast.error('That photo could not be used. Try another one.') } finally { setBusy(false); if (ref.current) ref.current.value = '' }
  }
  return (
    <div className="flex items-center gap-3 mt-3">
      <input ref={ref} type="file" accept="image/*" className="hidden" onChange={e => pick(e.target.files?.[0])} data-testid="bb-photo-input" />
      {value ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="Your photo" className="rounded-[14px] object-cover" style={{ width: 74, height: 74 }} data-testid="bb-photo" />
          <button type="button" onClick={() => onChange(null)} className="rounded-full px-4 min-h-[40px] text-[13.5px] font-extrabold" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>Remove photo</button>
        </>
      ) : (
        <button type="button" onClick={() => ref.current?.click()} disabled={busy} data-testid="bb-photo-add" className="rounded-[14px] flex items-center gap-2.5 px-4 min-h-[48px] text-[14px] font-extrabold" style={{ border: '1.5px dashed var(--text-subtle)', color: 'var(--text-primary)' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--label-blue)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          {busy ? 'Getting it ready…' : 'Add a photo'}
        </button>
      )}
    </div>
  )
}
