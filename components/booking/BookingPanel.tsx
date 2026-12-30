'use client'
// Beside the questions on a computer: the game as a ticket that fills in with every answer, then how busy the day is
// (while picking a day, a length and a time) or a reminder that the price can be split.
import type { DayShape } from '@/lib/court-busy'
import { fmtClock, fmtHour } from '@/lib/clock'
import { fromMinutes } from '@/lib/venue-hours'
import { CourtTile } from '@/components/booking/BookingTicket'

const SOFT = '#cfe0ff', LIME = '#d4f53c'
const head = 'text-[11px] font-black uppercase'

export type PanelGame = { club: string | null; day: string | null; length: string | null; time: string | null; court: string | null; price: string | null; from: string | null; each: string | null }

export default function BookingPanel({ game: g, look }: { game: PanelGame; /** The day the mouse is on, or the one they picked. */ look: { title: string; closed: boolean; shape: DayShape | null } | null }) {
  const rows = [['Length', g.length], ['Time', g.time]] as const, next = !g.day ? null : !g.length ? 'Length' : !g.time ? 'Time' : null
  const s = look?.shape ?? null, hours = s?.hours ?? []
  return (
    <>
      <section className="relative text-white" data-testid="booking-summary" style={{ background: 'linear-gradient(160deg, #2f6fd6, #1d3f8d)', borderRadius: 24, boxShadow: 'var(--shadow-float)' }}>
        <div className="px-5 pt-5 pb-[18px]">
          <div className={head} style={{ letterSpacing: '0.14em', color: SOFT }}>Your game</div>
          <div className="flex items-center gap-4 mt-3">
            {g.court ? <CourtTile name={g.court} size={70} /> : (
              <span aria-hidden className="shrink-0 flex flex-col items-center justify-center font-black" style={{ width: 70, height: 70, borderRadius: 18, border: '2px dashed rgba(255,255,255,.55)' }}>
                <span style={{ fontSize: 9, letterSpacing: '0.14em' }}>COURT</span><span className="leading-none" style={{ fontSize: 28 }}>?</span>
              </span>
            )}
            <div className="min-w-0">
              <div className="text-[26px] font-black leading-[1.05]" style={{ letterSpacing: '-0.03em' }} data-testid="panel-day">{g.day ?? 'Pick a day'}<span style={{ color: LIME }}>.</span></div>
              <div className="text-[13.5px] mt-1.5" style={{ color: '#dbe7ff' }}>{g.club ?? 'Pick a club first'}</div>
            </div>
          </div>
        </div>
        <div aria-hidden className="relative mx-5" style={{ borderTop: '2px dashed rgba(255,255,255,.35)' }}>
          {(['left', 'right'] as const).map(k => <span key={k} className="absolute rounded-full" style={{ width: 24, height: 24, top: -13, [k]: -32, background: 'var(--bg-base)', clipPath: k === 'left' ? 'inset(0 0 0 12px)' : 'inset(0 12px 0 0)' }} />)}
        </div>
        <div className="px-5 pt-3.5 pb-5">
          {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1.5 text-[14px]"><span style={{ color: '#d6e4ff' }}>{k}</span><b className="font-extrabold text-right" style={v ? undefined : { color: next === k ? LIME : '#a9c3f3', fontWeight: 700 }}>{v ?? (next === k ? 'Up next' : '–')}</b></div>)}
          <div className="flex justify-between items-baseline gap-3 mt-2 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,.22)' }}>
            <span className="text-[14px]" style={{ color: '#d6e4ff' }}>{g.price ? 'Court price' : 'From'}</span>
            <b className="text-[25px] font-black leading-none" data-testid="booking-summary-price">{g.price ?? g.from ?? '–'}</b>
          </div>
          {g.each && <div className="text-[12.5px] text-right mt-1.5" style={{ color: SOFT }} data-testid="panel-each">{g.each} each with four of you</div>}
        </div>
      </section>

      {look ? (
        <section className="rounded-[20px] p-5" data-testid="day-chart" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
          <div className={head} style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>{look.title} so far</div>
          {look.closed ? <p className="text-[14px] mt-3" style={{ color: 'var(--text-muted)' }}>The club is closed that day.</p> : !s ? <p className="text-[14px] mt-3" style={{ color: 'var(--text-muted)' }}>Checking the courts…</p> : (
            <>
              <div className="flex items-end gap-1 mt-3" style={{ height: 66 }} role="img" aria-label={`How busy ${look.title} is, hour by hour`}>
                {hours.map(h => <span key={h.at} data-testid="day-bar" data-full={h.full.toFixed(2)} title={`${fmtHour(fromMinutes(h.at))}: ${h.full >= 1 ? 'full' : h.full === 0 ? 'free' : `${Math.round(h.full * 100)}% booked`}`} className="flex-1 rounded-t-[5px]"
                  style={{ height: `${Math.max(6, h.full * 100)}%`, background: h.full >= 0.35 ? '#5b9bff' : 'color-mix(in srgb, var(--text-subtle) 45%, transparent)' }} />)}
              </div>
              {hours.length > 1 && <div className="flex justify-between text-[11px] font-bold mt-1.5" style={{ color: 'var(--text-muted)' }}><span>{fmtHour(fromMinutes(hours[0].at))}</span><span>{fmtHour(fromMinutes(hours[Math.floor(hours.length / 2)].at))}</span><span>{fmtHour(fromMinutes(hours[hours.length - 1].at + 60))}</span></div>}
              <div className="text-[13.5px] font-extrabold mt-3.5" style={{ color: 'var(--text-primary)' }}>{s.free.length === 0 ? 'No courts left' : s.evening ? 'Evening spots still free' : 'Still free'}</div>
              {s.free.length > 0 && <div className="text-[14px] mt-1" style={{ color: 'var(--text-muted)' }} data-testid="day-free">{s.free.map(m => fmtClock(fromMinutes(m))).join(' · ')}</div>}
            </>
          )}
        </section>
      ) : (
        <section className="rounded-[20px] p-5 flex items-center gap-4" data-testid="split-card" data-panel-free style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
          <span aria-hidden className="flex shrink-0">
            {[0, 1, 2, 3].map(i => <span key={i} className="grid place-items-center rounded-full font-black" style={{ width: 34, height: 34, marginLeft: i ? -9 : 0, fontSize: i ? 14 : 10.5, ...(i ? { background: 'var(--bg-surface)', border: '2px dashed var(--text-subtle)', color: 'var(--text-muted)' } : { background: LIME, color: '#17240a' }) }}>{i ? '+' : 'You'}</span>)}
          </span>
          <span className="text-[13.5px] leading-snug" style={{ color: 'var(--text-muted)' }}><b className="block font-black" style={{ color: 'var(--text-primary)' }}>Split it four ways</b>{g.court ? '' : 'Add friends at the end. '}Everyone pays their own share.</span>
        </section>
      )}
    </>
  )
}
