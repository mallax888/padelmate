'use client'

// Home, for a player with no mobile number on their account (accounts from before every player was asked for one):
// a small tile beside the gift card (tile), or one slim line. "Add" opens the number box in place. Gone once saved.
import { useState } from 'react'
import toast from 'react-hot-toast'

export default function AddMobileCard({ example = '021 123 4567', tile = false }: { example?: string; tile?: boolean }) {
  const [open, setOpen] = useState(false)
  const [mobile, setMobile] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  if (done) return null
  async function save() {
    if (mobile.trim().length < 6) return toast.error(`Add your mobile, like ${example}`)
    setBusy(true)
    const res = await fetch('/api/profile/mobile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mobile, offers: false }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res?.ok) return toast.error(body.error ?? 'Could not save your number. Please try again.')
    toast.success("Saved. We'll text you if a friend hasn't paid their share.")
    setDone(true)
  }
  const box = (
    <span className={`flex gap-2 ${tile ? 'w-full' : 'w-full sm:w-auto'}`}>
      <input type="tel" inputMode="tel" autoComplete="tel" value={mobile} onChange={e => setMobile(e.target.value)} placeholder={example} autoFocus
        onKeyDown={e => { if (e.key === 'Enter') void save() }}
        className={`input flex-1 min-w-0 ${tile ? '' : 'sm:w-[180px]'}`} style={{ minHeight: 36, paddingTop: 6, paddingBottom: 6 }} aria-label="Your mobile number" data-testid="add-mobile-input" />
      <button type="button" onClick={() => void save()} disabled={busy} className="shrink-0 rounded-[10px] px-3.5 text-[13px] font-extrabold disabled:opacity-60"
        style={{ minHeight: 36, background: '#d4f53c', color: '#17240a' }} data-testid="add-mobile-save">{busy ? 'Saving…' : 'Save'}</button>
    </span>
  )
  if (tile) return (
    <section className="flex flex-col justify-center gap-2 rounded-[20px] px-4 py-4" data-testid="add-mobile-card"
      style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
      <span className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>📱 One last thing</span>
      <span className="text-[17px] font-black leading-tight" style={{ color: 'var(--text-primary)' }}>Add your mobile</span>
      <span className="text-[13px] leading-snug" style={{ color: 'var(--text-muted)' }}>So we can text you if a friend hasn&apos;t paid their share.</span>
      {open ? box : (
        <span><button type="button" onClick={() => setOpen(true)} className="rounded-full px-4 text-[13px] font-extrabold mt-1"
          style={{ minHeight: 36, background: '#d4f53c', color: '#17240a' }} data-testid="add-mobile-open">Add my number</button></span>
      )}
    </section>
  )
  return (
    <section className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] px-4 py-2.5" data-testid="add-mobile-card"
      style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', minHeight: 52 }}>
      <span aria-hidden className="text-[15px]">📱</span>
      <span className="min-w-0 flex-1 text-[13.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
        <b style={{ color: 'var(--text-primary)' }}>Add your mobile</b> so we can text you if a friend hasn&apos;t paid their share
      </span>
      {open ? box : (
        <button type="button" onClick={() => setOpen(true)} className="shrink-0 rounded-[10px] px-3.5 text-[13px] font-extrabold"
          style={{ minHeight: 36, background: '#d4f53c', color: '#17240a' }} data-testid="add-mobile-open">Add</button>
      )}
    </section>
  )
}
