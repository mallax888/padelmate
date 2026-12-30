'use client'
// Record match: the last game that needs a result, with everyone from the booking already on the court. Tap the side that
// won, add the score if you like. Under it, any other games from the last month without one, and a way to add a game
// that wasn't booked here.
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { sendResult } from '@/components/home/WhoWon'
import Avatar from '@/components/ui/Avatar'
import { HERO_BG, LIME } from '@/components/ui/PageHero'
import { SURFACE } from '@/components/ui/PageParts'
import { tint } from '@/lib/avatar-tint'
import { pairings, readSets, type SetBoxes } from '@/lib/result-entry'
import { shortClub } from '@/lib/venues'
import type { GameToRecord } from '@/lib/results-server'

const TEXT = { color: 'var(--text-primary)' } as const, QUIET = { color: 'var(--text-muted)' } as const, LINK = { color: 'var(--label-blue)' } as const
const EMPTY: SetBoxes[] = [{ t1: '', t2: '' }, { t1: '', t2: '' }, { t1: '', t2: '' }]
const join = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`)
const byHand = (g: GameToRecord) => `/record-match?bookingId=${g.bookingId}&hand=1`

export default function WhoWonPage({ games, first, note }: { games: GameToRecord[]; /** Opened from one booking. */ first: string | null; /** Why that booking isn't here. */ note: string | null }) {
  const known = games.filter(g => g.players.length >= 2)
  const [picked, setPicked] = useState<string | null>(first)
  const game = known.find(g => g.bookingId === picked) ?? known[0] ?? null
  const others = games.filter(g => g !== game)
  return (
    <div>
      <h1 className="page-title is-question">Who won<span style={{ color: 'var(--lime-text)' }}>?</span></h1>
      {note && <p className="rounded-[16px] px-4 py-3 mt-4 text-[14px]" style={{ ...SURFACE, ...TEXT }} data-testid="result-note">{note}</p>}
      <div className="mt-4 grid gap-5 items-start lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0" data-list>
          {game ? <Result key={game.bookingId} game={game} onSaved={() => setPicked(null)} /> : (
            <div className="rounded-[20px] px-4 py-5" style={SURFACE} data-testid="no-results-needed">
              <div className="text-[17px] font-black" style={TEXT}>{others.length ? 'Who did you play with?' : 'No games waiting for a score'}</div>
              <p className="text-[14px] mt-1 leading-relaxed" style={QUIET}>{others.length ? 'Pick a game and tell us who was on court.' : 'After a game you booked or joined, it shows here with everyone already filled in.'}</p>
            </div>
          )}
        </div>
        <div className="min-w-0 flex flex-col gap-3.5">
          {others.length > 0 && (
            <section>
              <h2 className="text-[16px] font-black px-1 mb-2" style={TEXT}>{game ? 'Other games without a score' : 'Games without a score'}</h2>
              <div className="rounded-[20px] px-4 divide-y divide-[var(--border)]" style={SURFACE} data-testid="other-games">
                {others.map(g => {
                  const rest = g.players.slice(1).map(p => p.name), inside = (
                    <>
                      <span className="min-w-0"><span className="block text-[14.5px] font-extrabold" style={TEXT}>{g.when}</span><span className="block text-[13px] mt-0.5" style={QUIET}>{rest.length ? `With ${join(rest)}` : `${g.court}, ${shortClub(g.club)}`}</span></span>
                      <span className="shrink-0 text-[13.5px] font-extrabold" style={LINK}>Add score ›</span>
                    </>
                  )
                  const cls = 'w-full flex items-center justify-between gap-3 text-left min-h-[62px] py-2.5'
                  return rest.length ? <button key={g.bookingId} type="button" className={cls} data-testid="other-game" onClick={() => { setPicked(g.bookingId); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{inside}</button>
                    : <Link key={g.bookingId} href={byHand(g)} className={cls} data-testid="other-game">{inside}</Link>
                })}
              </div>
            </section>
          )}
          <Link href="/record-match?hand=1" data-testid="result-by-hand" className="rounded-[20px] px-4 flex items-center justify-between gap-3 text-[14.5px] font-extrabold" style={{ ...SURFACE, ...TEXT, minHeight: 54 }}>
            <span>Played somewhere else?</span><span className="shrink-0 whitespace-nowrap" style={LINK}>Add it by hand ›</span>
          </Link>
        </div>
      </div>
    </div>
  )
}

function Result({ game, onSaved }: { game: GameToRecord; onSaved: () => void }) {
  const router = useRouter()
  const options = useMemo(() => pairings(game.players.map(p => p.id)), [game])
  const [pair, setPair] = useState(0), [winner, setWinner] = useState<1 | 2 | null>(null), [sets, setSets] = useState(EMPTY), [busy, setBusy] = useState(false)
  const teams = options[pair], person = (id: string) => game.players.find(p => p.id === id)!
  const names = (t: string[]) => t.map(id => person(id).name).join(' & ')

  async function save() {
    if (!winner) { toast.error('Tap the side that won.'); return }
    const score = readSets(sets)
    if ('error' in score) { toast.error(score.error); return }
    setBusy(true)
    const ok = await sendResult('POST', { bookingId: game.bookingId, team1: teams[0], team2: teams[1], winnerTeam: winner, sets: score.sets })
    setBusy(false)
    if (ok) { toast.success('Sent. It counts once another player says yes.'); onSaved(); router.refresh() }
  }

  return (
    <section className="rounded-[20px] p-3.5 sm:p-5" style={{ ...SURFACE, boxShadow: 'var(--shadow-float)' }} data-testid="result-card" data-booking={game.bookingId}>
      <div className="text-[19px] font-black leading-tight" style={{ ...TEXT, letterSpacing: '-0.02em' }}>{game.when} · {game.court}</div>
      <p className="text-[13.5px] mt-1" style={QUIET}>From your booking. Tap the side that won.</p>
      <div className="rounded-[20px] p-2.5 sm:p-3.5 grid grid-cols-2 gap-2 sm:gap-3.5 mt-3.5" style={{ background: HERO_BG }} role="radiogroup" aria-label="Who won?">
        {teams.map((t, k) => {
          const n = (k + 1) as 1 | 2, on = winner === n
          return (
            <button key={k} type="button" role="radio" aria-checked={on} aria-label={`${names(t)} won`} onClick={() => setWinner(n)} data-testid={`result-side-${n}`}
              className="rounded-[16px] px-1 py-4 flex flex-col items-center justify-between gap-3 min-w-0" style={{ border: `2.5px solid ${on ? LIME : 'rgba(255,255,255,.35)'}`, background: on ? 'rgba(212,245,60,.2)' : 'transparent' }}>
              <span className="grid w-full gap-1" style={{ gridTemplateColumns: `repeat(${t.length}, minmax(0, 1fr))` }}>
                {t.map(id => { const p = person(id); return (
                  <span key={id} className="flex flex-col items-center gap-1.5 min-w-0">
                    <span className="rounded-full inline-flex" style={{ boxShadow: '0 0 0 3px #fff' }}><Avatar name={p.full ?? p.name} photoUrl={p.photo} size={46} bg={tint(id)} /></span>
                    <span className="text-[13px] font-extrabold max-w-full truncate px-0.5" style={{ color: '#fff' }}>{p.name}</span>
                  </span>
                ) })}
              </span>
              <span className="rounded-full px-3.5 py-2 text-[13px] font-black max-w-full truncate" style={on ? { background: LIME, color: '#17240a' } : { background: 'rgba(255,255,255,.16)', color: '#fff' }}>{k === 0 ? (t.length > 1 ? 'We won' : 'I won') : t.length > 1 ? 'They won' : `${person(t[0]).name} won`}</span>
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-5">
        {options.length > 1 && <button type="button" onClick={() => { setPair((pair + 1) % options.length); setWinner(null) }} className="text-[13.5px] font-extrabold min-h-[44px]" style={LINK} data-testid="result-teams">Change teams ›</button>}
        <Link href={byHand(game)} className="text-[13.5px] font-extrabold min-h-[44px] inline-flex items-center" style={LINK} data-testid="result-someone-else">Someone else played? ›</Link>
      </div>

      <div className="text-[14.5px] font-extrabold mt-2.5" style={TEXT}>Score <span className="font-medium" style={QUIET}>(optional)</span></div>
      <div className="flex justify-between sm:justify-start sm:gap-6 mt-2">
        {sets.map((set, i) => (
          <div key={i} className="text-center">
            <div className="text-[12.5px] font-bold mb-1.5" style={QUIET}>Set {i + 1}</div>
            <div className="flex gap-1">
              {(['t1', 't2'] as const).map((k, side) => (
                <input key={k} inputMode="numeric" maxLength={1} value={set[k]} aria-label={`Set ${i + 1}, ${names(teams[side])}`} data-testid={`result-set-${i}-${k}`}
                  onChange={e => setSets(sets.map((x, n) => (n === i ? { ...x, [k]: e.target.value.replace(/\D/g, '').slice(0, 1) } : x)))}
                  className="input !p-0 text-center text-[20px] font-black" style={{ width: 44, height: 48, borderRadius: 12 }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => void save()} disabled={busy} className="btn-main btn-main-lime w-full mt-5 disabled:opacity-60" style={{ borderRadius: 16, minHeight: 52 }} data-testid="result-save">{busy ? 'Saving…' : 'Save result'}</button>
      <p className="text-[13px] text-center mt-2.5" style={QUIET}>It counts once another player says yes.</p>
    </section>
  )
}
