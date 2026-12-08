'use client'

// Home, for a player who skipped the mobile number when they joined: one small card to add it. Gone once saved.
import { useState } from 'react'
import toast from 'react-hot-toast'

export default function AddMobileCard({ example = '021 123 4567' }: { example?: string }) {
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
    toast.success("Saved. We'll text you if you still owe a share.")
    setDone(true)
  }
  return (
    <section className="rounded-[20px] p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="add-mobile-card">
      <div className="text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Add your mobile</div>
      <p className="text-[13px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>So we can text you if you still owe your share of a game. Only your club sees it, never other players.</p>
      <div className="flex gap-2 mt-3">
        <input type="tel" inputMode="tel" autoComplete="tel" value={mobile} onChange={e => setMobile(e.target.value)} placeholder={example}
          className="input flex-1 min-w-0" aria-label="Your mobile number" data-testid="add-mobile-input" />
        <button type="button" onClick={() => void save()} disabled={busy} className="shrink-0 rounded-xl px-4 text-sm font-extrabold disabled:opacity-60"
          style={{ minHeight: 44, background: '#d4f53c', color: '#17240a' }} data-testid="add-mobile-save">{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </section>
  )
}
