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
import { PageHead, Section, SURFACE } from '@/components/ui/PageParts'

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
        <h1 className="page-title mt-4">Sent for approval</h1>
        <p className="text-[14.5px] mt-2" style={{ color: 'var(--text-muted)' }}>{sent} shows as Pending in your club row. Once PadelTech approves it, it&apos;s yours to set up{copyFrom ? ', with your set-up already copied' : ''}.</p>
        <Link href="/admin/clubs" className="btn-main btn-main-lime mt-6" style={{ borderRadius: 16 }}>See all my clubs</Link>
      </div>
    )
  }

  const box = 'w-full bg-transparent outline-none text-[16px]', main = { color: 'var(--text-primary)' } as const, quiet = { color: 'var(--text-muted)' } as const
  const text = (id: string, title: string, value: string, set: (v: string) => void, max: number, eg: string) => (
    <label className="block rounded-[16px] px-4 py-2.5 min-w-0" style={SURFACE}><span className="block text-[12.5px] font-bold" style={quiet}>{title}</span><input id={id} value={value} onChange={e => set(e.target.value)} maxLength={max} placeholder={eg} className={box} style={main} /></label>
  )
  const step = (label: string, sign: string, to: (c: number) => number) => <button type="button" aria-label={label} onClick={() => setCourts(to)} className="grid place-items-center rounded-[12px] text-[20px] font-black" style={{ width: 40, height: 40, background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>{sign}</button>
  return (
    <form onSubmit={send} className="w-full pb-6" data-testid="add-club">
      <div className="mb-3 hidden md:block"><BackLink fallback="/admin/clubs" label="All clubs" /></div>
      <PageHead title="New club" sub="It joins your account, with its own courts, prices and money" />
      {!ready && <p className="text-[14px] mb-3 rounded-[16px] p-3.5" style={{ ...SURFACE, ...quiet }}>Adding clubs isn&apos;t switched on yet.</p>}
      {/* Details, where to start, then the button; on a computer the choices sit beside the details. */}
      <div className="lg:grid lg:grid-cols-2 lg:gap-x-5 items-start">
        <Section title="The club" className="!mt-1">
          <div className="grid gap-2.5">
            {text('add-club-name', 'Club name', name, setName, 80, 'Merton Road Padel')}
            {text('add-club-address', 'Street address', address, setAddress, 140, '69 Merton Road, St Johns')}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-2 gap-2.5">
              {text('add-club-city', 'Town or city', city, setCity, 60, 'Auckland')}
              <div className="flex items-center gap-2 rounded-[16px] pl-4 pr-2" style={SURFACE}><span className="text-[12.5px] font-bold mr-auto" style={quiet}>Courts</span>{step('Fewer courts', '−', c => Math.max(1, c - 1))}<b data-testid="add-club-courts" className="text-[17px] w-6 text-center" style={main}>{courts}</b>{step('More courts', '+', c => Math.min(30, c + 1))}</div>
            </div>
          </div>
        </Section>
        <Section title="Where to start" className="lg:!mt-1 lg:col-start-2 lg:row-span-2">
          <div role="radiogroup" aria-label="Where to start" className="rounded-[18px] overflow-hidden [&>*+*]:border-t [&>*]:border-[var(--border)]" style={SURFACE}>
            {clubs.map(c => { const on = copyFrom === c.slug; return (
              <button key={c.slug} type="button" role="radio" aria-checked={on} onClick={() => setCopyFrom(c.slug)} data-testid="add-club-copy" data-slug={c.slug} className="w-full text-left flex items-center gap-3 px-4 py-3" style={{ minHeight: 64 }}>
                <ClubDot slug={c.slug} name={c.name} size={36} />
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold" style={main}>Copy {clubShort(c.name)}&apos;s set-up</span><span className="block text-[12.5px] mt-0.5 leading-snug" style={quiet}>{on ? COPY_ITEMS.join(', ').replace(/, ([A-Z])/g, (_, l: string) => `, ${l.toLowerCase()}`) : 'Change anything later'}</span></span>
                <Radio on={on} />
              </button>) })}
            <button type="button" role="radio" aria-checked={copyFrom === null} onClick={() => setCopyFrom(null)} data-testid="add-club-fresh" className="w-full text-left flex items-center gap-3 px-4 py-3" style={{ minHeight: 64 }}>
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold" style={main}>Start fresh</span><span className="block text-[12.5px] mt-0.5" style={quiet}>Set everything up yourself</span></span><Radio on={copyFrom === null} />
            </button>
          </div>
        </Section>
        <div className="mt-5 lg:mt-4 lg:col-start-1">
          <button type="submit" {...whyNot(missing)} disabled={busy} data-testid="add-club-send" className="btn-main btn-main-lime disabled:opacity-60" style={{ borderRadius: 16, minHeight: 52 }}>{busy ? 'Sending…' : 'Send for approval'}</button>
          <p className="text-[13px] text-center mt-2.5" style={quiet}>Usually approved within a day. Same fee as your other clubs.</p>
        </div>
      </div>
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
