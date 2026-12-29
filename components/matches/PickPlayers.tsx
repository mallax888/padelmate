'use client'
// "Who played?": a court with the four seats on it. The seat being filled is lit; tapping a face puts them in it, and
// tapping someone on the court takes them off again. The people you play with most are there to tap; anyone else is a
// search away.
import { useMemo, useState } from 'react'
import Avatar from '@/components/ui/Avatar'
import { tint } from '@/lib/avatar-tint'
import { LIME } from '@/components/ui/PageHero'

type Player = { id: string; full_name: string | null; nickname: string | null; avatar_url?: string | null }
const nameOf = (p: Player) => p.nickname ?? p.full_name ?? 'Player'
const firstOf = (p: Player) => p.nickname ?? p.full_name?.split(' ')[0] ?? 'Player'

export default function PickPlayers({ players, me, lately, singles, seats, onSeat }: {
  players: Player[]; me: string; lately: string[]; singles: boolean
  /** Side one's two seats, then side two's. '' is empty. */ seats: string[]; onSeat: (seat: number, id: string) => void
}) {
  const [asked, setAsked] = useState<number | null>(null) // a seat they tapped, ahead of simply the next empty one
  const [finding, setFinding] = useState(false)
  const [text, setText] = useState('')
  const byId = useMemo(() => new Map(players.map(p => [p.id, p])), [players])
  const order = singles ? [0, 2] : [0, 1, 2, 3]
  const next = asked !== null && order.includes(asked) && !seats[asked] ? asked : order.find(i => !seats[i]) ?? null
  const mySide = seats.slice(0, 2).includes(me) ? 0 : seats.slice(2).includes(me) ? 1 : null
  const side = (n: number) => (mySide === null ? `Side ${n + 1}` : mySide === n ? 'Your side' : 'Their side')

  const put = (id: string) => { if (next === null) return; onSeat(next, id); setAsked(null); setText(''); setFinding(false) }
  const free = (p: Player | undefined): p is Player => !!p && !seats.includes(p.id)
  const near = lately.map(id => byId.get(id)).filter(free)
  // Nobody to suggest yet (a first match): the search is open from the start.
  const known = lately.some(id => byId.has(id))
  const faces = (seats.includes(me) ? near : [byId.get(me), ...near].filter(free)).slice(0, 9) // a phone shows the first four
  const open = finding || !known
  const q = text.trim().toLowerCase()
  const found = q ? players.filter(p => free(p) && `${p.full_name ?? ''} ${p.nickname ?? ''}`.toLowerCase().includes(q)).slice(0, 6) : []

  const seat = (i: number) => {
    const p = byId.get(seats[i]), lit = i === next
    return (
      <button key={i} type="button" data-testid={`seat-${i}`} data-player={p?.id} data-next={lit ? 'yes' : undefined} onClick={() => (p ? (onSeat(i, ''), setAsked(i)) : setAsked(i))}
        aria-label={p ? `${nameOf(p)}. Tap to take them off` : 'Empty spot. Tap to fill this one next'} className="flex flex-col items-center gap-1 w-full">
        {p ? (
          <span className="relative">
            <span className="rounded-full inline-flex" style={{ boxShadow: '0 0 0 3px #fff' }}><Avatar name={p.full_name ?? nameOf(p)} photoUrl={p.avatar_url} size={44} bg={tint(p.id)} /></span>
            <span aria-hidden className="absolute grid place-items-center rounded-full" style={{ right: -7, top: -5, width: 20, height: 20, background: '#fff', color: '#1d3f8d' }}><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round"><path d="M5 5l14 14M19 5L5 19" /></svg></span>
          </span>
        ) : <span aria-hidden className="rounded-full grid place-items-center text-[20px] font-bold" style={{ width: 44, height: 44, border: `2px dashed ${lit ? LIME : 'rgba(255,255,255,.7)'}`, color: lit ? LIME : '#fff', background: lit ? 'rgba(212,245,60,.14)' : 'transparent' }}>+</span>}
        <span className="text-[12.5px] font-extrabold leading-none max-w-full truncate px-1" style={{ color: lit ? LIME : '#fff' }}>{p ? (p.id === me ? 'You' : firstOf(p)) : lit ? 'Tap a name' : 'Empty'}</span>
      </button>
    )
  }
  const empty = order.filter(i => !seats[i]).length, ready = !!(seats[0] || seats[1]) && !!(seats[2] || seats[3])
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4 lg:gap-6 lg:items-center" data-testid="pick-players">
      <div className="rounded-[20px] px-2.5 pt-2.5 pb-2" style={{ background: 'linear-gradient(165deg, #2f6fd6, #1d3f8d)', color: '#fff' }}>
        <div className="relative grid grid-cols-2 rounded-[8px]" style={{ border: '3px solid rgba(255,255,255,.85)', minHeight: singles ? 100 : 150 }}>
          <span aria-hidden className="absolute left-1/2" style={{ top: -8, bottom: -8, borderLeft: '4px dotted #fff', transform: 'translateX(-50%)' }} />
          {[0, 1].map(n => <div key={n} className="flex flex-col justify-evenly items-center gap-1.5 py-2 min-w-0" data-testid={`side-${n + 1}`}>{seat(n * 2)}{!singles && seat(n * 2 + 1)}</div>)}
        </div>
        <div className="grid grid-cols-2 text-center text-[11.5px] font-black uppercase mt-2" style={{ letterSpacing: '0.1em' }}><span>{side(0)}</span><span>{side(1)}</span></div>
      </div>
      <div className="min-w-0">
        {!open && empty > 0 && (
          <>
            <div className="text-[11.5px] font-black uppercase mb-2 sm:mb-2.5" style={{ letterSpacing: '0.13em', color: 'var(--label-blue)' }}>Played with lately</div>
            <div className="grid grid-cols-5 gap-y-3 gap-x-1" data-testid="lately">
              {faces.map((p, i) => (
                <button key={p.id} type="button" data-testid="pick-face" data-player={p.id} onClick={() => put(p.id)} aria-label={`Add ${nameOf(p)}`} className={`flex-col items-center gap-1.5 min-w-0 ${i > 3 ? 'hidden sm:flex' : 'flex'}`}>
                  <Avatar name={p.full_name ?? nameOf(p)} photoUrl={p.avatar_url} size={48} bg={tint(p.id)} /><span className="text-[12.5px] font-extrabold max-w-full truncate" style={{ color: 'var(--text-primary)' }}>{p.id === me ? 'You' : firstOf(p)}</span>
                </button>
              ))}
              <button type="button" onClick={() => setFinding(true)} data-testid="find-player" className="flex flex-col items-center gap-1.5">
                <span aria-hidden className="grid place-items-center rounded-full" style={{ width: 48, height: 48, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.3-4.3" /></svg></span>
                <span className="text-[12.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Search</span>
              </button>
            </div>
          </>
        )}
        {open && (
          <div>
            <div className="flex items-center gap-2">
              <input type="search" autoFocus={finding} className="input flex-1" placeholder="Search by name" aria-label="Search players by name" value={text} onChange={e => setText(e.target.value)} data-testid="player-search" />
              {known && <button type="button" onClick={() => { setFinding(false); setText('') }} className="text-[13.5px] font-extrabold px-2" style={{ minHeight: 44, color: 'var(--link-change)' }}>Close</button>}
            </div>
            {found.map(p => (
              <button key={p.id} type="button" data-testid="found-player" data-player={p.id} onClick={() => put(p.id)} className="w-full flex items-center gap-3 py-2 text-left" style={{ borderBottom: '1px solid var(--border)' }}>
                <Avatar name={p.full_name ?? nameOf(p)} photoUrl={p.avatar_url} size={36} bg={tint(p.id)} /><span className="text-[14.5px] font-bold truncate" style={{ color: 'var(--text-primary)' }}>{p.full_name ?? nameOf(p)}{p.nickname && p.full_name && p.nickname !== p.full_name.split(' ')[0] ? ` (${p.nickname})` : ''}</span>
              </button>
            ))}
            {q && found.length === 0 && <p className="text-[13.5px] mt-2.5" style={{ color: 'var(--text-muted)' }}>{next === null ? 'Everyone\u2019s on. Tap someone on the court to swap them.' : 'Nobody by that name. Leave the spot empty if they\u2019re not on the app.'}</p>}
          </div>
        )}
        <p className={`text-[13px] mt-3 ${empty && !ready ? 'hidden sm:block' : ''}`} style={{ color: 'var(--text-muted)' }} data-testid="who-hint">{empty === 0 ? 'Tap someone on the court to swap them.' : !ready ? 'You need at least one player on each side.' : `${empty} ${empty === 1 ? 'spot is' : 'spots are'} empty. That\u2019s fine if they\u2019re not on the app.`}</p>
      </div>
    </div>
  )
}
