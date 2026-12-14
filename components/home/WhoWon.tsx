'use client'
// "Who won?" on Home (lib/results-server.ts). WhoWonCard: an hour after a game, tap the side that won (score
// optional); it's sent to the other players. ConfirmResult: the pop-up another player gets, Yes or No. Only a Yes
// saves the result and gives out ranking points.
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import type { ClaimToConfirm, GameToRecord } from '@/lib/results-server'

const LIME = '#d4f53c', INK = '#17240a'
const CARD = { background: 'var(--bg-surface)', border: `2px solid ${LIME}`, boxShadow: 'var(--shadow-float)' } as const

async function send(method: 'POST' | 'PATCH', body: object): Promise<boolean> {
  const res = await fetch('/api/results', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  const d = res ? await res.json().catch(() => ({})) : {}
  if (!res?.ok) { toast.error(d.error ?? 'Could not save that. Please try again.'); return false }
  return true
}

// Who plays with whom: with four players, "Change teams" steps through the three ways to pair up.
function pairings(ids: string[]): [string[], string[]][] {
  const [me, ...rest] = ids
  if (ids.length === 4) return rest.map(partner => [[me, partner], rest.filter(x => x !== partner)])
  if (ids.length === 3) return rest.map(partner => [[me, partner], rest.filter(x => x !== partner)])
  return [[[me], rest.slice(0, 1)]]
}

export function WhoWonCard({ game }: { game: GameToRecord }) {
  const router = useRouter()
  const options = useMemo(() => pairings(game.players.map(p => p.id)), [game])
  const [pair, setPair] = useState(0)
  const [winner, setWinner] = useState<1 | 2 | null>(null)
  const [sets, setSets] = useState<{ t1: string; t2: string }[]>([])
  const [busy, setBusy] = useState(false)
  const name = (id: string) => game.players.find(p => p.id === id)?.name ?? 'Player'
  const [team1, team2] = options[pair]
  const side = (t: string[]) => t.map(name).join(' & ')

  async function save() {
    if (!winner) { toast.error('Tap the side that won.'); return }
    const filled = sets.filter(s => s.t1 !== '' || s.t2 !== '').map(s => ({ t1: Number(s.t1), t2: Number(s.t2) }))
    setBusy(true)
    const ok = await send('POST', { bookingId: game.bookingId, team1, team2, winnerTeam: winner, sets: filled })
    setBusy(false)
    if (ok) { toast.success('Sent. It counts once another player says yes.'); router.refresh() }
  }
  async function skip() {
    setBusy(true)
    if (await send('POST', { skip: true, bookingId: game.bookingId })) router.refresh()
    setBusy(false)
  }

  const Side = ({ n, t }: { n: 1 | 2; t: string[] }) => (
    <button type="button" onClick={() => setWinner(n)} aria-pressed={winner === n} data-testid={`who-won-side-${n}`}
      className="rounded-[16px] px-3 py-3 text-center text-[14.5px] font-extrabold min-h-[60px]"
      style={winner === n ? { border: `2px solid ${LIME}`, background: 'rgba(212,245,60,.18)', color: 'var(--text-primary)' } : { border: '2px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      {side(t)}{winner === n ? ' ✓' : ''}
    </button>
  )

  return (
    <div className="rounded-[20px] p-4" style={CARD} data-testid="who-won">
      <div className="text-[11px] font-black uppercase" style={{ letterSpacing: '0.12em', color: 'var(--lime-tag)' }}>How did it go?</div>
      <div className="text-[17px] font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>{game.when} · {game.court}</div>
      <div className="text-[13.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Tap the side that won. It counts once another player says yes.</div>
      <div className="grid grid-cols-2 gap-2 mt-3"><Side n={1} t={team1} /><Side n={2} t={team2} /></div>
      {options.length > 1 && (
        <button type="button" className="text-[13px] font-extrabold mt-2 min-h-[36px]" style={{ color: 'var(--label-blue)' }} data-testid="who-won-teams"
          onClick={() => { setPair((pair + 1) % options.length); setWinner(null) }}>Change teams ›</button>
      )}
      <div className="flex flex-wrap items-center gap-2 mt-2">
        <span className="text-[13px] font-bold" style={{ color: 'var(--text-muted)' }}>Score</span>
        {sets.map((s, i) => (
          <span key={i} className="inline-flex items-center gap-1 rounded-[12px] px-1.5" style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }}>
            {(['t1', 't2'] as const).map((k, j) => (
              <span key={k} className="inline-flex items-center">
                {j === 1 && <span style={{ color: 'var(--text-subtle)' }}>-</span>}
                <input inputMode="numeric" maxLength={1} value={s[k]} aria-label={`Set ${i + 1}, ${j === 0 ? side(team1) : side(team2)}`} data-testid={`who-won-set-${i}-${k}`}
                  onChange={e => setSets(sets.map((x, n) => (n === i ? { ...x, [k]: e.target.value.replace(/\D/g, '').slice(0, 1) } : x)))}
                  className="w-8 h-10 text-center text-[16px] font-black bg-transparent outline-none" style={{ color: 'var(--text-primary)' }} />
              </span>
            ))}
          </span>
        ))}
        {sets.length < 3 && <button type="button" className="text-[13px] font-extrabold min-h-[36px]" style={{ color: 'var(--label-blue)' }} onClick={() => setSets([...sets, { t1: '', t2: '' }])} data-testid="who-won-add-set">+ set</button>}
        {sets.length === 0 && <span className="text-[12.5px]" style={{ color: 'var(--text-subtle)' }}>(optional)</span>}
      </div>
      <div className="flex gap-2 mt-3">
        <button type="button" onClick={save} disabled={busy} className="flex-1 rounded-full text-[15px] font-black disabled:opacity-50" style={{ minHeight: 46, background: LIME, color: INK }} data-testid="who-won-save">Save result</button>
        <button type="button" onClick={skip} disabled={busy} className="rounded-full px-5 text-[14px] font-extrabold disabled:opacity-50" style={{ minHeight: 46, background: 'var(--bg-raised)', color: 'var(--text-primary)' }} data-testid="who-won-skip">Skip</button>
      </div>
    </div>
  )
}

export function ConfirmResult({ claim }: { claim: ClaimToConfirm }) {
  const router = useRouter()
  const [open, setOpen] = useState(true)
  const [busy, setBusy] = useState(false)
  if (!open) return null
  const winners = claim.winnerTeam === 1 ? claim.team1[0] : claim.team2[0]
  const losers = claim.winnerTeam === 1 ? claim.team2[0] : claim.team1[0]
  async function answer(yes: boolean) {
    setBusy(true)
    const ok = await send('PATCH', { id: claim.id, yes })
    setBusy(false)
    if (ok) { toast.success(yes ? 'Thanks! Rankings are updated.' : `Sent back to ${claim.by}.`); setOpen(false); router.refresh() }
  }
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-3" style={{ background: 'rgba(8,12,18,.55)' }} data-testid="confirm-result">
      <div role="dialog" aria-modal="true" aria-label="Is this result right?" className="w-full max-w-[420px] rounded-[24px] p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        <div className="text-[11px] font-black uppercase" style={{ letterSpacing: '0.12em', color: 'var(--lime-tag)' }}>Is this right?</div>
        <div className="text-[19px] font-black mt-1 leading-snug" style={{ color: 'var(--text-primary)' }}>{winners} beat {losers}</div>
        {claim.score && <div className="text-[22px] font-black mt-1" style={{ color: 'var(--text-primary)' }}>{claim.score}</div>}
        <div className="text-[13.5px] mt-1.5" style={{ color: 'var(--text-muted)' }}>{claim.by} sent this for {claim.when}. It only counts once you say yes.</div>
        <div className="grid grid-cols-2 gap-2 mt-4">
          <button type="button" onClick={() => answer(false)} disabled={busy} className="rounded-full text-[15px] font-extrabold disabled:opacity-50" style={{ minHeight: 48, background: 'var(--bg-raised)', color: 'var(--text-primary)' }} data-testid="confirm-result-no">No, that&apos;s wrong</button>
          <button type="button" onClick={() => answer(true)} disabled={busy} className="rounded-full text-[15px] font-black disabled:opacity-50" style={{ minHeight: 48, background: LIME, color: INK }} data-testid="confirm-result-yes">Yes, that&apos;s right</button>
        </div>
        <button type="button" onClick={() => setOpen(false)} className="w-full text-[13px] font-bold mt-3 min-h-[36px]" style={{ color: 'var(--text-subtle)' }}>Later</button>
      </div>
    </div>
  )
}
