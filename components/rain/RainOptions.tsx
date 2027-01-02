'use client'
import { whyNot } from '@/lib/why'
import Glyph, { type GlyphName } from '@/components/ui/Glyph'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { fmtClock, fmtHour } from '@/lib/clock'
import type { CurrencyCode } from '@/lib/currency'
import ChangeBooking from '@/components/booking/ChangeBooking'
import { getTimesReady, nearDays } from '@/lib/change-times'
import type { WxHour } from '@/lib/weather'

type Props = {
  booking: { id: string; courtId: string; date: string; start: string; duration: number; court: string; status: string }
  venueName: string; currency: CurrencyCode; today: string; outdoor: boolean
  rain: { pct: number; at: string; hours: WxHour[] } | null
  likely: boolean; isHost: boolean; hostName: string
  indoor: { id: string; name: string } | null
  dryDate: string | null; refundOn: boolean; choice: string | null
}

const WARN = 'var(--amber-fill)'
const card: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 20 }
const dayWord = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const weekday = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-NZ', { weekday: 'long', timeZone: 'UTC' })

function Option({ icon, title, sub, tag, best, dashed, onClick, disabled, testid, children }: { icon: GlyphName; title: string; sub: string; tag?: string; best?: boolean; dashed?: boolean; onClick?: () => void; disabled?: boolean; testid: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl" data-testid={testid} style={{ border: `1.5px ${dashed ? 'dashed' : 'solid'} ${best ? 'var(--lime)' : 'var(--border)'}`, background: best ? 'color-mix(in srgb, var(--lime) 10%, transparent)' : 'transparent', opacity: disabled ? 0.55 : 1 }}>
      <button type="button" {...whyNot((disabled || !onClick) && sub, onClick)} className="w-full flex items-center gap-3 p-3 text-left aria-disabled:!opacity-100 aria-disabled:cursor-default">
        <span aria-hidden className="shrink-0 grid place-items-center rounded-xl text-[19px]" style={{ width: 40, height: 40, background: 'var(--bg-raised)' }}><Glyph name={icon} /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[14.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{title}{tag && <span className="text-[10px] font-black rounded-full px-1.5 py-0.5" style={{ background: 'var(--lime)', color: '#0b1220', letterSpacing: '0.05em' }}>{tag}</span>}</span>
          <span className="block text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{sub}</span>
        </span>
        {onClick && !disabled && <span aria-hidden className="font-extrabold" style={{ color: 'var(--text-muted)' }}>›</span>}
      </button>
      {children}
    </div>
  )
}

export default function RainOptions(p: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [sure, setSure] = useState(false)
  const [moving, setMoving] = useState(false)
  // Its free times are fetched now, so the page to pick one comes up complete.
  useEffect(() => { if (p.isHost && !moving) getTimesReady(p.booking.id, nearDays(p.today, p.booking.date, 14)) }, [moving]) // eslint-disable-line react-hooks/exhaustive-deps
  const b = p.booking
  const when = `${dayWord(b.date)} · ${fmtClock(b.start)}`

  const act = async (action: 'keep' | 'indoor' | 'cancel') => {
    setBusy(action)
    try {
      const res = await fetch('/api/rain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: b.id, action }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) toast.error(data.error ?? 'Something went wrong. Please try again.')
      else { toast.success(action === 'indoor' ? `Moved indoors to ${data.court}` : action === 'cancel' ? 'Cancelled. Everyone is refunded in full.' : "Keeping it. We'll check again 3 hours before."); router.refresh() }
    } catch { toast.error('Check your connection and try again.') }
    setBusy(null)
  }

  const Shell = ({ children }: { children: React.ReactNode }) => (
    <div className="max-w-[560px] mx-auto flex flex-col gap-4" data-testid="rain-page">
      {children}
      <Link href={`/chat/${b.id}`} className="text-center text-[13.5px] font-bold rounded-full py-3" data-testid="rain-chat" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Open the game chat</Link>
    </div>
  )
  const Done = ({ icon, title, sub, id }: { icon: GlyphName; title: string; sub: string; id: string }) => (
    <Shell><section className="p-5 text-center" style={card} data-testid="rain-done" data-state={id}>
      <div aria-hidden className="text-[34px]"><Glyph name={icon} /></div>
      <div role="heading" aria-level={1} className="text-[20px] font-black mt-1" style={{ color: 'var(--text-primary)' }}>{title}</div>
      <p className="text-[13.5px] mt-1" style={{ color: 'var(--text-muted)' }}>{sub}</p>
    </section></Shell>
  )

  if (b.status === 'cancelled') return p.choice === 'cancelled'
    ? <Done id="cancelled" icon="rain" title="Cancelled because of rain" sub="Everyone on the game is refunded in full." />
    : <Done id="cancelled" icon="cross" title="This game was cancelled" sub={when} />
  if (!p.outdoor) return p.choice === 'indoor'
    ? <Done id="indoor" icon="house" title={`You're playing indoors on ${b.court}`} sub={`${when} · same time, same price`} />
    : <Done id="indoor" icon="house" title="This game is indoors" sub="Rain won't matter. See you on court!" />
  if (!p.likely) return p.choice === 'moved'
    ? <Done id="moved" icon="sun" title="Moved to a drier time" sub={`${when} · ${b.court}`} />
    : <Done id="dry" icon="sun" title="Good news: rain is no longer likely" sub={`${p.rain ? `${p.rain.pct}% chance` : 'No rain expected'} for ${when}`} />

  const r = p.rain!
  return (
    <Shell>
      <section style={card} className="overflow-hidden" data-testid="rain-summary">
        <div className="flex items-center gap-2.5 px-4 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
          <span aria-hidden className="rounded-full shrink-0" style={{ width: 9, height: 9, background: WARN, boxShadow: `0 0 0 4px color-mix(in srgb, ${WARN} 25%, transparent)` }} />
          <div role="heading" aria-level={1} className="text-[18px] font-black" style={{ color: 'var(--text-primary)' }}>Rain is likely at {fmtHour(r.at)}</div>
        </div>
        <p className="px-4 pt-3 text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>{r.pct}% chance during your game on {b.court} (outdoor){p.venueName ? ` at ${p.venueName}` : ''}, {when}.</p>
        {r.hours.length > 0 && (
          <div className="grid gap-1.5 p-3" style={{ gridTemplateColumns: `repeat(${r.hours.length}, minmax(0, 1fr))` }} data-testid="rain-hours">
            {r.hours.map(h => { const wet = h.rain >= 50, game = parseInt(h.time, 10) === parseInt(b.start, 10)
              return <div key={h.time} className="text-center rounded-xl py-2" style={{ background: wet ? 'color-mix(in srgb, var(--amber-fill) 16%, transparent)' : 'var(--bg-raised)', outline: game ? '2px solid var(--lime)' : 'none' }}>
                <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{fmtHour(h.time).replace(' ', '')}</div>
                <div className="text-[15px] font-black" style={{ color: wet ? 'var(--amber-fill)' : 'var(--text-primary)' }}>{h.rain}%</div>
              </div> })}
          </div>
        )}
      </section>

      {p.isHost ? (
        <section className="flex flex-col gap-2" data-testid="rain-options">
          <p className="text-[13px] px-1" style={{ color: 'var(--text-muted)' }}>Pick what suits your group. Everyone in the game is told.</p>
          {p.choice === 'keep' && <p className="text-[12.5px] font-bold px-1" data-testid="rain-kept" style={{ color: 'var(--text-primary)' }}>You're keeping it for now. We'll check again 3 hours before.</p>}
          <Option testid="rain-indoor" icon="house" best={!!p.indoor} tag={p.indoor ? 'Free' : undefined}
            title="Move indoors" sub={p.indoor ? `${p.indoor.name} (indoor) is free at ${fmtClock(b.start)} · same price` : `No indoor court is free at ${fmtClock(b.start)}`}
            disabled={!p.indoor || !!busy} onClick={p.indoor ? () => void act('indoor') : undefined} />
          <Option testid="rain-drier" icon="clock" title="Pick a drier time" sub={p.dryDate ? `${weekday(p.dryDate)} looks dry at ${fmtClock(b.start)}` : 'Choose another day or time'} disabled={!!busy} onClick={() => setMoving(true)} />
          {p.refundOn ? (
            <Option testid="rain-cancel" icon="undo" title="Cancel with a full refund" sub="Rain cancellations are free · everyone is refunded" disabled={!!busy} onClick={() => setSure(true)}>
              {sure && (
                <div className="flex gap-2 px-3 pb-3" data-testid="rain-cancel-confirm">
                  <button type="button" onClick={() => void act('cancel')} disabled={!!busy} className="flex-1 rounded-full py-2.5 text-[13.5px] font-extrabold" style={{ background: 'var(--brand-primary)', color: '#fff' }}>{busy === 'cancel' ? 'Cancelling…' : 'Yes, cancel and refund'}</button>
                  <button type="button" onClick={() => setSure(false)} disabled={!!busy} className="flex-1 rounded-full py-2.5 text-[13.5px] font-bold" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Not now</button>
                </div>
              )}
            </Option>
          ) : (
            <Option testid="rain-cancel" icon="undo" title="Cancel" sub="The club's usual cancellation rules apply" onClick={() => router.push(`/mybookings?open=${b.id}`)} />
          )}
          {p.choice !== 'keep' && <Option testid="rain-keep" dashed icon="umbrella" title="Keep my booking" sub="We'll check again 3 hours before" disabled={!!busy} onClick={() => void act('keep')} />}
        </section>
      ) : (
        <section className="p-4 text-[13.5px]" style={card} data-testid="rain-guest">
          <span style={{ color: 'var(--text-primary)' }}><b>{p.hostName}</b> booked this game and can move it indoors, pick a drier time or cancel it. Everyone who paid a share is refunded in full if it's cancelled.</span>
        </section>
      )}

      {moving && p.isHost && (
        <ChangeBooking rain bookingId={b.id} venueName={p.venueName} currency={p.currency} today={p.today} startDate={b.date} windowDays={14}
          onClose={() => setMoving(false)} onChanged={() => { setMoving(false); router.refresh() }} />
      )}
    </Shell>
  )
}
