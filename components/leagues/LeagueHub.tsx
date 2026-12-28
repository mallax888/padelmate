'use client'
// One league (lib/leagues-server.ts viewLeague): enter with a partner while sign-ups are open; then your next match,
// the table and the fixtures. The club team starts the league and can set a result.
import { useEffect, useState } from 'react'
import Glyph from '@/components/ui/Glyph'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import ChatButton from '@/components/chat/ChatButton'
import type { LeagueView, LeagueMatch } from '@/lib/leagues-server'

const CARD: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 20 }
const LABEL: React.CSSProperties = { letterSpacing: '0.1em', color: 'var(--label-blue)' }
const STATUS: Record<string, { label: string; bg: string; fg: string }> = {
  signup: { label: 'Sign-ups open', bg: 'rgba(212,245,60,.18)', fg: 'var(--lime-tag)' },
  running: { label: 'On now', bg: 'var(--brand-green-muted)', fg: 'var(--go-text)' },
  finished: { label: 'Finished', bg: 'var(--bg-raised)', fg: 'var(--text-muted)' },
}

type Person = { id: string; full_name: string | null; nickname: string | null }
function PlayerPicker({ label, onPick, busy, cta, testId }: { label: string; onPick: (p: Person) => void; busy: boolean; cta: (p: Person) => string; testId: string }) {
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
        <input className="input w-full" placeholder={label} value={q} onChange={e => setQ(e.target.value)} data-testid={`${testId}-search`} />
      )}
      {!picked && list.length > 0 && (
        <div className="mt-1.5 rounded-xl overflow-hidden" style={{ border: '1px solid var(--border)' }}>
          {list.map(p => (
            <button key={p.id} type="button" className="w-full text-left px-3 py-2.5 text-[14px] font-bold" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)', borderTop: '1px solid var(--border)' }}
              onClick={() => setPicked(p)} data-testid={`${testId}-option`}>{nm(p)}{p.full_name && p.nickname ? <span className="font-normal" style={{ color: 'var(--text-muted)' }}> · {p.full_name}</span> : null}</button>
          ))}
        </div>
      )}
      {picked && (
        <button type="button" className="btn-main btn-main-lime mt-3" style={{ borderRadius: 999 }} disabled={busy} onClick={() => onPick(picked)} data-testid={`${testId}-go`}>{busy ? 'One moment…' : cta(picked)}</button>
      )}
    </div>
  )
}

function Result({ m }: { m: LeagueMatch }) {
  if (!m.winner) return <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{m.time} · {m.court}</span>
  if (m.winner === 'draw') return <span className="text-[12px] font-extrabold" style={{ color: 'var(--text-muted)' }}>Draw</span>
  return <span className="text-[12px] font-extrabold" style={{ color: 'var(--go-text)' }}>{m.winner === '1' ? m.team1 : m.team2} won</span>
}

export default function LeagueHub({ view: v }: { view: LeagueView }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [div, setDiv] = useState(() => v.divisions.find(d => d.table.some(r => r.mine))?.n ?? v.divisions[0]?.n ?? 1)
  const [subOpen, setSubOpen] = useState(false)
  const [setting, setSetting] = useState<string | null>(null)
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

  return (
    <div data-testid="league-hub">
      <div className="flex items-start gap-3">
        <span className="w-14 h-14 rounded-[16px] flex items-center justify-center shrink-0 text-[26px]" style={{ background: 'var(--brand-primary)' }} aria-hidden><Glyph name="medal" /></span>
        <div className="flex-1 min-w-0">
          <h1 className="text-[24px] font-black leading-tight" style={{ color: 'var(--text-primary)' }} data-testid="league-title">{v.name}</h1>
          <div className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{v.club} · {v.when}</div>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <span className="text-[11px] font-black uppercase px-2.5 py-1 rounded-full" style={{ background: s.bg, color: s.fg }} data-testid="league-status">{s.label}</span>
            <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{v.status === 'signup' ? `Starts ${v.startsOn}` : v.status === 'running' ? `Round ${v.currentRound} of ${v.rounds}` : `${v.rounds} rounds`} · {v.entry ? `${v.entry} a pair` : 'Free'}</span>
          </div>
        </div>
      </div>

      {v.status === 'signup' && (
        <div className="flex flex-col gap-3 mt-5">
          {v.me.teamId ? (
            <div className="p-4" style={{ ...CARD, borderColor: 'var(--brand-primary)' }} data-testid="league-mine">
              <div className="text-[11px] font-black uppercase" style={LABEL}>You're in</div>
              <div className="text-[18px] font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>You & {v.me.partner}</div>
              <div className="text-[13px] mt-0.5" style={{ color: v.me.paid ? 'var(--go-text)' : 'var(--text-muted)' }}>{v.me.paid ? (v.free ? 'Entered ✓' : 'Entry paid ✓') : 'Payment not finished. Leave and enter again to pay.'}</div>
              <p className="text-[13px] mt-2" style={{ color: 'var(--text-muted)' }}>When the league starts you'll get your first match, already booked.</p>
              <button type="button" className="text-[13px] font-extrabold mt-2" style={{ color: 'var(--text-muted)' }} disabled={busy === 'withdraw'} data-testid="league-withdraw"
                onClick={() => { if (confirm('Leave this league? Your partner will be told.')) call('withdraw', { action: 'withdraw' }, "You've left the league.") }}>Leave the league</button>
            </div>
          ) : (
            <div className="p-4" style={CARD} data-testid="league-enter">
              <div className="text-[17px] font-black" style={{ color: 'var(--text-primary)' }}>Enter with a partner</div>
              <p className="text-[13px] mt-0.5 mb-3" style={{ color: 'var(--text-muted)' }}>{v.entry ? `${v.entry} for the pair, paid now. ` : ''}Your matches and courts are sorted when the league starts.</p>
              <PlayerPicker label="Search for your partner" testId="league-partner" busy={busy === 'enter'}
                cta={p => (v.entry ? `Enter with ${p.nickname || p.full_name} · Pay ${v.entry}` : `Enter with ${p.nickname || p.full_name}`)}
                onPick={p => call('enter', { action: 'enter', partnerId: p.id }, "You're in! Your partner has been told.")} />
            </div>
          )}
          {v.canRun && (
            <div className="p-4" style={CARD} data-testid="league-start-card">
              <div className="text-[17px] font-black" style={{ color: 'var(--text-primary)' }}>Ready to start?</div>
              <p className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Puts the pairs into divisions by level, fixes every match and books a court for each one. Everyone's told their first match.</p>
              <button type="button" className="btn-main btn-main-lime mt-3" style={{ borderRadius: 999 }} disabled={busy === 'start'} data-testid="league-start"
                onClick={() => call('start', { action: 'start' }, 'The league is on. Every match is booked.')}>{busy === 'start' ? 'Booking the courts…' : `Start with ${v.entered.filter(e => e.paid).length} pairs`}</button>
            </div>
          )}
          <div className="p-4" style={CARD} data-testid="league-entered">
            <div className="text-[11px] font-black uppercase mb-2" style={LABEL}>{v.entered.length} {v.entered.length === 1 ? 'pair' : 'pairs'} entered</div>
            {v.entered.length === 0 ? <p className="text-[13.5px]" style={{ color: 'var(--text-muted)' }}>Nobody yet. Be the first.</p> : (
              <div className="flex flex-col">{v.entered.map(e => (
                <div key={e.id} className="flex justify-between py-2 text-[14px]" style={{ borderTop: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text-primary)' }}>{e.pair}</span>{!e.paid && <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Paying…</span>}
                </div>))}</div>
            )}
          </div>
        </div>
      )}

      {v.status !== 'signup' && (
        <div className="flex flex-col gap-3 mt-5">
          {v.next && (
            <div className="p-4" style={{ ...CARD, borderColor: 'var(--brand-primary)' }} data-testid="league-next">
              <div className="text-[11px] font-black uppercase" style={LABEL}>Your next match · Round {v.next.round}</div>
              <div className="text-[18px] font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>{v.next.team1} vs {v.next.team2}</div>
              <div className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{v.next.day} · {v.next.time} · {v.next.court} · booked ✓</div>
              <div className="flex flex-wrap gap-2 mt-3">
                {v.next.bookingId && <ChatButton bookingId={v.next.bookingId} minHeight={40} testId="league-chat" />}
                <button type="button" className="rounded-full px-4 text-[13px] font-extrabold" style={{ minHeight: 40, border: '1.5px solid var(--border)', color: 'var(--text-primary)' }} onClick={() => setSubOpen(o => !o)} data-testid="league-cant">Can't make it?</button>
              </div>
              {subOpen && (
                <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
                  <div className="text-[14px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Send someone in your place</div>
                  <p className="text-[12.5px] mb-2" style={{ color: 'var(--text-muted)' }}>They play this match for your pair. It goes in their bookings and the match chat.</p>
                  <PlayerPicker label="Search for a player" testId="league-sub" busy={busy === 'sub'} cta={p => `Send ${p.nickname || p.full_name}`}
                    onPick={p => call('sub', { action: 'sub', matchId: v.next!.id, subId: p.id }, `${p.nickname || p.full_name} is playing in your place.`).then(d => { if (d) setSubOpen(false) })} />
                </div>
              )}
            </div>
          )}
          {v.status === 'finished' && division?.table[0] && (
            <div className="p-4 text-center" style={CARD} data-testid="league-winner">
              <div className="text-[30px]" aria-hidden><Glyph name="trophy" /></div>
              <div className="text-[17px] font-black" style={{ color: 'var(--text-primary)' }}>{division.table[0].pair} won Division {division.n}</div>
            </div>
          )}

          {v.divisions.length > 1 && (
            <div className="flex gap-2">{v.divisions.map(d => (
              <button key={d.n} type="button" onClick={() => setDiv(d.n)} className="rounded-full px-4 text-[13.5px] font-extrabold" style={{ minHeight: 38, background: div === d.n ? 'var(--brand-primary)' : 'var(--bg-raised)', color: div === d.n ? '#fff' : 'var(--text-primary)', border: '1px solid var(--border)' }} data-testid="league-division">Division {d.n}</button>
            ))}</div>
          )}

          {division && (
            <div className="p-3 sm:p-4" style={CARD} data-testid="league-table">
              <div className="text-[11px] font-black uppercase mb-1 px-1" style={LABEL}>Table{v.divisions.length > 1 ? ` · Division ${division.n}` : ''}</div>
              <table className="w-full text-[14px]">
                <thead><tr style={{ color: 'var(--text-muted)' }} className="text-[11px] font-extrabold">
                  <th className="text-left py-2 px-1 w-6">#</th><th className="text-left py-2">Pair</th><th className="py-2 w-8">P</th><th className="py-2 w-8">W</th><th className="py-2 w-8">D</th><th className="py-2 w-10">Pts</th>
                </tr></thead>
                <tbody>{division.table.map((r, i) => (
                  <tr key={r.team} style={{ borderTop: '1px solid var(--border)', color: r.mine ? 'var(--label-blue)' : 'var(--text-primary)', fontWeight: r.mine ? 800 : 500 }} data-testid={r.mine ? 'league-row-mine' : 'league-row'}>
                    <td className="py-2.5 px-1">{i + 1}</td><td className="py-2.5">{r.pair}</td><td className="text-center">{r.p}</td><td className="text-center">{r.w}</td><td className="text-center">{r.d}</td><td className="text-center font-black">{r.pts}</td>
                  </tr>))}</tbody>
              </table>
              <p className="text-[11.5px] mt-2 px-1" style={{ color: 'var(--text-muted)' }}>3 points a win, 1 a draw. Results come from Who won? after each match. Not played by the Monday after? It's a draw.</p>
            </div>
          )}

          {division && division.rounds.map(r => (
            <div key={r.round} className="p-3 sm:p-4" style={CARD} data-testid="league-round">
              <div className="text-[11px] font-black uppercase mb-1 px-1" style={{ ...LABEL, color: 'var(--text-muted)' }}>Round {r.round} · {r.day}</div>
              {r.matches.map(m => (
                <div key={m.id} className="py-2.5 px-1" style={{ borderTop: '1px solid var(--border)' }} data-testid="league-match">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] min-w-0" style={{ color: 'var(--text-primary)', fontWeight: m.mine ? 800 : 500 }}>{m.team1} <span style={{ color: 'var(--text-muted)' }}>vs</span> {m.team2}</span>
                    <span className="shrink-0 text-right"><Result m={m} /></span>
                  </div>
                  {v.canRun && !m.winner && (setting === m.id ? (
                    <div className="flex flex-wrap gap-1.5 mt-2">{([['1', `${m.team1} won`], ['draw', 'Draw'], ['2', `${m.team2} won`]] as const).map(([w, l]) => (
                      <button key={w} type="button" className="rounded-full px-3 text-[12.5px] font-extrabold" style={{ minHeight: 34, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
                        disabled={busy === 'result'} onClick={() => call('result', { action: 'result', matchId: m.id, winner: w }, 'Result saved.').then(() => setSetting(null))} data-testid={`league-set-${w}`}>{l}</button>
                    ))}</div>
                  ) : (
                    <button type="button" className="text-[12.5px] font-bold mt-1" style={{ color: 'var(--label-blue)' }} onClick={() => setSetting(m.id)} data-testid="league-set-result">Set result</button>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
