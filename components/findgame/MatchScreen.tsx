'use client'

// A game Find me a game found: when, where, who, and who's in. Paying your share is how you say you're in; when
// all four have paid it's "Game on" and the chat opens. If someone can't make it, it says so kindly.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ask } from '@/components/ui/AskHost'
import toast from 'react-hot-toast'
import Avatar from '@/components/ui/Avatar'
import PayButton from '@/components/ui/PayButton'
import { fmtClock, fmtClockRange } from '@/lib/clock'
import { formatDate } from '@/lib/utils'
import type { MatchView } from '@/lib/find-game-server'

const STATE = {
  in: { text: 'In \u2713', color: '#7ff0b0' },
  waiting: { text: 'Deciding\u2026', color: '#ffd59a' },
  out: { text: 'Can\u2019t make it', color: '#ffb4a8' },
} as const

export default function MatchScreen({ matchId, justPaid }: { matchId: string; justPaid: boolean }) {
  const [v, setV] = useState<MatchView | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const r = await fetch(`/api/find-game?match=${matchId}`, { cache: 'no-store' }).then(x => x.json()).catch(() => null)
    if (!r || r.error) { setErr(r?.error ?? 'This game can\u2019t be found.'); return }
    setV(r)
  }, [matchId])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (v?.status !== 'offered') return
    const t = setInterval(load, justPaid ? 4000 : 15000)
    return () => clearInterval(t)
  }, [v?.status, justPaid, load])

  const pay = async () => {
    if (!v?.myPay) return
    setBusy(true)
    const common = { courtName: `${v.court}${v.courtType ? ` \u2014 ${v.courtType}` : ''}`, date: formatDate(v.date), time: fmtClockRange(v.start, v.end), returnTo: `/find-a-game/match/${v.id}` }
    const r = v.myPay.kind === 'booking'
      ? await fetch('/api/create-checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: v.bookingId, ...common }) }).then(x => x.json()).catch(() => null)
      : await fetch('/api/pay-split', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ splitId: v.myPay.splitId, ...common }) }).then(x => x.json()).catch(() => null)
    if (r?.url) { window.location.href = r.url; return }
    setBusy(false)
    toast.error(r?.error ?? 'Could not open payment. Please try again.')
  }
  const out = async () => {
    if (!(await ask({ label: 'Your game', title: 'Can\u2019t make this one?', body: 'We\u2019ll let the others know, and keep looking for you at your other times.', action: 'I can\u2019t make it', keep: 'Go back' }))) return
    setBusy(true)
    const r = await fetch('/api/find-game', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'out', matchId }) }).then(x => x.json()).catch(() => null)
    setBusy(false)
    if (r?.error) { toast.error(r.error); return }
    load()
  }

  if (err) return (
    <div className="max-w-[480px] mx-auto text-center py-12" data-testid="fmg-match-missing">
      <div className="text-[20px] font-black" style={{ color: 'var(--text-primary)' }}>This game can&apos;t be found</div>
      <Link href="/find-a-game/me" className="inline-block mt-4 text-[14px] font-bold" style={{ color: 'var(--link-change, var(--brand-primary))' }}>Find me a game</Link>
    </div>
  )
  if (!v) return <div className="py-16 text-center text-[14px]" style={{ color: 'var(--text-muted)' }}>One moment…</div>

  const booked = v.status === 'booked', off = v.status === 'fell_through'
  const ins = v.players.filter(p => p.state === 'in').length
  return (
    <div className="max-w-[480px] mx-auto pb-6" data-testid="fmg-match" data-status={v.status}>
      <div className="text-[24px] font-black" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>{booked ? 'Game on!' : off ? 'This game is off' : 'Game found!'}</div>
      <p className="text-[14px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
        {booked ? `All four are in and ${v.court} is booked. Have a great game.` : off ? 'Not everyone could make it, so it\u2019s off. Any share you paid is refunded.' : 'Four players, similar level, everyone free.'}
      </p>

      <div className="rounded-[20px] p-4 mt-4" style={{ background: 'linear-gradient(150deg, #2c5fc4, #1d3f8d)', color: '#fff', opacity: off ? 0.6 : 1 }} data-testid="fmg-hero">
        <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: '#cfe0ff' }}>{v.dayLine}</div>
        <div className="font-black leading-none mt-1.5 whitespace-nowrap" style={{ fontSize: 38, letterSpacing: '-0.035em' }}>{fmtClock(v.start)}</div>
        <div className="text-[13px] font-bold mt-1.5" style={{ color: '#cfe0ff' }}>{v.court} · {v.club} · 90 min</div>
        <div className="grid grid-cols-2 gap-2 mt-3.5" data-testid="fmg-players">
          {v.players.map(p => (
            <div key={p.id} className="flex items-center gap-2 rounded-[14px] p-2" style={{ background: 'rgba(255,255,255,.1)' }} data-testid="fmg-player" data-state={p.state}>
              <Avatar name={p.me ? 'You' : p.name} photoUrl={p.photo} size={30} bg={p.me ? '#d4f53c' : 'rgba(255,255,255,.22)'} fg={p.me ? '#14181d' : '#fff'} />
              <span className="min-w-0 leading-tight">
                <span className="block text-[13px] font-extrabold truncate">{p.name}{p.level != null && !p.me ? ` · ${p.level.toFixed(1)}` : ''}</span>
                <span className="block text-[11px] font-extrabold" style={{ color: p.me && p.state === 'waiting' && !off ? '#d4f53c' : STATE[p.state].color }}>{p.me && p.state === 'waiting' && !off ? 'Your turn' : STATE[p.state].text}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      {booked ? (
        <div className="flex flex-col gap-2.5 mt-4">
          {v.bookingId && <Link href={`/chat/${v.bookingId}`} data-testid="fmg-chat" className="rounded-full flex items-center justify-center text-[15px] font-black" style={{ minHeight: 50, background: 'var(--lime)', color: '#14181d' }}>Say hi to your group</Link>}
          <Link href="/mybookings" className="rounded-full flex items-center justify-center text-[14px] font-extrabold" style={{ minHeight: 46, border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>See it in My bookings</Link>
        </div>
      ) : off ? (
        <Link href="/find-a-game/me" data-testid="fmg-keep-looking" className="mt-4 rounded-full flex items-center justify-center text-[15px] font-black" style={{ minHeight: 50, background: 'var(--lime)', color: '#14181d' }}>We&apos;re still looking for you</Link>
      ) : (
        <>
          <p className="text-[13px] text-center mt-3" style={{ color: 'var(--text-muted)' }} data-testid="fmg-hold">
            {ins} of 4 in · court held until <b style={{ color: 'var(--text-primary)' }}>{v.holdLabel}</b>
          </p>
          {v.myPay ? (
            <div className="mt-4">
              <PayButton label="I'm in · Pay" amount={v.share} onClick={pay} busy={busy} testId="fmg-pay" />
              <p className="text-[12px] text-center mt-2" style={{ color: 'var(--text-muted)' }}>Paying your share says you&apos;re in. If the game doesn&apos;t go ahead, it&apos;s refunded.</p>
              <button type="button" onClick={out} disabled={busy} data-testid="fmg-out" className="block mx-auto mt-3 text-[13.5px] font-bold" style={{ color: 'var(--text-muted)' }}>I can&apos;t make this one</button>
            </div>
          ) : v.me.state === 'in' ? (
            <div className="rounded-[16px] p-4 mt-4 text-center" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="fmg-youre-in">
              <div className="text-[16px] font-black" style={{ color: 'var(--text-primary)' }}>You&apos;re in ✓</div>
              <div className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>We&apos;ll let you know the moment everyone else is too.</div>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
