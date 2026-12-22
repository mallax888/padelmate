'use client'
// The button on /delete-account. Checks first whether the account can go now (upcoming games, club team accounts),
// then asks them to type DELETE.
import { whyNot } from '@/lib/why'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'

export default function DeleteAccountForm() {
  const [check, setCheck] = useState<{ ok: boolean; message?: string } | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => { fetch('/api/account/delete').then(r => r.json()).then(setCheck).catch(() => setCheck({ ok: false, message: 'Could not check your account. Please refresh.' })) }, [])

  async function go() {
    setBusy(true)
    const res = await fetch('/api/account/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: typed }) }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res?.ok) { toast.error(d.error ?? 'Could not delete your account. Please try again.'); return }
    setDone(true)
    setTimeout(() => { window.location.href = '/' }, 2500)
  }

  const box = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
  if (done) return <div className="rounded-2xl p-5" style={box} data-testid="delete-done"><b style={{ color: 'var(--text-primary)' }}>Your account has been deleted.</b> <span style={{ color: 'var(--text-muted)' }}>Thanks for playing. Taking you to the front page…</span></div>
  if (!check) return <div className="rounded-2xl p-5 text-sm" style={{ ...box, color: 'var(--text-muted)' }}>Checking your account…</div>
  if (!check.ok) return <div className="rounded-2xl p-5 text-[15px]" style={{ ...box, color: 'var(--text-primary)' }} data-testid="delete-blocked">{check.message}</div>
  return (
    <div className="rounded-2xl p-5 flex flex-col gap-3" style={box} data-testid="delete-form">
      <label className="text-[15px] font-bold" style={{ color: 'var(--text-primary)' }} htmlFor="delete-confirm">Type DELETE to confirm</label>
      <input id="delete-confirm" className="input" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" placeholder="DELETE" data-testid="delete-confirm" />
      <button type="button" {...whyNot(!busy && typed.trim().toUpperCase() !== 'DELETE' && 'Type DELETE in the box first', go)} disabled={busy} className="rounded-full text-[15px] font-black disabled:opacity-40"
        style={{ minHeight: 48, background: '#c0392b', color: '#fff' }} data-testid="delete-go">{busy ? 'Deleting…' : 'Delete my account for good'}</button>
      <span className="text-[13px]" style={{ color: 'var(--text-subtle)' }}>This can&apos;t be undone.</span>
    </div>
  )
}
