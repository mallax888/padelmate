'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import AuthShell, { AuthCard } from '@/components/auth/AuthShell'

export default function AddMobileForm({ example, next }: { example: string; next: string }) {
  const router = useRouter()
  const [mobile, setMobile] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    const res = await fetch('/api/profile/mobile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mobile, offers: false }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    if (!res?.ok) { setBusy(false); return toast.error(body.error ?? 'Could not save your number. Please try again.') }
    router.replace(next)
    router.refresh()
  }
  return (
    <AuthShell centered title="One last thing" subtitle="Add your mobile so your club and friends can reach you about a game.">
      <AuthCard>
        <form onSubmit={save} className="flex flex-col gap-3" data-testid="add-mobile-page">
          <label htmlFor="add-mobile" className="text-[13px] font-bold" style={{ color: 'var(--text-muted)' }}>Your mobile</label>
          <input id="add-mobile" type="tel" inputMode="tel" autoComplete="tel" autoFocus required value={mobile} onChange={e => setMobile(e.target.value)}
            placeholder={example} className="input" data-testid="add-mobile-input" />
          <button type="submit" disabled={busy || mobile.trim().length < 6} className="btn-main disabled:opacity-50" data-testid="add-mobile-save">{busy ? 'Saving…' : 'Continue'}</button>
        </form>
      </AuthCard>
    </AuthShell>
  )
}
