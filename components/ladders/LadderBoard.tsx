'use client'

import { useState } from 'react'
import Glyph from '@/components/ui/Glyph'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase-browser'
import toast from 'react-hot-toast'
import Link from 'next/link'
import { getInitials } from '@/lib/utils'
import { Hero, HeroChip, Pill, RankTile, SectionLabel, cardStyle } from '@/components/ui/BoardBits'
import type { Ladder, LadderChallenge } from '@/types/database'

type EntryWithProfile = {
  id: string
  ladder_id: string
  player_id: string
  position: number
  wins: number
  losses: number
  profiles: { full_name: string | null; nickname: string | null } | null
}

function playerName(p: { full_name: string | null; nickname: string | null } | null) {
  return p?.nickname || p?.full_name || 'Player'
}

function ReportForm({ challenge, myEntryId, opponentEntryId, opponentName, onDone }: {
  challenge: LadderChallenge
  myEntryId: string
  opponentEntryId: string
  opponentName: string
  onDone: () => void
}) {
  const supabase = createClient()
  const [winner, setWinner] = useState<'me' | 'them' | null>(null)
  const [score, setScore] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    if (!winner) { toast.error('Pick who won'); return }
    setSaving(true)
    const winnerEntryId = winner === 'me' ? myEntryId : opponentEntryId
    const { error } = await supabase.rpc('report_ladder_challenge', {
      p_challenge_id: challenge.id,
      p_winner_entry_id: winnerEntryId,
      p_score: score.trim() || null,
    })
    setSaving(false)
    if (error) {
      toast.error(error.message || 'Could not report result')
      return
    }
    toast.success('Result recorded!')
    onDone()
  }

  return (
    <div className="mt-2.5 pt-2.5" style={{ borderTop: '1px solid var(--border)' }}>
      <div className="flex gap-1.5">
        <button type="button" onClick={() => setWinner('me')} className="flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all"
          style={{ background: winner === 'me' ? 'var(--brand-primary)' : 'var(--bg-raised)', color: winner === 'me' ? 'var(--brand-primary-on)' : 'var(--text-muted)' }}>
          I won
        </button>
        <button type="button" onClick={() => setWinner('them')} className="flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all"
          style={{ background: winner === 'them' ? 'var(--brand-primary)' : 'var(--bg-raised)', color: winner === 'them' ? 'var(--brand-primary-on)' : 'var(--text-muted)' }}>
          {opponentName} won
        </button>
      </div>
      <input type="text" placeholder="Score (optional) — e.g. 6-3 6-4" value={score} onChange={e => setScore(e.target.value)}
        className="input text-xs mt-1.5" />
      <button type="button" onClick={submit} disabled={saving || !winner} className="btn-main btn-main-lime mt-2" style={{ minHeight: 44, borderRadius: 14 }}>
        {saving ? 'Saving…' : 'Submit result'}
      </button>
    </div>
  )
}

export default function LadderBoard({ ladder, entries, challenges, isStaff, currentUserId }: {
  ladder: Ladder
  entries: EntryWithProfile[]
  challenges: LadderChallenge[]
  isStaff: boolean
  currentUserId: string
}) {
  const supabase = createClient()
  const router = useRouter()
  const [loading, setLoading] = useState<string | null>(null)
  const [reportingId, setReportingId] = useState<string | null>(null)

  const entriesById = Object.fromEntries(entries.map(e => [e.id, e]))
  const myEntry = entries.find(e => e.player_id === currentUserId)

  const hasOutstanding = challenges.some(c =>
    (c.status === 'pending' || c.status === 'accepted') &&
    (entriesById[c.challenger_entry_id]?.player_id === currentUserId || entriesById[c.defender_entry_id]?.player_id === currentUserId)
  )

  const incoming = challenges.filter(c => c.status === 'pending' && entriesById[c.defender_entry_id]?.player_id === currentUserId)
  const outgoing = challenges.filter(c => c.status === 'pending' && entriesById[c.challenger_entry_id]?.player_id === currentUserId)
  const accepted = challenges.filter(c => c.status === 'accepted' &&
    (entriesById[c.challenger_entry_id]?.player_id === currentUserId || entriesById[c.defender_entry_id]?.player_id === currentUserId))
  const recentCompleted = challenges.filter(c => c.status === 'completed').slice(0, 6)

  const handleJoin = async () => {
    setLoading('join')
    const { error } = await supabase.rpc('join_ladder', { p_ladder_id: ladder.id })
    setLoading(null)
    if (error) { toast.error(error.message || 'Could not join ladder'); return }
    toast.success("You're on the ladder!")
    router.refresh()
  }

  const handleChallenge = async (defenderEntryId: string) => {
    setLoading(defenderEntryId)
    const { error } = await supabase.rpc('create_ladder_challenge', { p_defender_entry_id: defenderEntryId })
    setLoading(null)
    if (error) { toast.error(error.message || 'Could not send challenge'); return }
    toast.success('Challenge sent!')
    router.refresh()
  }

  const handleRespond = async (challengeId: string, accept: boolean) => {
    setLoading(challengeId)
    const { error } = await supabase.rpc('respond_ladder_challenge', { p_challenge_id: challengeId, p_accept: accept })
    setLoading(null)
    if (error) { toast.error(error.message || 'Could not respond'); return }
    toast.success(accept ? 'Challenge accepted — good luck!' : 'Challenge declined')
    router.refresh()
  }

  const total = entries.length
  const gap = Math.max(1, ladder.max_challenge_gap || 1)
  const toTop = myEntry && myEntry.position > 1 ? Math.ceil((myEntry.position - 1) / gap) : 0
  const bookHref = ladder.venue_slug ? `/book?club=${encodeURIComponent(ladder.venue_slug)}` : '/book'
  const btnGhost = { border: '1px solid var(--border)', color: 'var(--text-primary)', background: 'transparent' } as const
  const lime = { background: '#d4f53c', color: '#17240a' } as const
  const amberCard = { background: 'linear-gradient(180deg, rgba(255,181,71,.12), rgba(255,181,71,.03))', border: '1px solid rgba(255,181,71,.45)' } as const

  return (
    <div className="w-full space-y-5">
      <Hero testId="ladder-hero">
        <div className="flex items-center gap-2 flex-wrap">
          <Pill>Ladder</Pill>
          <HeroChip>Challenge up to {gap} {gap === 1 ? 'place' : 'places'}</HeroChip>
        </div>
        <h1 className="text-[26px] md:text-[30px] font-black leading-tight mt-3" style={{ border: 0, padding: 0, color: '#fff', letterSpacing: '-0.02em' }}>{ladder.name}</h1>
        {myEntry ? (
          <div className="flex items-end gap-4 mt-3" data-testid="my-rank">
            <div>
              <div className="text-[12px] font-extrabold uppercase" style={{ color: '#dbe7ff', letterSpacing: '0.06em' }}>Your rank</div>
              <div className="text-[52px] font-black leading-none">{myEntry.position}<span className="text-[18px] font-extrabold" style={{ color: '#dbe7ff' }}> of {total}</span></div>
            </div>
            <div className="text-[13px] pb-1.5" style={{ color: '#dbe7ff' }}>
              {toTop === 0 ? "You're top of the ladder. Hold on to it!" : `Win ${toTop} ${toTop === 1 ? 'challenge' : 'challenges'} to reach the top`}
            </div>
          </div>
        ) : (
          <>
            <p className="text-[13px] mt-1" style={{ color: '#dbe7ff' }}>Challenge anyone up to {gap} {gap === 1 ? 'place' : 'places'} above you. Win, and you take their spot.</p>
            <button type="button" onClick={handleJoin} disabled={loading === 'join'} data-testid="join-ladder"
              className="mt-4 rounded-2xl px-5 py-3 text-[15px] font-black" style={lime}>
              {loading === 'join' ? 'Joining…' : '+ Join this ladder'}
            </button>
            <div className="text-[12px] mt-1.5" style={{ color: '#dbe7ff' }}>You&apos;ll start at the bottom</div>
          </>
        )}
      </Hero>

      {(incoming.length > 0 || accepted.length > 0) && (
        <div data-testid="ladder-waiting">
          <SectionLabel tone="amber">Waiting on you</SectionLabel>
          <div className="space-y-2.5">
            {incoming.map(c => {
              const challenger = entriesById[c.challenger_entry_id]
              return (
                <div key={c.id} className="rounded-[20px] p-4" style={amberCard} data-testid="incoming-challenge">
                  <div className="flex items-center gap-3">
                    <Avatar name={playerName(challenger?.profiles ?? null)} />
                    <div className="text-[14.5px]"><b>{playerName(challenger?.profiles ?? null)}</b> challenged you<div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Accept to play for their spot, or decline</div></div>
                  </div>
                  <div className="flex gap-2 mt-3">
                    <button type="button" onClick={() => handleRespond(c.id, true)} disabled={loading === c.id} className="flex-1 py-2.5 rounded-2xl text-[14px] font-black" style={lime}>Accept</button>
                    <button type="button" onClick={() => handleRespond(c.id, false)} disabled={loading === c.id} className="flex-1 py-2.5 rounded-2xl text-[14px] font-extrabold" style={btnGhost}>Decline</button>
                  </div>
                </div>
              )
            })}
            {accepted.map(c => {
              const challenger = entriesById[c.challenger_entry_id]
              const defender = entriesById[c.defender_entry_id]
              const isChallenger = challenger?.player_id === currentUserId
              const me = isChallenger ? challenger : defender
              const opponent = isChallenger ? defender : challenger
              return (
                <div key={c.id} className="rounded-[20px] p-4" style={amberCard} data-testid="accepted-challenge">
                  <div className="flex items-center gap-3">
                    <Avatar name={playerName(opponent?.profiles ?? null)} />
                    <div className="text-[14.5px]">Match agreed vs <b>{playerName(opponent?.profiles ?? null)}</b><div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Book a court, play, then enter who won</div></div>
                  </div>
                  {reportingId !== c.id && (
                    <div className="flex gap-2 mt-3">
                      <Link href={bookHref} className="flex-1 py-2.5 rounded-2xl text-[14px] font-black text-center" style={lime} data-testid="book-for-challenge">Book a court for it</Link>
                      <button type="button" onClick={() => setReportingId(c.id)} className="flex-1 py-2.5 rounded-2xl text-[14px] font-extrabold" style={btnGhost}>Enter result</button>
                    </div>
                  )}
                  {reportingId === c.id && me && opponent && (
                    <ReportForm challenge={c} myEntryId={me.id} opponentEntryId={opponent.id} opponentName={playerName(opponent.profiles)}
                      onDone={() => { setReportingId(null); router.refresh() }} />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {outgoing.length > 0 && (
        <div className="space-y-2">
          {outgoing.map(c => {
            const defender = entriesById[c.defender_entry_id]
            return (
              <div key={c.id} className="rounded-[18px] px-4 py-3 text-[13.5px]" style={{ ...cardStyle, color: 'var(--text-muted)' }} data-testid="outgoing-challenge">
                <Glyph name="hourglass" /> Waiting for <b style={{ color: 'var(--text-primary)' }}>{playerName(defender?.profiles ?? null)}</b> to answer your challenge
              </div>
            )
          })}
        </div>
      )}

      <div>
        <SectionLabel>Standings</SectionLabel>
        {entries.length === 0 ? (
          <div className="rounded-[20px] text-center py-12 text-sm" style={{ ...cardStyle, color: 'var(--text-muted)' }}>
            Nobody&apos;s on this ladder yet
          </div>
        ) : (
          <div className="rounded-[20px] p-1.5" style={cardStyle}>
            {entries.map(e => {
              const isMe = e.player_id === currentUserId
              const eligible = myEntry && !isMe && !hasOutstanding &&
                myEntry.position > e.position && myEntry.position - e.position <= ladder.max_challenge_gap
              return (
                <div key={e.id} className="flex items-center gap-3 rounded-[14px] p-2.5" data-testid="ladder-row" data-me={isMe ? 'yes' : undefined}
                  style={isMe ? { background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)' } : { border: '1px solid transparent' }}>
                  <RankTile rank={e.position} size={34} />
                  <Avatar name={playerName(e.profiles)} me={isMe} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                      {playerName(e.profiles)}{isMe && <span className="ml-1.5 text-[11px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>YOU</span>}
                    </div>
                    <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{e.wins} won · {e.losses} lost</div>
                  </div>
                  {eligible ? (
                    <button type="button" onClick={() => handleChallenge(e.id)} disabled={loading === e.id}
                      className="shrink-0 text-[13px] font-black px-3.5 py-1.5 rounded-full" style={lime} data-testid="challenge">
                      {loading === e.id ? '…' : 'Challenge'}
                    </button>
                  ) : e.position === 1 ? (
                    <span className="shrink-0 text-[12px] font-extrabold px-2.5 py-1 rounded-full" style={{ background: 'rgba(244,196,48,.18)', color: 'var(--busy-amber)' }}><Glyph name="crown" /> Top</span>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {recentCompleted.length > 0 && (
        <div>
          <SectionLabel>Recent results</SectionLabel>
          <div className="rounded-[20px] px-4 py-1" style={cardStyle}>
            {recentCompleted.map((c, i) => {
              const challenger = entriesById[c.challenger_entry_id]
              const defender = entriesById[c.defender_entry_id]
              const winnerEntry = c.winner_entry_id === challenger?.id ? challenger : defender
              const loserEntry = c.winner_entry_id === challenger?.id ? defender : challenger
              return (
                <div key={c.id} className="text-[13.5px] py-2.5" style={{ color: 'var(--text-muted)', borderTop: i ? '1px solid var(--border)' : undefined }}>
                  <b style={{ color: 'var(--go-text)' }}>{playerName(winnerEntry?.profiles ?? null)}</b> beat {playerName(loserEntry?.profiles ?? null)}
                  {c.score && <> · {c.score}</>}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function Avatar({ name, me = false }: { name: string; me?: boolean }) {
  return (
    <span className="shrink-0 inline-flex items-center justify-center rounded-full text-[11px] font-black"
      style={{ width: 32, height: 32, background: me ? 'var(--brand-primary)' : 'var(--bg-raised)', color: me ? 'var(--brand-primary-on)' : 'var(--text-muted)' }}>
      {getInitials(name)}
    </span>
  )
}
