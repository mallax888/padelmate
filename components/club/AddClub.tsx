'use client'
// Add another club (B2). Three boxes and a court counter, then where to start: copy one of your clubs' set-up (court
// prices, opening hours, cancellation rule, memberships, weekly games) or start fresh. It goes to PadelTech to approve;
// until then it shows as Pending in the club row.
import { whyNot } from '@/lib/why'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import BackLink from '@/components/ui/BackLink'
import { COPY_ITEMS } from '@/lib/multi-club'
import { ClubDot, clubShort } from '@/components/club/ClubSwitcher'

export default function AddClub({ ready, clubs, current }: { ready: boolean; clubs: { slug: string; name: string }[]; current: string }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [courts, setCourts] = useState(3)
  const [copyFrom, setCopyFrom] = useState<string | null>(current)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<string | null>(null)
  const canSend = ready && name.trim().length >= 2 && address.trim().length >= 4 && city.trim().length >= 2 && !busy
  const missing = busy ? null : !ready ? "Adding another club isn't switched on yet" : name.trim().length < 2 ? "Add the club's name" : address.trim().length < 4 ? 'Add the street address' : city.trim().length < 2 && 'Add the town or city'

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSend) return
    setBusy(true)
    const res = await fetch('/api/club/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clubName: name, address, city, courts, copyFrom }) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    setBusy(false)
    if (!res?.ok) { toast.error(d?.error ?? 'Could not send that. Try again.'); return }
    setSent(name.trim()); router.refresh()
  }

  if (sent) {
    return (
      <div className="max-w-[480px] mx-auto text-center py-8" data-testid="add-club-sent">
        <div className="mx-auto grid place-items-center rounded-full" style={{ width: 72, height: 72, background: 'rgba(212,245,60,.16)', color: 'var(--lime-tag)' }}>
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </div>
        <h1 className="text-[26px] font-black mt-4" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em', border: 0, padding: 0 }}>Sent for approval</h1>
        <p className="text-[14.5px] mt-2" style={{ color: 'var(--text-muted)' }}>{sent} shows as Pending in your club row. Once PadelTech approves it, it&apos;s yours to set up{copyFrom ? ', with your set-up already copied' : ''}.</p>
        <Link href="/admin/clubs" className="btn-main btn-main-lime mt-6" style={{ borderRadius: 999 }}>See all my clubs</Link>
      </div>
    )
  }

  const box = 'w-full bg-transparent outline-none text-[16px]'
  const field = { background: 'var(--bg-surface)', border: '1px solid var(--border)' }
  return (
    <form onSubmit={send} className="max-w-[480px] mx-auto pb-10" data-testid="add-club">
      <span className="hidden md:inline"><BackLink fallback="/admin/clubs" /></span>
      <h1 className="text-[28px] font-black mt-3" style={{ color: 'var(--text-primary)', letterSpacing: '-0.03em', border: 0, padding: 0 }}>New club</h1>
      <p className="text-[14px] mt-1" style={{ color: 'var(--text-muted)' }}>It joins your account, with its own courts, prices and money.</p>
      {!ready && <p className="text-[13px] mt-3 rounded-2xl p-3" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>Adding clubs isn&apos;t switched on yet. Run the 072 database change first.</p>}

      <label className="block rounded-[16px] px-4 py-2.5 mt-5" style={field}>
        <span className="block text-[11.5px] font-bold" style={{ color: 'var(--text-muted)' }}>Club name</span>
        <input id="add-club-name" value={name} onChange={e => setName(e.target.value)} maxLength={80} placeholder="Merton Road Padel" className={box} style={{ color: 'var(--text-primary)' }} />
      </label>
      <label className="block rounded-[16px] px-4 py-2.5 mt-2.5" style={field}>
        <span className="block text-[11.5px] font-bold" style={{ color: 'var(--text-muted)' }}>Street address</span>
        <input id="add-club-address" value={address} onChange={e => setAddress(e.target.value)} maxLength={140} placeholder="69 Merton Road, St Johns" className={box} style={{ color: 'var(--text-primary)' }} />
      </label>
      <div className="flex gap-2.5 mt-2.5">
        <label className="flex-1 min-w-0 block rounded-[16px] px-4 py-2.5" style={field}>
          <span className="block text-[11.5px] font-bold" style={{ color: 'var(--text-muted)' }}>Town or city</span>
          <input id="add-club-city" value={city} onChange={e => setCity(e.target.value)} maxLength={60} placeholder="Auckland" className={box} style={{ color: 'var(--text-primary)' }} />
        </label>
        <div className="shrink-0 flex items-center gap-2 rounded-[16px] pl-4 pr-2" style={field}>
          <span className="text-[11.5px] font-bold" style={{ color: 'var(--text-muted)' }}>Courts</span>
          <button type="button" aria-label="Fewer courts" onClick={() => setCourts(c => Math.max(1, c - 1))} className="grid place-items-center rounded-[12px] text-[20px] font-black" style={{ width: 38, height: 38, background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>−</button>
          <b data-testid="add-club-courts" className="text-[17px] w-6 text-center" style={{ color: 'var(--text-primary)' }}>{courts}</b>
          <button type="button" aria-label="More courts" onClick={() => setCourts(c => Math.min(30, c + 1))} className="grid place-items-center rounded-[12px] text-[20px] font-black" style={{ width: 38, height: 38, background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>+</button>
        </div>
      </div>

      <div className="text-[12px] font-extrabold mt-6 mb-2.5" style={{ color: 'var(--text-muted)' }}>Where to start</div>
      <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Where to start">
        {clubs.map(c => {
          const on = copyFrom === c.slug
          return (
            <button key={c.slug} type="button" role="radio" aria-checked={on} onClick={() => setCopyFrom(c.slug)} data-testid="add-club-copy" data-slug={c.slug}
              className="text-left rounded-[20px] p-4" style={on ? { background: 'linear-gradient(160deg, rgba(212,245,60,.14), rgba(212,245,60,.02))', border: '1.5px solid rgba(160,190,20,.6)' } : { background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              <span className="flex items-center gap-3">
                <ClubDot slug={c.slug} name={c.name} size={34} />
                <span className="min-w-0 flex-1"><b className="block text-[15px]" style={{ color: 'var(--text-primary)' }}>Copy {clubShort(c.name)}&apos;s set-up</b><span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Change anything later</span></span>
                <Radio on={on} />
              </span>
              {on && (
                <span className="flex flex-wrap gap-1.5 mt-3">
                  {COPY_ITEMS.map(t => <span key={t} className="text-[12px] font-extrabold rounded-full px-2.5 py-1" style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>✓ {t}</span>)}
                </span>
              )}
            </button>
          )
        })}
        <button type="button" role="radio" aria-checked={copyFrom === null} onClick={() => setCopyFrom(null)} data-testid="add-club-fresh"
          className="text-left rounded-[20px] p-4 flex items-center gap-3" style={copyFrom === null ? { background: 'linear-gradient(160deg, rgba(212,245,60,.14), rgba(212,245,60,.02))', border: '1.5px solid rgba(160,190,20,.6)' } : { background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <span className="min-w-0 flex-1"><b className="block text-[15px]" style={{ color: 'var(--text-primary)' }}>Start fresh</b><span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Set everything up yourself</span></span>
          <Radio on={copyFrom === null} />
        </button>
      </div>
      <p className="note-under mt-3">Same fee as your other clubs. PadelTech checks and approves new clubs, usually within a day.</p>

      <button type="submit" {...whyNot(missing)} disabled={busy} data-testid="add-club-send"
        className="w-full rounded-full flex items-center justify-between pl-6 pr-2 mt-5 text-[16px] font-black disabled:opacity-100 aria-disabled:opacity-100"
        style={{ minHeight: 58, background: canSend ? 'var(--lime)' : 'var(--bg-raised)', color: canSend ? '#14181d' : 'var(--text-muted)', border: canSend ? 'none' : '1px solid var(--border)' }}>
        {busy ? 'Sending…' : 'Send for approval'}
        <span aria-hidden className="grid place-items-center rounded-full" style={{ width: 44, height: 44, background: canSend ? '#14181d' : 'var(--bg-surface)', color: canSend ? '#d4f53c' : 'var(--text-muted)' }}>
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </span>
      </button>
    </form>
  )
}

function Radio({ on }: { on: boolean }) {
  return (
    <span aria-hidden className="grid place-items-center rounded-full shrink-0" style={{ width: 24, height: 24, background: on ? '#d4f53c' : 'transparent', border: on ? 'none' : '1.5px solid var(--border-strong, var(--border))', color: '#14181d' }}>
      {on && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
    </span>
  )
}
