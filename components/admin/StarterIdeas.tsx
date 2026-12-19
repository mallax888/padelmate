'use client'
// The five starter ideas on Ideas (lib/ideas.ts). An owner picks the amount and taps Try it (four weeks, then keep
// it or it stops by itself); a manager can only suggest one to the owner. Ideas already running sit in Trying now.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import {
  CREDITS, DEFAULTS, HAPPY_STARTS, IDEA_KINDS, PERCENTS, clock, ideaCopy, type IdeaKind, type IdeaSettings,
} from '@/lib/ideas'
import type { IdeaResult } from '@/lib/ideas-server'

const LABEL = { letterSpacing: '0.14em', color: 'var(--label-blue)' } as const
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const GREEN = '#22b06c'
const ICONS: Record<IdeaKind, string> = {
  welcome: '<path d="M6 3h12l-2 9a4 4 0 0 1-8 0L6 3z"/><path d="M12 16v5M8 21h8"/>',
  happy_hour: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  last_minute: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  bring_friend: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5"/><path d="M17 8v6M14 11h6"/>',
  weekly: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
}

export type RunningIdea = { id: string; kind: IdeaKind; settings: IdeaSettings; state: 'trying' | 'kept'; week: number; daysLeft: number; result?: IdeaResult | null }

export default function StarterIdeas({ mode, venueSlug, sign, price, running, runningKinds: runningList, waiting, ready }: {
  mode: 'owner' | 'manager'; venueSlug: string; sign: string; price: number | null
  // Ideas running at this club (happy hour shows in the price tests below instead, but still counts as running).
  running: RunningIdea[]; runningKinds: IdeaKind[]
  // Ideas a manager has suggested and the owner hasn't acted on: { kind, by }.
  waiting: { kind: IdeaKind; by: string | null }[]
  ready: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [pick, setPick] = useState<{ kind: IdeaKind; settings: IdeaSettings } | null>(null)
  const [sent, setSent] = useState<IdeaKind[]>(waiting.map(w => w.kind))
  const runningKinds = new Set<IdeaKind>(runningList)
  const open = IDEA_KINDS.filter(k => !runningKinds.has(k))

  async function send(method: 'POST' | 'PATCH', url: string, body: object, ok: string, id: string): Promise<boolean> {
    setBusy(id)
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, ...body }) }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    setBusy(null)
    if (!res?.ok) { toast.error(d.error ?? 'Could not save that. Please try again.'); return false }
    toast.success(ok); router.refresh(); return true
  }

  const Chip = ({ on, children, onClick, testId }: { on: boolean; children: React.ReactNode; onClick: () => void; testId?: string }) => (
    <button type="button" onClick={onClick} data-testid={testId} aria-pressed={on}
      className="rounded-full px-4 min-h-[44px] text-[14px] font-extrabold transition-colors"
      style={on ? { background: 'var(--lime)', color: '#14181d', border: '1px solid transparent' } : { background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>{children}</button>
  )

  return (
    <div data-testid="starter-ideas">
      {mode === 'owner' && running.length > 0 && (
        <section className="mb-6" data-testid="ideas-running">
          <div className="text-[11.5px] font-extrabold uppercase mb-2.5 ml-0.5" style={LABEL}>Trying now</div>
          <div className="flex flex-col gap-3">
            {running.map(r => {
              const c = ideaCopy(r.kind, r.settings, sign, price)
              const chip = r.state === 'kept' ? { text: 'Kept', bg: 'rgba(59,130,246,.16)', fg: 'var(--label-blue)' } : { text: `Week ${r.week} of 4`, bg: 'rgba(34,176,108,.16)', fg: GREEN }
              const v = r.result?.verdict
              const tone = v?.tone === 'good' ? { bg: 'rgba(34,176,108,.12)', fg: 'var(--go-text)' } : v?.tone === 'wait' ? { bg: 'rgba(245,158,11,.12)', fg: 'var(--busy-amber)' } : { bg: 'var(--bg-raised)', fg: 'var(--text-muted)' }
              return (
                <div key={r.id} className="rounded-[20px] p-4 sm:p-5" style={CARD} data-testid={`idea-running-${r.kind}`}>
                  <div className="flex items-start gap-3">
                    <span className="flex-none w-10 h-10 rounded-[12px] flex items-center justify-center" style={{ background: 'var(--brand-primary)' }} aria-hidden>
                      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ICONS[r.kind] }} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black" style={{ letterSpacing: '0.1em', color: 'var(--label-blue)' }}>{c.tag}</span>
                        <span className="rounded-full px-2.5 py-1 text-[10.5px] font-black uppercase whitespace-nowrap" style={{ letterSpacing: '0.08em', background: chip.bg, color: chip.fg }} data-testid="idea-week">{chip.text}</span>
                      </span>
                      <span className="block text-[16px] font-black leading-snug mt-0.5" style={{ color: 'var(--text-primary)' }}>{c.title}</span>
                    </span>
                  </div>
                  {r.result && r.result.stats.length > 0 && (
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mt-3" data-testid="idea-stats">
                      {r.result.stats.map(st => (
                        <div key={st.label} className="rounded-[14px] px-3 py-2.5" style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }}>
                          <div className="text-[20px] font-black leading-none" style={{ color: st.good ? 'var(--go-text)' : 'var(--text-primary)' }}>{st.value}</div>
                          <div className="text-[12px] font-bold mt-1" style={{ color: 'var(--text-muted)' }}>{st.label}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {v && <div className="text-[13.5px] font-extrabold rounded-[12px] px-3 py-2.5 mt-2.5" style={{ background: tone.bg, color: tone.fg }} data-testid="idea-verdict">{v.text}</div>}
                  <div className="flex items-center gap-5 mt-1.5">
                    {r.state !== 'kept' && (
                      <button type="button" disabled={busy !== null} className="text-[14px] font-black disabled:opacity-50 min-h-[44px]" style={{ color: 'var(--label-blue)' }}
                        onClick={() => send('PATCH', '/api/admin/ideas', { id: r.id, action: 'keep' }, 'Kept. It keeps running.', r.id)} data-testid="idea-keep">Keep it ›</button>
                    )}
                    <button type="button" disabled={busy !== null} className="text-[14px] font-black disabled:opacity-50 min-h-[44px]" style={{ color: 'var(--text-primary)' }}
                      onClick={() => send('PATCH', '/api/admin/ideas', { id: r.id, action: 'stop' }, 'Stopped from today.', r.id)} data-testid="idea-stop">Stop</button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {open.length > 0 && (
        <section data-testid="ideas-start">
          <div className="text-[11.5px] font-extrabold uppercase mb-2.5 ml-0.5" style={LABEL}>
            {mode === 'manager' ? `Start here · ${open.length} ideas` : open.length === IDEA_KINDS.length ? 'Start here · 5 ideas' : `Start here · ${open.length} more to try`}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {open.map(kind => {
              const c = ideaCopy(kind, DEFAULTS[kind], sign, price)
              const asked = waiting.find(w => w.kind === kind)
              return (
                <div key={kind} className="rounded-[20px] p-4 sm:p-5 flex gap-3.5" style={CARD} data-testid={`idea-${kind}`}>
                  <span className="flex-none w-11 h-11 rounded-[13px] flex items-center justify-center" style={{ background: 'var(--brand-primary)' }} aria-hidden>
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ICONS[kind] }} />
                  </span>
                  <div className="flex-1 min-w-0 flex flex-col">
                    <span className="text-[11px] font-black" style={{ letterSpacing: '0.1em', color: 'var(--label-blue)' }}>{c.tag}</span>
                    <span className="text-[17px] font-black leading-snug mt-0.5" style={{ color: 'var(--text-primary)' }}>{c.title}</span>
                    <span className="text-[14px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{c.why}</span>
                    <span className="self-start text-[12.5px] font-bold rounded-full px-3 py-1 mt-2" style={{ background: 'rgba(59,130,246,.14)', color: 'var(--label-blue)' }}>{c.detail}</span>
                    {mode === 'owner' && asked && (
                      <span className="text-[12.5px] font-extrabold mt-2" style={{ color: 'var(--label-blue)' }} data-testid="idea-asked">{asked.by ?? 'A manager'} suggested this</span>
                    )}
                    <div className="flex items-center gap-2 mt-auto pt-3">
                      {mode === 'owner' ? (
                        <button type="button" className="btn-main btn-main-lime disabled:opacity-50" style={{ borderRadius: 999, minHeight: 44, padding: '0 18px', width: 'auto', fontSize: 14 }} disabled={!ready || busy !== null}
                          onClick={() => setPick({ kind, settings: { ...DEFAULTS[kind] } })} data-testid={`idea-try-${kind}`}>Try it for 4 weeks</button>
                      ) : sent.includes(kind) ? (
                        <span className="text-[13.5px] font-extrabold min-h-[44px] flex items-center" style={{ color: 'var(--label-blue)' }} data-testid={`idea-sent-${kind}`}>✓ Sent to the investor</span>
                      ) : (
                        <button type="button" className="btn-main disabled:opacity-50" style={{ borderRadius: 999, minHeight: 44, padding: '0 18px', width: 'auto', fontSize: 14, background: 'var(--brand-primary)', color: '#fff', borderColor: 'transparent' }} disabled={!ready || busy !== null}
                          onClick={async () => { if (await send('POST', '/api/admin/ideas/suggest', { kind }, 'Sent. The investor will see it in Ideas.', kind)) setSent(s => [...s, kind]) }} data-testid={`idea-suggest-${kind}`}>Suggest to investor</button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {mode === 'owner' && !ready && (
        <p className="text-sm mt-3 rounded-2xl px-4 py-3" style={{ ...CARD, color: 'var(--text-muted)' }} data-testid="ideas-not-ready">Trying these needs the database update 064.</p>
      )}

      {pick && (() => {
        const c = ideaCopy(pick.kind, pick.settings, sign, price)
        const set = (s: IdeaSettings) => setPick({ kind: pick.kind, settings: { ...pick.settings, ...s, ...(s.start ? { end: `${String(Number(s.start.slice(0, 2)) + 2).padStart(2, '0')}:00` } : {}) } })
        return (
          <Sheet label={c.tag.charAt(0) + c.tag.slice(1).toLowerCase()} title={c.title} action="Start for 4 weeks" busy={busy === pick.kind} testId="idea-confirm"
            onClose={() => setPick(null)}
            onAction={async () => { if (await send('POST', '/api/admin/ideas', { kind: pick.kind, settings: pick.settings }, 'Started. It runs for 4 weeks.', pick.kind)) setPick(null) }}>
            {(pick.kind === 'happy_hour' || pick.kind === 'last_minute') && (
              <>
                <div className="text-[13px] font-extrabold mt-4" style={{ color: 'var(--text-muted)' }}>How much off</div>
                <div className="flex gap-2 mt-2">{PERCENTS.map(p => <Chip key={p} on={pick.settings.percent === p} onClick={() => set({ percent: p })} testId={`idea-percent-${p}`}>{p}%</Chip>)}</div>
              </>
            )}
            {pick.kind === 'happy_hour' && (
              <>
                <div className="text-[13px] font-extrabold mt-4" style={{ color: 'var(--text-muted)' }}>Two hours from</div>
                <div className="flex flex-wrap gap-2 mt-2">{HAPPY_STARTS.map(t => <Chip key={t} on={pick.settings.start === t} onClick={() => set({ start: t })} testId={`idea-start-${t.slice(0, 2)}`}>{clock(t)}</Chip>)}</div>
              </>
            )}
            {pick.kind === 'bring_friend' && (
              <>
                <div className="text-[13px] font-extrabold mt-4" style={{ color: 'var(--text-muted)' }}>Credit for each of them</div>
                <div className="flex gap-2 mt-2">{CREDITS.map(n => <Chip key={n} on={pick.settings.credit === n} onClick={() => set({ credit: n })} testId={`idea-credit-${n}`}>{sign}{n}</Chip>)}</div>
              </>
            )}
            <p className="text-[14px] mt-4 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{HOW[pick.kind]}</p>
          </Sheet>
        )
      })()}
    </div>
  )
}

const HOW: Record<IdeaKind, string> = {
  welcome: 'From today, a player\'s first booking at your club shows "First visit · free drink" on Today, so the desk knows. After 4 weeks it stops by itself, unless you keep it.',
  happy_hour: 'From today, those two hours on weekdays cost less for new bookings. Bookings already made keep their price. After 4 weeks prices go back by themselves, unless you keep it.',
  last_minute: 'A court still free 2 hours before it starts is cheaper for anyone who books it, and your players get one alert a day at most. After 4 weeks it stops by itself, unless you keep it.',
  bring_friend: 'Players get a link to share from Home. When a friend signs up with it and plays their first game here, both get the credit to spend at your club. After 4 weeks it stops by itself, unless you keep it.',
  weekly: 'Players who booked the same day and time twice get one friendly note offering it every week. Each player hears once. After 4 weeks it stops by itself, unless you keep it.',
}
