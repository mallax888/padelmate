'use client'

import PullBar from '@/components/ui/PullBar'
import { SheetHead } from '@/components/ui/Sheet'
import { whyNot } from '@/lib/why'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { BODY_MAX, TITLE_MAX, ageLabel } from '@/lib/announcements'
import { usePlace } from '@/lib/use-place'

type Recent = { id: string; title: string; created_at: string; expires_at: string; told_count: number }
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const muted = { color: 'var(--text-muted)' } as const

// "Message your players": an owner writes one short message that goes to everyone who plays at the club. On the Players page
// it can also pick a group first (gone quiet, members...), which hands over to that group's message instead.
export type MessageGroup = { key: string; label: string; count: number }
export default function AnnouncementCard({ venueSlug, venueName, groups, onGroup, asButton = false }: { venueSlug: string; venueName: string; groups?: MessageGroup[]; onGroup?: (key: string) => void
  /** On a phone: just the lime button beside the page's title. Who it goes to is picked in the box it opens. */ asButton?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [who, setWho] = usePlace<string>('who', 'all')
  const [info, setInfo] = useState<{ reach: number; available: boolean; recent: Recent[] } | null>(null)
  const [title, setTitle] = usePlace('title', '')
  const [body, setBody] = usePlace('words', '')
  const [push, setPush] = useState(true)
  const [email, setEmail] = useState(false)
  const [home, setHome] = useState(true)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try {
      const res = await fetch(`/api/admin/announcements?venue=${encodeURIComponent(venueSlug)}`)
      if (res.ok) setInfo(await res.json())
    } catch { /* the card still works without the count */ }
  }
  // The button loads its numbers when it is tapped; a link to the page's news (#news) opens it straight away.
  const openBox = () => { setOpen(true); if (!info) void load() }
  useEffect(() => { if (!asButton) void load(); else if (window.location.hash === '#news' && window.innerWidth < 1024) openBox() }, [venueSlug]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Send to my player list" on the Starter pack brings its message along, ready to check and send.
  useEffect(() => {
    if (window.location.hash !== '#news' || asButton !== window.innerWidth < 1024) return
    try { const d = sessionStorage.getItem('pt-news-draft'); if (d) { sessionStorage.removeItem('pt-news-draft'); setTitle(t => t || 'Book your first game'); setBody(b => b || d.slice(0, BODY_MAX)); setOpen(true) } } catch { /* they can still type one */ }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/announcements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, title, body, push, email, home }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) toast.error(d.error ?? 'Could not send that.')
      else { toast.success(`Sent to ${d.told} ${d.told === 1 ? 'player' : 'players'}`); setOpen(false); setTitle(''); setBody(''); await load(); router.refresh() }
    } catch { toast.error('Could not send that. Check your connection and try again.') }
    setBusy(false)
  }
  const endNotice = async (id: string) => {
    const res = await fetch('/api/admin/announcements/end', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    if (res.ok) { toast.success('Taken off Home'); await load() } else toast.error('Could not remove that.')
  }
  const Switch = ({ on, label, onClick, id }: { on: boolean; label: string; onClick: () => void; id: string }) => (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} data-testid={id} className="flex items-center justify-between w-full py-2.5 text-sm" style={{ color: 'var(--text-primary)' }}>
      <span>{label}</span>
      <span className="relative rounded-full shrink-0" style={{ width: 46, height: 26, background: on ? 'var(--today-block-bg)' : 'var(--bg-raised)', boxShadow: on ? 'var(--today-block-shadow)' : 'none', border: '1px solid var(--border)' }}>
        <span aria-hidden className="absolute rounded-full" style={{ top: 2, left: on ? 22 : 2, width: 20, height: 20, background: on ? 'var(--today-block-fg)' : 'var(--text-subtle)', transition: 'left .15s' }} />
      </span>
    </button>
  )
  const active = (info?.recent ?? []).filter(r => Date.parse(r.expires_at) > Date.now())
  const whoPicker = groups && groups.length > 0 ? (
          <>
            <div className="text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>Who to?</div>
            <div className="flex flex-wrap gap-1.5 mt-2 mb-3" role="radiogroup" aria-label="Who to message">
              {[{ key: 'all', label: 'Everyone', count: info?.reach ?? null as number | null }, ...groups].map(g => (
                <button key={g.key} type="button" role="radio" aria-checked={who === g.key} onClick={() => setWho(g.key)} data-testid={`who-${g.key}`} className="text-[12.5px] font-extrabold rounded-full px-3 py-1.5"
                  style={who === g.key ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)', border: '1.5px solid transparent' } : { color: 'var(--text-primary)', border: '1.5px solid var(--border)' }}>{g.label}{g.count !== null && g.count !== undefined ? ` · ${g.count}` : ''}</button>
              ))}
            </div>
          </>
  ) : null
  const onHome = active.length > 0 ? (
          <div className="mt-4 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
            <div className="text-[13px] font-bold mb-1" style={{ color: 'var(--text-muted)' }}>Showing on Home</div>
            {active.map(r => (
              <div key={r.id} className="flex items-center gap-3 py-2" data-testid="active-notice">
                <span className="min-w-0 flex-1"><span className="block text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>{r.title}</span><span className="block text-[11.5px]" style={muted}>{ageLabel(r.created_at, Date.now())} · told {r.told_count}</span></span>
                <button type="button" onClick={() => void endNotice(r.id)} className="text-xs font-semibold shrink-0" style={muted} data-testid="end-notice">Take off Home</button>
              </div>
            ))}
          </div>
  ) : null

  return (
    <>
      {asButton ? <button type="button" onClick={openBox} data-testid="announce-open-phone" className="btn-main btn-main-lime whitespace-nowrap" style={{ width: 'auto', minHeight: 44, padding: '0 16px', borderRadius: 14, fontSize: 14 }}>Write a message</button> :
      <div className="rounded-[20px] p-5" style={groups ? { ...card, background: 'radial-gradient(120% 120% at 100% 0%, rgba(212,245,60,0.08), transparent 60%), var(--bg-surface)', boxShadow: 'var(--shadow-float)' } : card} data-testid="announcement-card">
        <div className="text-[16px] font-black mb-2" style={{ color: 'var(--text-primary)' }}>Message your players</div>
        {whoPicker}
        <p className="text-sm" style={muted}>{who === 'all' ? <>{groups ? 'A closure, an event or news.' : `Tell everyone who plays at ${venueName} about a closure, an event or news.`}{info && info.available ? ` Reaches ${info.reach} ${info.reach === 1 ? 'person' : 'people'}.` : ''}{groups ? ' It can also sit on their Home screen.' : ''}</> : `A note to just these players, by app notification and, if you like, email.`}</p>
        <button type="button" {...whyNot(who === 'all' && info !== null && !info.available && "Messages to everyone aren't switched on for your club yet", () => (who === 'all' ? setOpen(true) : onGroup?.(who)))} className="btn-main btn-main-lime mt-3" data-testid="announce-open">
          {who === 'all' && info !== null && !info.available ? 'Not switched on yet' : groups ? 'Write a message \u2192' : 'Write a message'}
        </button>
        {groups && info?.recent?.[0] && <div className="text-[12px] mt-4 pt-3" style={{ ...muted, borderTop: '1px solid var(--border)' }} data-testid="last-sent">Last sent: <b style={{ color: 'var(--text-primary)' }}>{info.recent[0].title}</b> · {ageLabel(info.recent[0].created_at, Date.now())}</div>}
        {info && !info.available && <p className="text-[11px] mt-2" style={{ color: 'var(--text-subtle)' }}>Run the 038 database change first.</p>}
        {onHome}
      </div>}

      {open && (
        <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center" role="dialog" aria-modal="true" aria-label="Message your players">
          <div className="absolute inset-0" style={{ background: 'rgba(10,12,15,0.55)' }} onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-[26px] md:rounded-[26px] px-5 pt-2.5 md:pt-5" style={{ ...card, paddingBottom: 'calc(24px + env(safe-area-inset-bottom))' }}>
            <PullBar className="md:hidden mb-3" hold={busy} onClose={() => setOpen(false)} />
            <SheetHead title="Message your players" sub={venueName} onClose={() => setOpen(false)} />
            {asButton && whoPicker && <div className="mt-4">{whoPicker}</div>}
            {who !== 'all' && asButton ? <>
              <button type="button" onClick={() => { setOpen(false); onGroup?.(who) }} className="btn-main btn-main-lime mt-2" data-testid="announce-group-go">Write to {groups?.find(g => g.key === who)?.label.toLowerCase()}</button>
            </> : <>
            <label className="block text-[13px] font-bold mt-4 mb-1" style={{ color: 'var(--text-muted)' }} htmlFor="ann-title">Headline</label>
            <input id="ann-title" className="input w-full" maxLength={TITLE_MAX} value={title} onChange={e => setTitle(e.target.value)} placeholder="Court 2 closed Saturday" data-testid="announce-title" />
            <label className="block text-[13px] font-bold mt-4 mb-1" style={{ color: 'var(--text-muted)' }} htmlFor="ann-body">Message (optional)</label>
            <textarea id="ann-body" className="input w-full" rows={4} maxLength={BODY_MAX} value={body} onChange={e => setBody(e.target.value)} placeholder="We are resurfacing it. Courts 1 and 3 are open as normal." data-testid="announce-body" />
            <div className="text-right text-[11px]" style={{ color: 'var(--text-subtle)' }}>{body.length}/{BODY_MAX}</div>
            <div className="mt-1" style={{ borderTop: '1px solid var(--border)' }}>
              <Switch id="announce-push" on={push} label="Notify their phones" onClick={() => setPush(!push)} />
              <Switch id="announce-email" on={email} label="Also email them" onClick={() => setEmail(!email)} />
              <Switch id="announce-home" on={home} label="Keep on Home for 7 days" onClick={() => setHome(!home)} />
            </div>
            <button type="button" onClick={() => void send()} disabled={busy || (info !== null && !info.available) || title.trim().length === 0 || (!push && !email && !home)} className="btn-main mt-3 disabled:opacity-60" data-testid="announce-send">
              {busy ? 'Sending…' : info ? `Send to ${info.reach} ${info.reach === 1 ? 'person' : 'people'}` : 'Send'}
            </button>
            {asButton && info && !info.available && <p className="text-[12.5px] mt-2" style={muted}>Messages to everyone aren&apos;t switched on for your club yet.</p>}
            {asButton && onHome}
            </>}
            <button type="button" onClick={() => setOpen(false)} className="w-full mt-1 py-2.5 text-sm" style={{ color: 'var(--text-subtle)' }}>Cancel</button>
          </div>
        </div>
      )}
    </>
  )
}
