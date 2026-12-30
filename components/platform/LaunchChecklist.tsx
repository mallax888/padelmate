'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'
import type { Item, Section as Group } from '@/lib/launch-checklist'
import type { Check } from '@/lib/system-check'
import Fold from '@/components/ui/Fold'
import SystemCheck from '@/components/platform/SystemCheck'
import { BlueCard, Note, Rows, Section, blueWords } from '@/components/ui/PageParts'

// Launch checklist: how far along it is, the next two things to do, then every group's steps. Hand steps tick with a tap (who + when is
// saved); Auto steps show what the app sees and can't be ticked by hand.
const LIME = 'var(--lime)'
const whenText = (iso: string) => new Date(iso).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', timeZone: 'Pacific/Auckland' })
const done = (i: Item) => (i.auto ? i.auto === 'on' : !!i.tick?.done)

export default function LaunchChecklist({ sections: start, ready, days, month, checks = [] }: { sections: Group[]; ready: boolean; days: number; month: string; /** What the list above doesn't cover: the phone apps' own switches. */ checks?: Check[] }) {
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
  // The next two things only a person can do, in the list's own order.
  const next = sections.flatMap(s => s.items.map(i => ({ i, section: s.title }))).filter(x => !x.i.auto && !done(x.i)).slice(0, 2)
  return (
    <div data-testid="launch-checklist">
      <BlueCard testId="launch-progress">
        <p className="text-[13.5px] font-bold" style={blueWords}>End of {month} · {daysText}</p>
        <div className="text-[28px] font-black leading-tight" style={{ letterSpacing: '-0.03em' }} data-testid="launch-count">{count} of {total} done</div>
        <div className="mt-2 h-2 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,.22)' }}><div className="h-full rounded-full" style={{ width: `${total ? (count / total) * 100 : 0}%`, background: LIME, transition: 'width .3s' }} /></div>
      </BlueCard>
      {!ready && <Note>Hand ticks need the database update 077. The steps that tick themselves already work.</Note>}
      {next.length > 0 && (
        <Section title="Do these next" testId="launch-next">
          <Rows>{next.map(({ i, section }) => (
            <a key={i.key} href={`#${slugOf(section)}`} className="flex items-center gap-3 px-4 py-2.5" style={{ minHeight: 60 }} data-testid="launch-next-row">
              <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold" style={{ color: 'var(--text-primary)' }}>{i.title}</span><span className="block text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{i.detail}</span></span>
              <span aria-hidden className="text-[20px] leading-none" style={{ color: 'var(--text-subtle)' }}>›</span>
            </a>))}</Rows>
        </Section>
      )}
      <h2 className="text-[16px] font-black px-1 mt-5 mb-2" style={{ color: 'var(--text-primary)' }}>Everything</h2>
      {/* One card of groups on a phone, each opening its steps; two columns with every step showing on a computer. */}
      <div className="rounded-[18px] overflow-hidden border border-[var(--border)] bg-[var(--bg-surface)] [&>*+*]:border-t [&>*]:border-[var(--border)] lg:rounded-none lg:overflow-visible lg:border-0 lg:bg-transparent lg:block lg:columns-2 lg:gap-4">
        {sections.map(s => {
          const n = s.items.filter(done).length
          return (
            <Fold key={s.title} id={slugOf(s.title)} testId="launch-section" title={s.title} right={`${n} of ${s.items.length}`} className={PART}>
              {s.items.map((i, k) => <Row key={i.key} i={i} first={k === 0} busy={busy === i.key} onTap={() => toggle(i)} />)}
            </Fold>
          )
        })}
        {checks.length > 0 && <Fold id="phone-apps" testId="system-check" title="Phone apps" right={`${checks.filter(c => c.state === 'on').length} of ${checks.length}`} className={PART}><SystemCheck checks={checks} /></Fold>}
      </div>
    </div>
  )
}
const PART = 'lg:mb-4 lg:break-inside-avoid lg:rounded-[18px] lg:border lg:border-[var(--border)] lg:bg-[var(--bg-surface)]'
const slugOf = (t: string) => t.toLowerCase().replace(/[^a-z]+/g, '-')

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
          {i.auto && <span className="text-[12px] font-semibold" style={{ color: 'var(--text-muted)' }}>ticks itself</span>}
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
