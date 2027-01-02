'use client'
// "Getting started" on Today. Owners see the club's five steps (each ticks itself from the club's own data) and the
// front desk's tips; the front desk sees only their tips. It goes away once every step is done, or when hidden.
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { allDone, doneCount, type DeskTip, type StartAction, type StartStep } from '@/lib/getting-started'
import { usePlace } from '@/lib/use-place'

const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const ROW = { background: 'var(--bg-base)', border: '1px solid var(--border)' } as const
const PICKED = { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)', border: '1px solid transparent' } as const
const PILL = { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const
const LABEL = { color: 'var(--label-blue)' } as const
const GREEN = '#22b06c', LIME = '#d4f53c'

export type GettingStartedProps = { venueSlug: string; clubName: string; owner: boolean; steps: StartStep[]; tips: DeskTip[] }

export default function GettingStarted({ venueSlug, clubName, owner, steps, tips }: GettingStartedProps) {
  const router = useRouter()
  const [tab, setTab] = usePlace<'owner' | 'desk'>('steps', owner ? 'owner' : 'desk')
  const [busy, setBusy] = useState(false)
  const [gone, setGone] = useState(false)
  const current = steps.find(s => !s.done)?.key
  const done = doneCount(steps)

  const post = (action: 'hide' | 'desk-sheet') =>
    fetch('/api/admin/getting-started', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, action }), keepalive: true })
      .then(async r => ({ ok: r.ok, d: await r.json().catch(() => ({})) })).catch(() => ({ ok: false, d: {} as any }))

  async function hide() {
    setBusy(true)
    const { ok, d } = await post('hide')
    setBusy(false)
    if (!ok) { toast.error(d.error ?? 'Could not hide it. Please try again.'); return }
    setGone(true); router.refresh()
  }
  const opened = (a: StartAction) => { if (a.track) void post(a.track).then(() => router.refresh()) }

  if (gone || (owner && allDone(steps))) return null

  const ActionLink = ({ a, big }: { a: StartAction; big?: boolean }) => {
    const cls = big ? 'btn-main btn-main-lime mt-3 w-full' : 'inline-block mt-1.5 text-[13.5px] font-black'
    const style = big ? { borderRadius: 14 } : { color: 'var(--label-blue)' }
    const testId = `start-go-${a.track ?? a.href.split('?')[0].split('/').filter(Boolean).pop()}`
    return a.newTab
      ? <a href={a.href} target="_blank" rel="noreferrer" className={cls} style={style} onClick={() => opened(a)} data-testid={testId}>{a.label}{big ? '' : ' ›'}</a>
      : <Link href={a.href} className={cls} style={style} data-testid={testId}>{a.label}{big ? '' : ' ›'}</Link>
  }

  return (
    <section className="rounded-[22px] p-5 sm:p-6 mt-5 w-full max-w-[760px]" style={CARD} data-testid="getting-started">
      <div className="text-[13px] font-extrabold" style={LABEL}>Getting started</div>
      <h2 className="text-[22px] sm:text-[24px] font-black leading-tight mt-1" style={{ color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
        {owner ? `Get ${clubName} ready` : `Your shift at ${clubName}`}
      </h2>
      {owner ? (
        <>
          <p className="text-[14px] mt-1" style={{ color: 'var(--text-muted)' }}>Five quick steps. This card stays on Today until they are done.</p>
          <div className="mt-3 h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-raised)' }}>
            <span className="block h-full rounded-full" style={{ width: `${(done / steps.length) * 100}%`, background: GREEN }} />
          </div>
          <div className="text-[12.5px] font-bold mt-1.5" style={{ color: 'var(--text-muted)' }} data-testid="start-progress">{done} of {steps.length} done</div>
          <div className="flex gap-2 mt-4" role="tablist">
            {([['owner', 'Investor'], ['desk', 'Manager']] as const).map(([k, t]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="rounded-full px-4 py-2 text-[13px] font-extrabold" style={tab === k ? PICKED : PILL} data-testid={`start-tab-${k}`}>{t}</button>
            ))}
          </div>
        </>
      ) : (
        <p className="text-[14px] mt-1" style={{ color: 'var(--text-muted)' }}>Everything you need for a shift, in a minute.</p>
      )}

      <div className="flex flex-col gap-2.5 mt-4">
        {tab === 'owner' ? steps.map((s, i) => {
          const now = s.key === current
          return (
            <div key={s.key} className="rounded-[18px] p-4" style={{ ...ROW, ...(now ? { borderColor: 'rgba(212,245,60,.55)' } : {}) }} data-testid={`start-step-${s.key}`} data-done={s.done ? 'yes' : 'no'}>
              <div className="grid grid-cols-[30px_1fr] gap-3 items-start">
                <span className="w-[28px] h-[28px] rounded-full grid place-items-center text-[13px] font-black"
                  style={s.done ? { background: GREEN, color: '#062b17' } : now ? { background: LIME, color: '#17240a' } : { border: '2px solid var(--border)', color: 'var(--text-muted)' }}>
                  {s.done ? '✓' : i + 1}
                </span>
                <div className="min-w-0">
                  <div className="text-[16px] font-black" style={{ color: s.done ? 'var(--text-muted)' : 'var(--text-primary)' }}>{s.title}</div>
                  {!s.done && <p className="text-[13.5px] mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{s.text}</p>}
                  {!s.done && !now && s.action && <ActionLink a={s.action} />}
                </div>
              </div>
              {now && s.action && <ActionLink a={s.action} big />}
            </div>
          )
        }) : tips.map(t => (
          <div key={t.key} className="rounded-[18px] p-4" style={ROW} data-testid={`start-tip-${t.key}`}>
            <div className="text-[16px] font-black" style={{ color: 'var(--text-primary)' }}>{t.title}</div>
            <p className="text-[13.5px] mt-0.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{t.text}</p>
            {t.key === 'colours' && (
              <div className="flex gap-4 mt-2 text-[12.5px] font-bold" style={{ color: 'var(--text-muted)' }}>
                {([['Paid', GREEN], ['Unpaid', '#ef4444'], ['Due', '#f59e0b']] as const).map(([l, c]) => (
                  <span key={l} className="inline-flex items-center gap-1.5"><i className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: c }} />{l}</span>
                ))}
              </div>
            )}
            {t.action && <ActionLink a={t.action} />}
          </div>
        ))}
      </div>

      <button type="button" disabled={busy} onClick={hide} className="block mx-auto mt-1.5 -mb-2 px-4 min-h-[44px] text-[13.5px] font-bold disabled:opacity-50" style={{ color: 'var(--text-muted)' }} data-testid="start-hide">
        {owner ? 'Hide this card' : 'Got it, hide this'}
      </button>
    </section>
  )
}
