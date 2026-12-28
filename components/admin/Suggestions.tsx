'use client'
// Suggestions (owners only): price ideas from the club's last eight weeks of bookings, each one tried for four weeks
// before it is kept, and a nudge for players who have drifted away. Nothing changes until the owner presses Try it.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import PageTitle from '@/components/ui/PageTitle'
import ClubPicker from '@/components/ui/ClubPicker'
import Sheet from '@/components/ui/Sheet'
import MessageSheet from '@/components/players/MessageSheet'
import type { Clue, Clues, Suggestion, TestProgress } from '@/lib/insights'
import Glyph, { type GlyphName } from '@/components/ui/Glyph'
import { HERO_BG } from '@/components/ui/PageHero'
import StarterIdeas, { type RunningIdea } from '@/components/admin/StarterIdeas'
import type { IdeaKind } from '@/lib/ideas'

const LABEL = { letterSpacing: '0.14em', color: 'var(--label-blue)' } as const
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const TAGS: Record<Suggestion['kind'], { bg: string; fg: string }> = {
  quiet: { bg: 'rgba(59,130,246,.16)', fg: 'var(--label-blue)' },
  full: { bg: 'rgba(245,158,11,.16)', fg: '#f59e0b' },
  court: { bg: 'var(--bg-raised)', fg: 'var(--text-muted)' },
  players: { bg: 'rgba(239,68,68,.14)', fg: '#ef6b6b' },
}
const GREEN = '#22b06c'

const CLUE: Record<Clue['key'], { icon: GlyphName; bg: string; fg: string }> = {
  busy: { icon: 'trend', bg: 'rgba(212,245,60,.16)', fg: 'var(--lime-text)' }, back: { icon: 'people', bg: 'rgba(212,245,60,.16)', fg: 'var(--lime-text)' },
  empty: { icon: 'clock', bg: 'rgba(59,130,246,.14)', fg: 'var(--label-blue)' }, court: { icon: 'grid', bg: 'rgba(59,130,246,.14)', fg: 'var(--label-blue)' },
}

// Before there are enough games for price ideas: how far along the club is, and what its games already show.
function FirstClues({ c }: { c: Clues }) {
  const R = 33, C = 2 * Math.PI * R, part = Math.min(1, c.games / c.need)
  const next = c.left > 0 ? (c.fourWeeks ? `${c.left} more and we\u2019ll suggest prices too` : `${c.left} more, over four weeks, and we\u2019ll suggest prices too`) : 'Price ideas start after four weeks of bookings'
  return (
    <div className="mb-4 grid lg:grid-cols-[1fr_1.4fr] gap-2.5 items-start" data-testid="suggestions-not-enough">
      <div className="rounded-[24px] p-5 flex items-center gap-4" style={{ background: HERO_BG, boxShadow: 'var(--shadow-float)', color: '#ffffff' }}>
        <svg width="76" height="76" viewBox="0 0 76 76" className="shrink-0" role="img" aria-label={`${c.games} of ${c.need} games`} data-testid="clues-ring">
          <circle cx="38" cy="38" r={R} fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="9" />
          {part > 0 && <circle cx="38" cy="38" r={R} fill="none" stroke="#d4f53c" strokeWidth="9" strokeLinecap="round" strokeDasharray={C.toFixed(1)} strokeDashoffset={(C * (1 - part)).toFixed(1)} transform="rotate(-90 38 38)" />}
          <text x="38" y="45.5" textAnchor="middle" fontSize="22" fontWeight="900" fill="#ffffff">{c.games}</text>
        </svg>
        <div className="min-w-0">
          <div className="text-[19px] font-black leading-[1.12]" style={{ letterSpacing: '-0.02em' }}>
            {c.games === 0 ? 'No games yet' : <>{c.games} {c.games === 1 ? 'game' : 'games'} in{c.list.length > 0 && <>.<br />Here&rsquo;s what we see</>}</>}<span style={{ color: '#d4f53c' }}>.</span>
          </div>
          <div className="text-[12.5px] mt-1.5" style={{ color: '#d6e4ff' }} data-testid="clues-next">{c.games === 0 ? 'What stands out shows here after your first few games' : next}</div>
        </div>
      </div>
      {c.list.length > 0 && (
        <ul className="rounded-[20px] px-4" style={CARD} data-testid="clues">
          {c.list.map((x, k) => (
            <li key={x.key} className="flex items-center gap-3 py-3" style={{ borderTop: k ? '1px solid var(--border)' : 'none' }} data-testid={`clue-${x.key}`}>
              <span aria-hidden className="w-[38px] h-[38px] rounded-[12px] grid place-items-center shrink-0" style={{ background: CLUE[x.key].bg, color: CLUE[x.key].fg }}><Glyph name={CLUE[x.key].icon} size={19} /></span>
              <span className="min-w-0"><span className="block text-[14.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{x.title}</span>
                <span className="block text-[12.5px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{x.text}</span></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export type SuggestionsProps = {
  clubs: { slug: string; name: string }[]; venueSlug: string; clubName: string; ready: boolean; enough: boolean
  suggestions: Suggestion[]; tests: TestProgress[]; testsGain: number; sign: string
  // Plain facts from the games so far, shown until there are enough for price ideas; and the five starter ideas.
  clues: Clues
  starter: { price: number | null; running: RunningIdea[]; runningKinds: IdeaKind[]; waiting: { kind: IdeaKind; by: string | null }[]; ready: boolean }
}

export default function Suggestions({ clubs, venueSlug, clubName, ready, enough, suggestions, tests, testsGain, sign, clues, starter }: SuggestionsProps) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<Suggestion | null>(null)
  const [message, setMessage] = useState<number | null>(null)
  const money = (n: number) => `${n < 0 ? '−' : ''}${sign}${Math.abs(n).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  async function call(method: 'POST' | 'PATCH', url: string, body: object, ok: string, id: string) {
    setBusy(id)
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, ...body }) }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    setBusy(null)
    if (!res?.ok) { toast.error(d.error ?? 'Could not save that. Please try again.'); return false }
    toast.success(ok); router.refresh(); return true
  }

  return (
    <div className="w-full max-w-[1100px]" data-testid="suggestions">
      <PageTitle sub={`Ready-made ways to fill your courts · ${clubName}`}>Ideas</PageTitle>
      {clubs.length > 1 && <ClubPicker choices={clubs} current={venueSlug} hrefPrefix="/admin/suggestions?venue=" />}
      <div className="flex flex-wrap items-start justify-end gap-3 mb-5 empty:hidden">
        {tests.length > 0 && (
          <span className="rounded-full px-4 py-2.5 text-[13.5px] font-extrabold" style={{ ...CARD, boxShadow: 'none', color: 'var(--text-primary)' }} data-testid="tests-gain">
            Tests so far: <b style={{ color: testsGain >= 0 ? GREEN : '#ef6b6b' }}>{testsGain >= 0 ? '+' : ''}{money(testsGain)}</b>
          </span>
        )}
      </div>

      <StarterIdeas mode="owner" venueSlug={venueSlug} sign={sign} {...starter} />

      <div className="text-[11.5px] font-extrabold uppercase mt-8 mb-2.5 ml-0.5" style={LABEL}>From your bookings</div>
      {!ready && (
        <p className="text-sm mb-4 rounded-2xl px-4 py-3" style={{ ...CARD, color: 'var(--text-muted)' }} data-testid="suggestions-not-ready">
          Trying a price needs the database update 050. The suggestions below are ready to read in the meantime.
        </p>
      )}

      {!enough && (
        <FirstClues c={clues} />
      )}
      {suggestions.length === 0 ? (enough && (
        <div className="rounded-[20px] p-8 text-center text-[14px]" style={{ ...CARD, color: 'var(--text-muted)' }} data-testid="suggestions-empty">
          No suggestions right now. They appear when something in {clubName}&apos;s bookings stands out.
        </div>
      )) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {suggestions.map(s => (
            <div key={s.key} className="rounded-[22px] p-5 sm:p-6 flex flex-col" style={CARD} data-testid={`suggestion-${s.kind}`}>
              <div className="flex items-center justify-between gap-3">
                <span className="rounded-full px-3 py-1 text-[11px] font-black uppercase" style={{ letterSpacing: '0.12em', background: TAGS[s.kind].bg, color: TAGS[s.kind].fg }}>{s.tag}</span>
                {s.biggest && <span className="text-[12.5px] font-extrabold" style={{ color: 'var(--text-muted)' }}>Biggest gain</span>}
              </div>
              <div className="text-[20px] sm:text-[22px] font-black mt-3 leading-tight" style={{ color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>{s.title}</div>
              <p className="text-[14px] mt-2 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{s.body}</p>
              {s.now != null && s.likely != null && (
                <div className="grid grid-cols-2 gap-3 mt-4">
                  {([['Now', s.now, 'var(--text-primary)'], ['Likely', s.likely, GREEN]] as const).map(([t, v, c]) => (
                    <div key={t} className="rounded-[16px] px-4 py-3" style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }}>
                      <div className="text-[12.5px] font-bold" style={{ color: 'var(--text-muted)' }}>{t}</div>
                      <div className="text-[24px] font-black" style={{ color: c }}>{money(v)}<span className="text-[12px] font-bold ml-0.5" style={{ color: 'var(--text-muted)' }}>/mo</span></div>
                    </div>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-[2fr_1fr] gap-3 mt-auto pt-5">
                {s.kind === 'players'
                  ? <button type="button" className="btn-main btn-main-lime" style={{ borderRadius: 16 }} onClick={() => setMessage(s.players ?? 0)} data-testid="suggestion-message">Write the message</button>
                  : <button type="button" className="btn-main btn-main-lime disabled:opacity-50" style={{ borderRadius: 16 }} disabled={!ready || busy !== null} onClick={() => setConfirm(s)} data-testid={`suggestion-try-${s.kind}`}>Try it for 4 weeks</button>}
                <button type="button" className="btn-main disabled:opacity-50" disabled={busy !== null}
                  style={{ borderRadius: 16, background: 'var(--bg-raised)', color: 'var(--text-primary)', borderColor: 'var(--border)', boxShadow: 'none' }}
                  onClick={() => call('POST', '/api/admin/suggestions', { key: s.key }, 'Hidden for 30 days.', s.key)} data-testid={`suggestion-snooze-${s.kind}`}>Not now</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tests.length > 0 && (
        <section className="mt-7" data-testid="tests">
          <div className="text-[11.5px] font-extrabold uppercase mb-2.5 ml-0.5" style={LABEL}>Trying now</div>
          <div className="flex flex-col gap-3">
            {tests.map(t => {
              const chip = t.state === 'kept' ? { text: 'Kept', bg: 'rgba(59,130,246,.16)', fg: 'var(--label-blue)' }
                : t.state === 'finished' ? { text: 'Finished', bg: 'rgba(245,158,11,.16)', fg: '#f59e0b' }
                : { text: `Week ${t.week} of 4`, bg: 'rgba(34,176,108,.16)', fg: GREEN }
              return (
                <div key={t.id} className="rounded-[20px] px-5 py-4 flex flex-wrap items-center gap-x-5 gap-y-2" style={CARD} data-testid="test-row">
                  <span className="rounded-full px-3 py-1 text-[11px] font-black uppercase whitespace-nowrap" style={{ letterSpacing: '0.12em', background: chip.bg, color: chip.fg }} data-testid="test-state">{chip.text}</span>
                  <span className="text-[17px] font-black flex-1 min-w-[200px]" style={{ color: 'var(--text-primary)' }}>{t.title}</span>
                  {t.fillBefore != null && t.fillNow != null && (
                    <span className="text-[13.5px] font-bold whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>Full: {t.fillBefore}% → <b style={{ color: t.fillNow >= t.fillBefore ? GREEN : '#ef6b6b' }}>{t.fillNow}%</b></span>
                  )}
                  {t.gain != null && (
                    <span className="text-[13.5px] font-bold whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>Takings: <b style={{ color: t.gain >= 0 ? GREEN : '#ef6b6b' }}>{t.gain >= 0 ? '+' : ''}{money(t.gain)}</b></span>
                  )}
                  <span className="flex items-center gap-4 ml-auto">
                    {t.state !== 'kept' && (
                      <button type="button" disabled={busy !== null} className="text-[13.5px] font-black disabled:opacity-50" style={{ color: 'var(--label-blue)' }}
                        onClick={() => call('PATCH', '/api/admin/price-tests', { id: t.id, action: 'keep' }, 'Kept. This is now your normal price.', t.id)} data-testid="test-keep">Keep it ›</button>
                    )}
                    {t.state !== 'finished' && (
                      <button type="button" disabled={busy !== null} className="text-[13.5px] font-black disabled:opacity-50" style={{ color: 'var(--text-primary)' }}
                        onClick={() => call('PATCH', '/api/admin/price-tests', { id: t.id, action: 'stop' }, 'Stopped. Prices are back to normal from today.', t.id)} data-testid="test-stop">Stop</button>
                    )}
                  </span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <p className="note-under ml-0.5">
        Nothing changes until you press Try it. Each idea runs 4 weeks, then you keep it or it goes back by itself. Managers can suggest ideas; only you can switch them on.
      </p>

      {confirm && confirm.test && (
        <Sheet label="Price test" title={confirm.title} action="Start the 4-week test" busy={busy === confirm.key} testId="test-confirm"
          onClose={() => setConfirm(null)}
          onAction={async () => { if (await call('POST', '/api/admin/price-tests', { key: confirm.key }, 'Test started. Players see the new price from today.', confirm.key)) setConfirm(null) }}>
          <p className="text-[14px] mt-4 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            From today, players booking these times pay the new price. Bookings already made keep their price. After 4 weeks the price goes back by itself, unless you keep it. You can stop it any time.
          </p>
        </Sheet>
      )}
      {message != null && <MessageSheet venueSlug={venueSlug} club={clubName} target={{ segment: 'quiet', count: message }} onClose={() => setMessage(null)} />}
    </div>
  )
}
