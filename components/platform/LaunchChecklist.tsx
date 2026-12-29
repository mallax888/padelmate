'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'
import type { Item, Section } from '@/lib/launch-checklist'

// Launch checklist, layout A: a progress card, then each section's steps. Hand steps tick with a tap (who + when is
// saved); Auto steps show what the app sees and can't be ticked by hand.
const LIME = 'var(--lime)'
const whenText = (iso: string) => new Date(iso).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', timeZone: 'Pacific/Auckland' })
const done = (i: Item) => (i.auto ? i.auto === 'on' : !!i.tick?.done)

export default function LaunchChecklist({ sections: start, ready, days, month }: { sections: Section[]; ready: boolean; days: number; month: string }) {
  const [sections, setSections] = useState(start)
  const [busy, setBusy] = useState<string | null>(null)
  const items = sections.flatMap(s => s.items)
  const total = items.length
  const count = items.filter(done).length

  const setTick = (key: string, tick: Item['tick']) =>
    setSections(ss => ss.map(s => ({ ...s, items: s.items.map(i => (i.key === key ? { ...i, tick } : i)) })))

  async function toggle(i: Item) {
    if (i.auto) { toast(i.auto === 'on' ? 'This one ticks itself: the app can see it working.' : `This one ticks itself once it’s working. ${i.detail}`); return }
    if (!ready) { toast.error('Ticking steps needs the database update 077.'); return }
    if (busy) return
    const before = i.tick
    const next = !i.tick?.done
    setBusy(i.key); setTick(i.key, { done: next, by: next ? 'You' : null, at: next ? new Date().toISOString() : null })
    const res = await fetch('/api/platform/launch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: i.key, done: next }) }).catch(() => null)
    const d = await res?.json().catch(() => ({})) ?? {}
    setBusy(null)
    if (!res?.ok) { setTick(i.key, before); toast.error(d.error ?? 'Could not save that. Please try again.'); return }
    setTick(i.key, { done: next, by: d.by ?? null, at: d.at ?? null })
    toast.success(next ? `Ticked: ${i.title}` : `Unticked: ${i.title}`)
  }

  const daysText = days > 1 ? `${days} days to go` : days === 1 ? '1 day to go' : days === 0 ? 'Launch day' : `${-days} days since launch`
  return (
    <div className="flex flex-col gap-4" data-testid="launch-checklist">
      <div className="rounded-[20px] p-5" data-testid="launch-progress" style={{ background: 'linear-gradient(135deg,#1e3a8a,#2563eb)', color: '#fff', boxShadow: 'var(--shadow-float)' }}>
        <div className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'rgba(255,255,255,.75)' }}>Launch · end of {month}</div>
        <div className="flex items-end justify-between gap-3 mt-1.5 flex-wrap">
          <div className="text-[28px] font-black leading-none" data-testid="launch-count">{count} of {total} done</div>
          <div className="text-[13.5px] font-extrabold" style={{ color: LIME }}>{daysText}</div>
        </div>
        <div className="mt-3 rounded-full overflow-hidden" style={{ height: 8, background: 'rgba(255,255,255,.18)' }}>
          <div style={{ width: `${total ? (count / total) * 100 : 0}%`, height: '100%', background: LIME, transition: 'width .3s' }} />
        </div>
      </div>
      {!ready && <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Hand ticks need the database update 077. The Auto steps below already work.</p>}
      {/* Two columns on a computer. */}
      <div className="flex flex-col gap-4 lg:block lg:columns-2 lg:gap-4">
      {sections.map(s => {
        const n = s.items.filter(done).length
        return (
          <section key={s.title} className="rounded-[20px] p-4 sm:p-5 lg:mb-4 lg:break-inside-avoid" data-testid="launch-section" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{s.title}</h2>
              <span className="text-[12px] font-extrabold rounded-full px-2.5 py-1" style={{ background: n === s.items.length ? 'rgba(34,176,108,.15)' : 'var(--bg-raised)', color: n === s.items.length ? '#16a34a' : 'var(--text-muted)' }}>{n} of {s.items.length}</span>
            </div>
            <div className="flex flex-col">
              {s.items.map((i, k) => <Row key={i.key} i={i} first={k === 0} busy={busy === i.key} onTap={() => toggle(i)} />)}
            </div>
          </section>
        )
      })}
      </div>
    </div>
  )
}

function Row({ i, first, busy, onTap }: { i: Item; first: boolean; busy: boolean; onTap: () => void }) {
  const isDone = done(i)
  const warn = i.auto && i.auto !== 'on'
  const box = isDone
    ? { background: i.auto ? '#22b06c' : LIME, border: '0', color: i.auto ? '#fff' : '#0b1220' }
    : warn ? { background: i.auto === 'off' ? 'rgba(229,72,77,.14)' : 'rgba(217,119,6,.14)', border: '0', color: i.auto === 'off' ? '#e5484d' : '#d97706' }
    : { background: 'transparent', border: '2px solid var(--border-strong, var(--border))', color: 'transparent' }
  return (
    <div className="flex gap-3 items-start py-3" data-testid="launch-item" data-key={i.key} data-done={isDone ? 'yes' : 'no'} data-auto={i.auto ? 'yes' : 'no'}
      style={{ borderTop: first ? 0 : '1px solid var(--border)' }}>
      <button type="button" onClick={onTap} aria-pressed={isDone} aria-label={`${isDone ? 'Untick' : 'Tick'} ${i.title}`} data-testid="launch-tick"
        aria-disabled={i.auto ? true : undefined}
        className="shrink-0 rounded-[8px] grid place-items-center text-[14px] font-black"
        style={{ width: 26, height: 26, marginTop: 1, cursor: i.auto ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, ...box }}>
        {isDone ? '✓' : warn ? '!' : ''}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[14px] font-extrabold" style={{ color: 'var(--text-primary)', textDecoration: isDone && !i.auto ? 'line-through' : 'none', textDecorationColor: 'var(--text-subtle)' }}>{i.title}</span>
          {i.auto && <span className="text-[10.5px] font-extrabold uppercase rounded-full px-2 py-0.5" style={{ letterSpacing: '0.08em', background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>Auto</span>}
        </div>
        <div className="text-[12.5px] mt-0.5 break-words" style={{ color: 'var(--text-muted)' }}>{i.detail}</div>
        {i.link && (
          <a href={i.link.href} {...(/^https?:/.test(i.link.href) ? { target: '_blank', rel: 'noreferrer' } : {})} data-testid="launch-item-link"
            className="inline-block text-[12.5px] font-extrabold mt-1 py-0.5" style={{ color: 'var(--brand-primary-text)' }}>{i.link.label} ›</a>
        )}
        {i.tick?.done && i.tick.by && <div className="text-[12px] mt-0.5 font-bold" style={{ color: 'var(--text-subtle)' }} data-testid="launch-by">Ticked by {i.tick.by}{i.tick.at ? ` · ${whenText(i.tick.at)}` : ''}</div>}
      </div>
    </div>
  )
}
