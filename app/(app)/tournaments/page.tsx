import Glyph from '@/components/ui/Glyph'
import { endedLine, endedOf, needsResults } from '@/lib/tournament-end'
import { venueClock } from '@/lib/today'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase-server'
import { VENUES } from '@/lib/venues'
import { formatName, isRotationFormat } from '@/lib/tournament-formats'
import { CompeteEmpty, CompeteHead, CompeteLabel, NextCard, RowCard, dateTile, short, type Tone } from '@/components/compete/Compete'
import { HERO_BG, LIME } from '@/components/ui/PageHero'
import { syncClubs } from '@/lib/clubs-sync'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { fmtClock } from '@/lib/clock'

export const metadata = { title: 'Tournaments' }

const START_ONE = [
  { id: 'americano', icon: 'repeat' as const, name: 'Americano', blurb: 'New partner every round · 8–24 players' },
  { id: 'mexicano', icon: 'trend' as const, name: 'Mexicano', blurb: 'Matched by score each round · 8–24' },
  { id: 'single_elim', icon: 'trophy' as const, name: 'Knockout', blurb: 'Pairs, a bracket, a champion · 4–32 pairs' },
]

export default async function TournamentsPage() {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', session!.user.id).single()
  const isStaff = profile?.role === 'staff' || profile?.role === 'admin'

  const { data: tournaments } = await supabase
    .from('tournaments')
    .select('*')
    .order('date', { ascending: false })

  const statusOf = (t: any): { word: string; tone: Tone } => {
    if (needsResults(t, venueClock(t.venue_slug, Date.now()).date)) return { word: 'Needs results', tone: 'busy' }
    if (t.status === 'completed' && endedOf(t)) return { word: endedOf(t)!.scored === 0 ? 'Ended' : 'Ended early', tone: 'off' }
    if (t.status === 'in_progress') return { word: 'Live', tone: 'live' }
    if (t.status === 'completed') return { word: 'Finished', tone: 'off' }
    if (t.status === 'cancelled') return { word: 'Cancelled', tone: 'off' }
    return { word: 'Coming up', tone: 'good' }
  }
  // On now, coming up (soonest first), finished (latest first).
  const all = (tournaments ?? []) as any[]
  // Open for sign-ups (database 075): players join from these cards. How full each one is.
  const open = all.filter(t => t.signup_open && t.status === 'draft').sort((a, b) => String(a.date).localeCompare(String(b.date)))
  const { data: rosterRows } = open.length ? await supabase.from('tournament_players').select('tournament_id, player_id, guest_name').in('tournament_id', open.map(t => t.id)) : { data: [] as any[] }
  const inCount = (id: string) => ((rosterRows ?? []) as any[]).filter(r => r.tournament_id === id).length
  const joinedIds = Array.from(new Set(((rosterRows ?? []) as any[]).map(r => r.player_id).filter(Boolean)))
  const { data: joined } = joinedIds.length ? await supabase.from('profiles').select('id, full_name, avatar_url').in('id', joinedIds) : { data: [] as any[] }
  const facesOf = (id: string) => ((rosterRows ?? []) as any[]).filter(r => r.tournament_id === id).map((r, i) => {
    const p = ((joined ?? []) as any[]).find(x => x.id === r.player_id)
    return { id: r.player_id ?? `guest-${i}`, name: r.guest_name ?? p?.full_name ?? 'Player', photo: p?.avatar_url ?? null }
  })
  const openIds = new Set(open.map(t => t.id))
  // Who leads (live) or won (finished) the rotation formats, from the running points totals.
  const ranked = all.filter(t => (t.status === 'in_progress' || t.status === 'completed') && isRotationFormat(t.format))
  const { data: pointRows } = ranked.length ? await supabase.from('tournament_players').select('tournament_id, player_id, guest_name, total_points').in('tournament_id', ranked.map(t => t.id)) : { data: [] as any[] }
  const pids = Array.from(new Set(((pointRows ?? []) as any[]).map(r => r.player_id).filter(Boolean)))
  const { data: names } = pids.length ? await supabase.from('profiles').select('id, nickname, full_name').in('id', pids) : { data: [] as any[] }
  const nameOf = (r: any) => {
    if (r.guest_name) return r.guest_name as string
    const p = ((names ?? []) as any[]).find(n => n.id === r.player_id)
    return (p?.nickname || p?.full_name?.split(' ')[0] || 'A player') as string
  }
  const topOf = (id: string) => {
    const rows = ((pointRows ?? []) as any[]).filter(r => r.tournament_id === id).sort((a, b) => b.total_points - a.total_points)
    return rows[0] && rows[0].total_points > 0 ? { name: nameOf(rows[0]), points: rows[0].total_points as number } : null
  }
  const live = all.filter(t => t.status === 'in_progress')
  const soon = all.filter(t => t.status === 'draft' && !openIds.has(t.id)).sort((a, b) => String(a.date).localeCompare(String(b.date)))
  const done = all.filter(t => t.status === 'completed' || t.status === 'cancelled')
  const clubOf = (t: any) => VENUES.find(v => v.slug === t.venue_slug)?.name ?? t.venue_slug
  const priceOf = (t: any) => (t.entry_cents > 0 ? short(formatPrice(t.entry_cents / 100, currencyForVenueSlug(t.venue_slug))) : 'Free')
  // How full a tournament people can join is, in words and as a share of the spots.
  const spots = (t: any) => {
    const count = inCount(t.id), max = t.max_players as number | null, full = max != null && count >= max
    return { count, max, full, words: full ? 'Full' : max != null ? `${max - count} ${max - count === 1 ? 'spot' : 'spots'} left` : `${count} in`,
      cta: full ? (t.waitlist === false ? 'See details' : 'Join waiting list') : `Join · ${priceOf(t)}` }
  }
  const [first, ...rest] = open // the soonest one with sign-ups open is the big card

  return (
    <div>
      <CompeteHead at="/tournaments" action={isStaff ? { href: '/tournaments/new', label: '+ New', testId: 'new-tournament' } : undefined} />

      {all.length === 0 && (isStaff
        ? <CompeteEmpty icon="trophy" title="No tournaments yet" testId="empty-tournaments-staff">Pick a format below. Players sign up from their phones and the draw is made for you.</CompeteEmpty>
        : <CompeteEmpty icon="trophy" title="No tournaments yet" testId="empty-tournaments" action={{ href: '/find-a-game', label: 'Find a game' }}>When your club runs one, it shows here and you can sign up. Until then, join an open game.</CompeteEmpty>)}

      <div className="space-y-6" data-testid="tournament-groups">
        {live.length > 0 && (
          <section data-testid="group-live">
            <CompeteLabel>On now</CompeteLabel>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {live.map(t => {
                const rot = isRotationFormat(t.format), total = Math.max(1, t.total_rounds ?? 1), round = Math.min(total, Math.max(1, t.current_round ?? 1)), top = topOf(t.id), st = statusOf(t)
                return (
                  <RowCard key={t.id} href={`/tournaments/${t.id}`} testId="tournament-row" tile={dateTile(t.date)} title={t.name} line={`${formatName(t.format)} · ${clubOf(t)}`} status={st.word} tone={st.tone}
                    right={rot ? `Round ${round} of ${total}` : undefined}
                    extra={top && <div className="text-[13px] font-extrabold mt-1" style={{ color: 'var(--text-primary)' }}>{top.name} leads with {top.points}</div>} />
                )
              })}
            </div>
          </section>
        )}
        {first && (
          <section data-testid="group-signup">
            <NextCard href={`/tournaments/${first.id}`} testId="signup-card" kicker="Next up" tile={dateTile(first.date)} title={first.name}
              line={[first.start_time ? fmtClock(first.start_time) : null, formatName(first.format), clubOf(first), first.prizes ? `Prizes: ${first.prizes}` : null].filter(Boolean).join(' · ')}
              faces={facesOf(first.id)} count={spots(first).max != null ? <><span className="hidden sm:inline">{spots(first).count} of {spots(first).max} in · </span>{spots(first).words}</> : `${spots(first).count} in`}
              fill={spots(first).max ? spots(first).count / spots(first).max! : undefined} cta={spots(first).cta} />
            {rest.length > 0 && <div className="mt-6"><CompeteLabel>After that</CompeteLabel></div>}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {rest.map(t => (
                <RowCard key={t.id} href={`/tournaments/${t.id}`} testId="signup-card" tile={dateTile(t.date)} title={t.name}
                  line={[t.start_time ? fmtClock(t.start_time) : null, formatName(t.format)].filter(Boolean).join(' · ')} status={spots(t).words} tone={spots(t).full ? 'off' : 'good'} right={priceOf(t)} />
              ))}
            </div>
          </section>
        )}
        {soon.length > 0 && (
          <section data-testid="group-soon">
            <CompeteLabel>Coming up</CompeteLabel>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {soon.map(t => { const st = statusOf(t); return <RowCard key={t.id} href={`/tournaments/${t.id}`} testId="tournament-row" tile={dateTile(t.date)} title={t.name} line={`${formatName(t.format)} · ${clubOf(t)}`} status={st.word} tone={st.tone} /> })}
            </div>
          </section>
        )}
        {isStaff && (
          <section data-testid="start-one">
            <CompeteLabel>Start one</CompeteLabel>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {START_ONE.map(f => (
                <Link key={f.id} href={`/tournaments/new?format=${f.id}`} data-testid={`start-${f.id}`} className="flex items-center gap-3 rounded-[18px] px-4 py-3.5" style={{ background: HERO_BG, color: '#fff' }}>
                  <span aria-hidden className="text-[22px]" style={{ color: LIME }}><Glyph name={f.icon} /></span>
                  <span className="min-w-0 flex-1"><span className="block font-black text-[15px]">{f.name}</span><span className="block text-[12px] mt-0.5 leading-snug" style={{ color: '#d6e4ff' }}>{f.blurb}</span></span>
                </Link>
              ))}
            </div>
          </section>
        )}
        {done.length > 0 && (
          <section data-testid="group-done">
            <CompeteLabel>Finished</CompeteLabel>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
              {done.map(t => {
                const cancelled = t.status === 'cancelled', top = cancelled ? null : topOf(t.id), end = endedOf(t)
                return (
                  <RowCard key={t.id} href={`/tournaments/${t.id}`} testId="tournament-row" faded={cancelled} tile={dateTile(t.date)} title={t.name}
                    line={<>{formatName(t.format)}{cancelled ? ' · Cancelled' : end ? ` · ${end.scored === 0 ? 'Ended with no results' : endedLine(end)}` : ''}</>}
                    extra={top && <div className="text-[13px] font-extrabold mt-1 inline-flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }} data-testid="tournament-winner"><span style={{ color: 'var(--busy-amber)' }}><Glyph name="trophy" /></span>{top.name} won with {top.points}</div>}
                    right={cancelled ? 'Details' : 'See results'} />
                )
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
