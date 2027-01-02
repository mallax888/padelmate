'use client'
// One league (lib/leagues-server.ts viewLeague): enter with a partner while sign-ups are open; then your next match,
// the table and the fixtures. The club team starts the league and can set a result.
import { useEffect, useState } from 'react'
import Glyph from '@/components/ui/Glyph'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import ChatButton from '@/components/chat/ChatButton'
import type { LeagueView, LeagueMatch } from '@/lib/leagues-server'
import { GOLD_BG, GOLD_INK, Hero, HeroChip, HeroProgress, ListHead, NumTile, RankTile, RowBox } from '@/components/ui/BoardBits'
import Sheet from '@/components/ui/Sheet'
import { ask } from '@/components/ui/AskHost'
import { whyNot } from '@/lib/why'
import { courtNumber } from '@/components/tournaments/MatchRow'
import { usePlace } from '@/lib/use-place'

const CARD: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 20 }
const LIME: React.CSSProperties = { background: 'var(--lime)', color: '#0b1220' }, MAIN: React.CSSProperties = { color: 'var(--text-primary)' }, QUIET: React.CSSProperties = { color: 'var(--text-muted)' }
const STATUS: Record<string, { label: string; dot: string | null }> = { signup: { label: 'Sign-ups open', dot: '#d4f53c' }, running: { label: 'On now', dot: '#ff5a5f' }, finished: { label: 'Finished', dot: null } }
// "You" always comes first, whichever seat you have in the pair.
const and = (pair: string) => { const [a, b] = pair.split(' & '); return !b ? a : /^you$/i.test(b) ? `You and ${a}` : `${a} and ${b}` }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
function DayTile({ date }: { date: string }) {
  const d = new Date(`${date}T12:00:00Z`)
  return (
    <span aria-hidden className="shrink-0 inline-flex flex-col items-center justify-center text-white font-black" style={{ width: 48, height: 52, borderRadius: 14, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}>
      <span style={{ fontSize: 9, color: '#dbe7ff' }}>{WEEK[d.getUTCDay()]}</span><span className="leading-none my-0.5" style={{ fontSize: 19 }}>{d.getUTCDate()}</span><span style={{ fontSize: 9, color: '#dbe7ff' }}>{MONTHS[d.getUTCMonth()]}</span>
    </span>
  )
}

type Person = { id: string; full_name: string | null; nickname: string | null }
function PlayerPicker({ label, onPick, busy, cta, idle, testId }: { label: string; onPick: (p: Person) => void; busy: boolean; cta: (p: Person) => string; /** The button's words before anyone is picked. */ idle: string; testId: string }) {
  const [q, setQ] = useState('')
  const [list, setList] = useState<Person[]>([])
  const [picked, setPicked] = useState<Person | null>(null)
  useEffect(() => {
    if (q.trim().length < 2 || picked) { setList([]); return }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/players/search?q=${encodeURIComponent(q.trim())}`).catch(() => null)
      const d = await r?.json().catch(() => ({}))
      setList((d?.players ?? []).slice(0, 6))
    }, 200)
    return () => clearTimeout(t)
  }, [q, picked])
  const nm = (p: Person) => p.nickname || p.full_name || 'Player'
  return (
    <div data-testid={testId}>
      {picked ? (
        <div className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}>
          <span className="text-[14.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{nm(picked)}</span>
          <button type="button" className="text-[13px] font-bold" style={{ color: 'var(--label-blue)' }} onClick={() => { setPicked(null); setQ('') }}>Change</button>
        </div>
      ) : (
        <input type="search" className="input w-full" placeholder={label} aria-label={label} value={q} onChange={e => setQ(e.target.value)} data-testid={`${testId}-search`} />
      )}
      {!picked && list.length > 0 && (
        <div className="mt-1.5 rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)' }}>
          {list.map(p => (
            <button key={p.id} type="button" className="w-full text-left px-3 py-2.5 text-[14px] font-bold" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)', borderTop: '1px solid var(--border)' }}
              onClick={() => setPicked(p)} data-testid={`${testId}-option`}>{nm(p)}{p.full_name && p.nickname ? <span className="font-normal" style={{ color: 'var(--text-muted)' }}> · {p.full_name}</span> : null}</button>
          ))}
        </div>
      )}
      <button type="button" className="w-full rounded-full mt-3 text-[16px] font-extrabold aria-disabled:opacity-60" style={{ ...LIME, minHeight: 50 }} disabled={busy} aria-disabled={!picked} {...whyNot(!picked && `${label} first`, () => picked && onPick(picked))} data-testid={`${testId}-go`}>{busy ? 'One moment…' : picked ? cta(picked) : idle}</button>
    </div>
  )
}

export default function LeagueHub({ view: v }: { view: LeagueView }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [div, setDiv] = usePlace<number>('division', () => v.divisions.find(d => d.table.some(r => r.mine))?.n ?? v.divisions[0]?.n ?? 1)
  const [subOpen, setSubOpen] = useState(false)
  const [setting, setSetting] = useState<LeagueMatch | null>(null)
  const [pickedRound, setRound] = usePlace<number | null>('round', null)
  const s = STATUS[v.status] ?? STATUS.finished

  const call = async (key: string, body: object, done?: string) => {
    setBusy(key)
    const res = await fetch(`/api/leagues/${v.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    if (!res?.ok) { setBusy(null); toast.error(d?.error ?? 'Something went wrong. Try again.'); return null }
    if (d?.url) { window.location.href = d.url; return d }
    setBusy(null)
    if (done) toast.success(done)
    router.refresh()
    return d
  }
  const division = v.divisions.find(d => d.n === div)
  const round = division?.rounds.find(r => r.round === (pickedRound ?? v.currentRound)) ?? division?.rounds[division.rounds.length - 1]
  const signup = v.status === 'signup', paidPairs = v.entered.filter(e => e.paid).length
  const entry = v.entry?.replace(/\.00$/, '') ?? null

  const nextCard = v.next && (
    <section className="p-4" style={{ ...CARD, borderColor: 'var(--brand-primary)' }} data-testid="league-next">
      <div className="flex items-center gap-3">
        <DayTile date={v.next.date} />
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-extrabold" style={{ color: 'var(--label-blue)' }}>Your next match</div>
          {v.next.mine && /you/i.test(v.next.team2) && !/you/i.test(v.next.team1)
            ? <><div className="text-[17px] font-black leading-snug" style={MAIN}>{and(v.next.team2)}</div><div className="text-[13.5px]" style={QUIET}>against {and(v.next.team1)}</div></>
            : <><div className="text-[17px] font-black leading-snug" style={MAIN}>{and(v.next.team1)}</div><div className="text-[13.5px]" style={QUIET}>against {and(v.next.team2)}</div></>}
        </div>
        <div className="shrink-0 text-right"><div className="text-[16px] font-black whitespace-nowrap" style={MAIN}>{v.next.time}</div><div className="text-[13px]" style={QUIET}>{v.next.court}</div></div>
      </div>
      <div className="grid grid-cols-2 [&>*:last-child:nth-child(odd)]:col-span-2 gap-2 mt-3.5 [&>*]:w-full [&>*]:justify-center">
        {v.next.bookingId && <ChatButton bookingId={v.next.bookingId} minHeight={46} testId="league-chat" />}
        <button type="button" className="rounded-full px-3 text-[14px] font-extrabold" style={{ minHeight: 46, border: '1.5px solid var(--border)', ...MAIN }} onClick={() => setSubOpen(true)} data-testid="league-cant">Can&apos;t make it?</button>
      </div>
    </section>
  )

  const table = division && (
    <section data-testid="league-table">
      <ListHead note={v.divisions.length > 1 ? `Division ${division.n}` : undefined}>Table</ListHead>
      <div className="rounded-[18px] overflow-hidden" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        <table className="w-full tabular-nums">
          <thead><tr className="text-[12px]" style={QUIET}>
            <th className="w-[52px]"><span className="sr-only">Place</span></th><th className="text-left font-bold py-2.5">Pair</th><th className="font-bold px-1.5">Played</th><th className="font-bold px-1.5">Won</th><th className="font-bold pl-1.5 pr-3.5">Points</th>
          </tr></thead>
          <tbody>{division.table.map((r, i) => (
            <tr key={r.team} style={{ borderTop: '1px solid var(--border)', color: 'var(--text-primary)', ...(r.mine ? { background: 'var(--brand-primary-muted)', boxShadow: 'inset 3px 0 0 #3e86f5' } : {}) }} data-testid={r.mine ? 'league-row-mine' : 'league-row'}>
              <td className="py-2.5 pl-3.5"><RankTile rank={i + 1} size={32} medals={r.p > 0} /></td><td className="text-[15px] font-bold leading-snug py-2">{and(r.pair)}</td><td className="text-center text-[14.5px]">{r.p}</td><td className="text-center text-[14.5px]">{r.w}</td><td className="text-center text-[17px] font-black pr-2">{r.pts}</td>
            </tr>))}</tbody>
        </table>
      </div>
      <p className="text-[12.5px] mt-2 px-1" style={QUIET}>3 points a win, 1 a draw. Results come from Who won? after each match. Not played by the Monday after? It&apos;s a draw.</p>
    </section>
  )

  const fixtures = division && round && (
    <section data-testid="league-round">
      <ListHead note={round.day}>Matches</ListHead>
      {division.rounds.length > 1 && (
        <div className="flex gap-1 rounded-[16px] p-1 mb-3 overflow-x-auto" role="tablist" aria-label="Rounds" style={{ background: 'var(--bg-raised)' }}>
          {division.rounds.map(r => (
            <button key={r.round} type="button" role="tab" aria-selected={r.round === round.round} data-on={r.round === round.round} onClick={() => setRound(r.round)} data-testid={`league-round-${r.round}`}
              className="wh-seg flex-1 rounded-[12px] px-2 text-[13px] font-extrabold whitespace-nowrap" style={{ minHeight: 44, minWidth: 76, color: 'var(--text-muted)' }}>Round {r.round}</button>
          ))}
        </div>
      )}
      <RowBox list>
        {round.matches.map(m => {
          const n = courtNumber(m.court), w1 = m.winner === '1', w2 = m.winner === '2'
          const side = (t: string, won: boolean) => <span className="block text-[15px] leading-snug" style={{ fontWeight: won || m.mine ? 800 : 600, color: (w1 || w2) && !won ? 'var(--text-muted)' : 'var(--text-primary)' }}>{and(t)}{won && <span className="ml-1.5 text-[12.5px] font-extrabold" style={{ color: 'var(--go-text)' }}>won</span>}</span>
          return (
            <div key={m.id} className="flex items-center gap-3 px-3.5 py-3" data-testid="league-match">
              <NumTile top="Court" big={n ?? '–'} size={46} />
              <span className="flex-1 min-w-0">{side(m.team1, w1)}{side(m.team2, w2)}</span>
              {m.winner ? (m.winner === 'draw' && <span className="shrink-0 text-[13px] font-extrabold" style={QUIET}>Draw</span>)
                : v.canRun ? <button type="button" onClick={() => setSetting(m)} className="shrink-0 rounded-[13px] px-3.5 text-[13.5px] font-extrabold" style={{ minHeight: 44, background: 'var(--bg-raised)', border: '1px solid var(--border)', ...MAIN }} data-testid="league-set-result">Set result</button>
                : <span className="shrink-0 text-[13px] font-bold" style={QUIET}>{m.time}</span>}
            </div>
          )
        })}
      </RowBox>
    </section>
  )

  return (
    <div className="space-y-4" data-testid="league-hub">
      <Hero testId="league-hero">
        <HeroChip>{s.dot && <span aria-hidden className="rounded-full" style={{ width: 7, height: 7, background: s.dot }} />}<span data-testid="league-status">{s.label}</span></HeroChip>
        <div className="flex items-center gap-3.5 mt-3">
          <span aria-hidden className="shrink-0 inline-flex flex-col items-center justify-center rounded-[15px] font-black" style={{ width: 56, height: 56, background: '#fff', color: '#1c418f' }}><span style={{ fontSize: 9, color: '#5b6675' }}>Every</span><span style={{ fontSize: 17, lineHeight: 1.1 }}>{v.night}</span></span>
          <div className="min-w-0">
            <h1 className="text-[24px] md:text-[30px] font-black leading-tight" style={{ border: 0, padding: 0, color: '#fff', letterSpacing: '-0.02em' }} data-testid="league-title">{v.name}</h1>
            <p className="text-[13.5px] mt-0.5" style={{ color: '#dbe7ff' }}>{v.hours} · {v.club}</p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 mt-4 text-[13px] font-extrabold">
          <span>{signup ? `${paidPairs} ${paidPairs === 1 ? 'pair' : 'pairs'} in` : v.status === 'running' ? `Round ${v.currentRound} of ${v.rounds}` : `${v.rounds} rounds`}</span>
          <span className="text-right">{signup ? `Starts ${v.startsOn}` : `${v.decided} of ${v.matches} matches played`}</span>
        </div>
        {!signup && <HeroProgress value={v.matches ? v.decided / v.matches : 0} />}
      </Hero>

      {signup && (
        <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-5 lg:items-start">
          <div className="space-y-4" data-list="">
            {v.me.teamId ? (
              <section className="p-4" style={{ ...CARD, borderColor: v.me.paid ? 'color-mix(in srgb, var(--lime) 55%, var(--border))' : 'var(--border)' }} data-testid="league-mine">
                <div className="flex items-center gap-3">
                  {v.me.paid && <span aria-hidden className="shrink-0 grid place-items-center rounded-full text-[22px]" style={{ ...LIME, width: 46, height: 46 }}>✓</span>}
                  <div className="min-w-0"><div className="text-[20px] font-black leading-tight" style={MAIN}>{v.me.paid ? <>You&apos;re in!</> : 'Not in yet'}</div><div className="text-[14px] mt-0.5" style={QUIET}>You and {v.me.partner}{v.me.paid ? (v.free ? '' : ' · entry paid') : ''}</div></div>
                </div>
                <p className="text-[13.5px] mt-3" style={QUIET}>{v.me.paid ? "When the league starts you'll get your first match, already booked." : v.me.payer ? `Pay the ${entry} entry and your pair is in.` : `${v.me.partner} entered you both but hasn't paid the entry yet.`}</p>
                {!v.me.paid && v.me.payer && <button type="button" className="w-full rounded-full mt-3 text-[16px] font-extrabold disabled:opacity-60" style={{ ...LIME, minHeight: 50 }} disabled={busy === 'enter'} data-testid="league-finish-pay" onClick={() => call('enter', { action: 'enter' })}>{busy === 'enter' ? 'Opening…' : 'Finish paying'}</button>}
                <button type="button" className="text-[13.5px] font-extrabold" style={{ minHeight: 44, color: 'var(--label-blue)' }} disabled={busy === 'withdraw'} data-testid="league-withdraw"
                  onClick={async () => { if (await ask({ title: `Leave ${v.name}?`, body: !v.me.paid ? 'Nothing has been paid, so there is nothing to refund.' : v.free ? `${v.me.partner} will be told.` : `${v.me.partner} will be told. The ${entry} entry is refunded in full to ${v.me.payer ? 'your' : `${v.me.partner}'s`} card.`, action: 'Leave the league', keep: 'Stay in' })) call('withdraw', { action: 'withdraw' }, "You've left the league.") }}>Leave the league</button>
              </section>
            ) : (
              <section className="p-4" style={CARD} data-testid="league-enter">
                <div className="text-[17px] font-black mb-3" style={MAIN}>Enter with a partner</div>
                <PlayerPicker label="Search for your partner" testId="league-partner" busy={busy === 'enter'} idle={entry ? `Enter for ${entry} a pair` : 'Enter'}
                  cta={p => (entry ? `Enter with ${p.nickname || p.full_name} for ${entry}` : `Enter with ${p.nickname || p.full_name}`)}
                  onPick={p => call('enter', { action: 'enter', partnerId: p.id }, "You're in! Your partner has been told.")} />
                <p className="text-[13px] text-center mt-2.5" style={QUIET}>Your matches and courts are booked for you</p>
              </section>
            )}
            {v.canRun && (
              <section className="p-4" style={CARD} data-testid="league-start-card">
                <div className="text-[17px] font-black" style={MAIN}>Ready to start?</div>
                <p className="text-[13.5px] mt-1" style={QUIET}>Puts the pairs into divisions by level, fixes every match and books a court for each one. Everyone&apos;s told their first match.</p>
                <button type="button" className="w-full rounded-full mt-3 text-[15px] font-extrabold disabled:opacity-60" style={{ minHeight: 48, background: 'var(--brand-primary)', color: '#fff' }} disabled={busy === 'start'} data-testid="league-start"
                  onClick={() => call('start', { action: 'start' }, 'The league is on. Every match is booked.')}>{busy === 'start' ? 'Booking the courts…' : `Start with ${paidPairs} ${paidPairs === 1 ? 'pair' : 'pairs'}`}</button>
              </section>
            )}
          </div>
          <section data-testid="league-entered">
            <ListHead>Who&apos;s in</ListHead>
            <RowBox>
              {v.entered.length === 0 && <p className="px-4 py-3.5 text-[14px]" style={QUIET}>Nobody yet. Be the first.</p>}
              {v.entered.map(e => {
                const [a, b] = e.pair.split(' & ')
                const face = (t: string, second: boolean) => <span className="grid place-items-center rounded-full text-white text-[12px] font-extrabold" style={{ width: 34, height: 34, marginLeft: second ? -9 : 0, background: second ? '#157a6b' : '#2c5fc4', boxShadow: '0 0 0 2px var(--bg-surface)' }}>{(t ?? '').slice(0, 2).toUpperCase()}</span>
                return <div key={e.id} className="flex items-center gap-3 px-3.5 py-2.5"><span aria-hidden className="flex shrink-0">{face(a, false)}{face(b, true)}</span><span className="flex-1 min-w-0 text-[15px] font-bold" style={MAIN}>{and(e.pair)}</span>{!e.paid && <span className="text-[13px]" style={QUIET}>Paying…</span>}</div>
              })}
            </RowBox>
          </section>
        </div>
      )}

      {!signup && (
        <>
          {v.status === 'finished' && division?.table[0] && (
            <div className="rounded-[20px] px-4 py-3.5 flex items-center gap-3.5" style={{ background: GOLD_BG, color: GOLD_INK }} data-testid="league-winner">
              <span aria-hidden className="text-[32px] shrink-0"><Glyph name="trophy" /></span>
              <div><div className="text-[19px] font-black leading-tight">{and(division.table[0].pair)} won</div><div className="text-[14px] mt-0.5">{v.divisions.length > 1 ? `Division ${division.n}, with` : 'With'} {division.table[0].pts} points</div></div>
            </div>
          )}
          {v.divisions.length > 1 && (
            <div className="flex gap-1 rounded-[16px] p-1 overflow-x-auto" role="tablist" aria-label="Divisions" style={{ background: 'var(--bg-raised)' }}>{v.divisions.map(d => (
              <button key={d.n} type="button" role="tab" aria-selected={div === d.n} data-on={div === d.n} onClick={() => setDiv(d.n)} className="wh-seg flex-1 rounded-[12px] px-2 text-[13px] font-extrabold whitespace-nowrap" style={{ minHeight: 44, minWidth: 90, color: 'var(--text-muted)' }}>Division {d.n}</button>
            ))}</div>
          )}
          {/* Phone: your match, then the table (a player) or the matches to set (the club team). Computer: the table on the right. */}
          <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:grid-rows-[auto_1fr] lg:gap-x-5 lg:items-start">
            <div className="lg:col-start-1 lg:row-start-1 empty:hidden" data-list="">{nextCard}</div>
            <div className={`${v.canRun ? 'order-3' : 'order-2'} lg:order-none lg:col-start-2 lg:row-start-1 lg:row-span-2`}>{table}</div>
            <div className={`${v.canRun ? 'order-2' : 'order-3'} lg:order-none lg:col-start-1 lg:row-start-2`}>{fixtures}</div>
          </div>
        </>
      )}

      {subOpen && v.next && (
        <Sheet title="Send someone in your place" sub="They play this match for your pair. It goes in their bookings and the match chat." onClose={() => setSubOpen(false)} testId="league-sub-sheet">
          <div className="mt-4"><PlayerPicker label="Search for a player" testId="league-sub" busy={busy === 'sub'} idle="Send them" cta={p => `Send ${p.nickname || p.full_name}`}
            onPick={p => call('sub', { action: 'sub', matchId: v.next!.id, subId: p.id }, `${p.nickname || p.full_name} is playing in your place.`).then(d => { if (d) setSubOpen(false) })} /></div>
        </Sheet>
      )}
      {setting && (
        <Sheet title="Who won?" sub={`${setting.court} · Round ${setting.round}`} onClose={() => setSetting(null)} testId="league-result-sheet">
          <div className="flex flex-col gap-2 mt-4">{([['1', and(setting.team1)], ['2', and(setting.team2)], ['draw', 'A draw']] as const).map(([w, l]) => (
            <button key={w} type="button" className="w-full text-left rounded-[15px] px-4 text-[15.5px] font-bold disabled:opacity-60" style={{ minHeight: 54, background: 'var(--bg-raised)', border: '1px solid var(--border)', ...MAIN }}
              disabled={busy === 'result'} onClick={() => call('result', { action: 'result', matchId: setting.id, winner: w }, 'Result saved.').then(d => { if (d) setSetting(null) })} data-testid={`league-set-${w}`}>{l}</button>
          ))}</div>
        </Sheet>
      )}
    </div>
  )
}
