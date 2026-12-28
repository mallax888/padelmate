import { CalendarIcon, TrophyIcon } from '@/components/ui/Icons'
import Glyph from '@/components/ui/Glyph'
import { createServerClient } from '@/lib/supabase-server'
import Avatar from '@/components/ui/Avatar'
import PhotoEditor, { RemovePlayerPhoto } from '@/components/players/PhotoEditor'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { isManagerRole } from '@/lib/view-mode'
import { badgesFor } from '@/lib/badges'
import { levelFor } from '@/lib/levels'
import { playerGameList } from '@/lib/games-played-server'
import { formatDate, formatDateWithYear } from '@/lib/utils'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import NicknameEditor from '@/components/players/NicknameEditor'
import SkillEditor from '@/components/players/SkillEditor'
import PasskeySetup from '@/components/players/PasskeySetup'
import { skillLabelForRating } from '@/lib/skill-levels'
import { createAdminClient } from '@/lib/supabase-admin'
import { getVenue } from '@/lib/venues'
import { timezoneForVenueSlug } from '@/lib/timezone'
import { lastResults, usualPattern, winRate as rateOf, wonMatch } from '@/lib/player-page'
import { isClubLive } from '@/lib/live-clubs'
import { Hero, SectionLabel, cardStyle } from '@/components/ui/BoardBits'

export const metadata = { title: 'Player' }

export default async function PlayerDetailPage({ params }: { params: { id: string } }) {
  const supabase = createServerClient()

  // Read with the server's own access, then drop the contact details: other players never see an email or phone number.
  const { data, error } = await createAdminClient().from('profiles').select('*').eq('id', params.id).single()
  if (error || !data) notFound()

  const { email: _email, phone: _phone, ...player } = data as any
  if ((data as any).deleted_at) notFound() // a deleted account has no profile
  const { data: { session } } = await supabase.auth.getSession()
  const isOwnProfile = session?.user?.id === params.id
  // The club team can take down a player's photo at their club (it shouldn't be there); the player is told.
  const viewer = isOwnProfile ? null : await loadTeamCaller()
  const canRemovePhoto = !!viewer && isManagerRole(viewer.role) && (data.home_venue_slug ? covers(viewer.reach, { kind: 'club', venueSlug: data.home_venue_slug }) : viewer.reach.venueSlug === null && viewer.reach.country === null)

  // Fetch matches where this player participated
  const { data: matchesData } = await supabase
    .from('matches')
    .select(`
      id, score, winner_team, played_at, notes,
      team1_player1:profiles!matches_team1_player1_id_fkey(id, full_name, nickname),
      team1_player2:profiles!matches_team1_player2_id_fkey(id, full_name, nickname),
      team2_player1:profiles!matches_team2_player1_id_fkey(id, full_name, nickname),
      team2_player2:profiles!matches_team2_player2_id_fkey(id, full_name, nickname)
    `)
    .or(`team1_player1_id.eq.${params.id},team1_player2_id.eq.${params.id},team2_player1_id.eq.${params.id},team2_player2_id.eq.${params.id}`)
    .order('played_at', { ascending: false })
    .limit(20)

  const matches = (matchesData ?? []) as any[]

  // Calculate win rate
  const wins = player.wins ?? 0
  const losses = player.losses ?? 0
  const winRate = rateOf(wins, losses)
  const hasPlayed = wins + losses > 0
  const form = lastResults(matches, params.id)

  // When and where they usually play: their own bookings over the last 90 days (read with the server key, and only
  // the day, time and court are used), plus any ladder they are on.
  const admin = createAdminClient() as any
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: timezoneForVenueSlug(player.home_venue_slug) }).format(new Date())
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 90 * 86400000).toISOString().slice(0, 10)
  const [{ data: bookingRows }, { data: courtRows }, { data: ladderRows }] = await Promise.all([
    admin.from('bookings').select('date, start_time, court_id, status').eq('user_id', params.id).gte('date', since).lte('date', today),
    admin.from('courts').select('id, name'),
    admin.from('ladder_entries').select('ladder_id, position').eq('player_id', params.id),
  ])
  const courtName = new Map(((courtRows ?? []) as any[]).map(c => [c.id, c.name]))
  const usual = usualPattern(((bookingRows ?? []) as any[]).filter(b => b.status === 'confirmed').map(b => ({ date: b.date, start_time: String(b.start_time), court_name: courtName.get(b.court_id) ?? null })), today)
  const ladderIds = ((ladderRows ?? []) as any[]).map(l => l.ladder_id)
  const { data: ladderNames } = ladderIds.length ? await admin.from('ladders').select('id, name, status').in('id', ladderIds) : { data: [] }
  const ladders = ((ladderRows ?? []) as any[]).flatMap(l => { const x = ((ladderNames ?? []) as any[]).find(n => n.id === l.ladder_id && n.status !== 'archived'); return x ? [{ id: x.id, name: x.name, position: l.position }] : [] })
  const home = player.home_venue_slug ? getVenue(player.home_venue_slug) : null
  const inviteHref = `/book?with=${encodeURIComponent(params.id)}${(await isClubLive(player.home_venue_slug)) ? `&club=${encodeURIComponent(player.home_venue_slug)}` : ''}`
  const tierName = String(player.membership_tier ?? 'casual').replace(/^./, (c: string) => c.toUpperCase())
  const since2 = player.created_at ? new Date(player.created_at).toLocaleString('en-NZ', { month: 'short', year: 'numeric', timeZone: timezoneForVenueSlug(player.home_venue_slug) }) : null

  // Head to head — count opponents and results
  const h2h: Record<string, { name: string; wins: number; losses: number; id: string }> = {}
  for (const m of matches) {
    const onTeam1 = [m.team1_player1?.id, m.team1_player2?.id].includes(params.id)
    const won = (onTeam1 && m.winner_team === 1) || (!onTeam1 && m.winner_team === 2)
    const opponents = onTeam1
      ? [m.team2_player1, m.team2_player2].filter(Boolean)
      : [m.team1_player1, m.team1_player2].filter(Boolean)
    for (const opp of opponents) {
      if (!opp?.id) continue
      if (!h2h[opp.id]) h2h[opp.id] = { name: opp.nickname ?? opp.full_name ?? 'Unknown', wins: 0, losses: 0, id: opp.id }
      if (won) h2h[opp.id].wins++
      else h2h[opp.id].losses++
    }
  }
  // Games played (any club), their level, and badges earned just by playing.
  const [played, { data: allMatches }] = await Promise.all([
    playerGameList(admin, params.id).catch(() => []),
    admin.from('matches').select('team1_player1_id, team1_player2_id, team2_player1_id, team2_player2_id, winner_team, played_at, created_at')
      .or(`team1_player1_id.eq.${params.id},team1_player2_id.eq.${params.id},team2_player1_id.eq.${params.id},team2_player2_id.eq.${params.id}`),
  ])
  const firstWin = ((allMatches ?? []) as any[])
    .filter(m => (m.winner_team === 1 ? [m.team1_player1_id, m.team1_player2_id] : [m.team2_player1_id, m.team2_player2_id]).includes(params.id))
    .map(m => String(m.played_at ?? m.created_at).slice(0, 10)).sort()[0] ?? null
  const badges = badgesFor(played, firstWin)
  const gamesCount = played.length
  const level = levelFor(gamesCount)
  const tzName = timezoneForVenueSlug(player.home_venue_slug)
  const monthYear = (d: string) => new Date(d + 'T12:00:00Z').toLocaleString('en-NZ', { month: 'short', year: 'numeric', timeZone: tzName })

  const h2hList = Object.values(h2h).sort((a, b) => (b.wins + b.losses) - (a.wins + a.losses)).slice(0, 5)

  // Regulars — most frequent doubles partners (teammates, not opponents)
  const partners: Record<string, { name: string; id: string; together: number; winsTogether: number }> = {}
  for (const m of matches) {
    const onTeam1 = [m.team1_player1?.id, m.team1_player2?.id].includes(params.id)
    const won = (onTeam1 && m.winner_team === 1) || (!onTeam1 && m.winner_team === 2)
    const myPartners = onTeam1
      ? [m.team1_player1, m.team1_player2].filter((p: any) => p?.id && p.id !== params.id)
      : [m.team2_player1, m.team2_player2].filter((p: any) => p?.id && p.id !== params.id)
    for (const p of myPartners) {
      if (!partners[p.id]) partners[p.id] = { name: p.nickname ?? p.full_name ?? 'Unknown', id: p.id, together: 0, winsTogether: 0 }
      partners[p.id].together++
      if (won) partners[p.id].winsTogether++
    }
  }
  const regularsList = Object.values(partners).sort((a, b) => b.together - a.together).slice(0, 5)

  const ringSize = 76, ringW = 9, r = ringSize / 2 - ringW / 2 - 2, L = 2 * Math.PI * r
  const card = 'rounded-[20px]'
  return (
    <div className="w-full space-y-4">
      <Link href="/players" className="hidden md:inline-flex items-center gap-1.5 text-[13px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>
        ‹ Back to players
      </Link>

      <Hero testId="player-hero">
        <div className="flex items-center gap-4">
          <span className="shrink-0 flex flex-col items-center">
            <Avatar name={player.full_name} photoUrl={player.avatar_url} size={66} bg="#fff" fg="#1d3f8d" className="ring-2 ring-white/70" testId="profile-avatar" />
            {player.avatar_url && !isOwnProfile && canRemovePhoto && <RemovePlayerPhoto userId={player.id} />}
          </span>
          <div className="min-w-0">
            <div role="heading" aria-level={1} className="text-[24px] md:text-[28px] font-black leading-tight truncate" style={{ letterSpacing: '-0.02em' }}>{player.nickname ?? player.full_name}</div>
            {player.nickname && <div className="text-[13px]" style={{ color: '#dbe7ff' }}>{player.full_name}</div>}
            <div className="flex flex-wrap gap-1.5 mt-2">
              <span className="text-[12px] font-extrabold rounded-full px-2.5 py-1" style={{ background: 'rgba(255,255,255,.16)' }} data-testid="player-level">{skillLabelForRating(player.skill_rating)}</span>
              <span className="text-[12px] font-black rounded-full px-2.5 py-1 capitalize" style={{ background: '#fff', color: '#0f151c' }} data-testid="player-plan">{tierName}</span>
              <span className="text-[12px] font-extrabold rounded-full px-2.5 py-1" style={{ background: 'rgba(255,255,255,.16)' }} data-testid="player-games">
                {level && <span className="inline-block w-2 h-2 rounded-full mr-1.5 align-[1px]" style={{ background: level.dot }} />}{level ? `${level.name} · ` : ''}{gamesCount === 0 ? 'New player' : `${gamesCount} ${gamesCount === 1 ? 'game' : 'games'}`}
              </span>
            </div>
          </div>
        </div>
        <div className="text-[12.5px] mt-3.5" style={{ color: '#dbe7ff' }} data-testid="player-sub">
          {[home?.name, player.member_number != null ? `Member #${player.member_number}` : null, since2 ? `since ${since2}` : null].filter(Boolean).join(' · ')}
        </div>
      </Hero>

      {isOwnProfile && (
        <div className={`${card} p-4 flex flex-col gap-1`} style={cardStyle}>
          <SectionLabel className="mb-1">Your profile</SectionLabel>
          <PhotoEditor hasPhoto={!!player.avatar_url} />
          <NicknameEditor userId={player.id} currentNickname={player.nickname} />
          <SkillEditor userId={player.id} currentSkillLevel={player.skill_level} hasPlayed={hasPlayed} />
          <PasskeySetup />
          <Link href="/delete-account" className="text-[13px] font-bold mt-2 self-start min-h-[36px] inline-flex items-center" style={{ color: 'var(--text-subtle)' }} data-testid="delete-account-link">Delete my account</Link>
        </div>
      )}
      {player.bio && <p className="text-sm px-1" style={{ color: 'var(--text-muted)' }}>{player.bio}</p>}

      <div className={`${card} p-4 flex items-center gap-4`} style={cardStyle} data-testid="player-stats">
        <svg width={ringSize} height={ringSize} className="shrink-0" aria-label={`Win rate ${winRate}%`} data-testid="win-ring">
          <circle cx={ringSize / 2} cy={ringSize / 2} r={r} fill="none" stroke="var(--bg-raised)" strokeWidth={ringW} />
          {winRate > 0 && <circle cx={ringSize / 2} cy={ringSize / 2} r={r} fill="none" stroke="#34d58a" strokeWidth={ringW} strokeDasharray={`${(L * winRate) / 100} ${L}`} strokeLinecap="round" transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`} />}
          <text x="50%" y="50%" dy="0.35em" textAnchor="middle" fontSize="17" fontWeight="900" fill="var(--text-primary)">{winRate}%</text>
        </svg>
        <div className="flex-1 grid grid-cols-3 gap-2">
          {[
            { label: 'Points', value: player.ranking_points ?? 0, color: 'var(--label-blue)' },
            { label: 'Wins', value: wins, color: 'var(--label-blue)' },
            { label: 'Losses', value: losses, color: 'var(--text-muted)' },
          ].map(stat => (
            <div key={stat.label}>
              <div className="text-[24px] font-black leading-tight" style={{ color: stat.color }}>{stat.value}</div>
              <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{stat.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div data-testid="badges">
        <SectionLabel>Badges · {badges.filter(x => x.earnedOn).length} of {badges.length}</SectionLabel>
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
          {badges.map(bd => (
            <div key={bd.key} className={`${card} px-2 py-3 text-center`} data-testid={`badge-${bd.key}`} data-earned={bd.earnedOn ? 'yes' : 'no'}
              style={{ ...cardStyle, ...(bd.earnedOn ? {} : { opacity: 0.45, filter: 'grayscale(1)' }) }} title={bd.earnedOn ? `Earned ${monthYear(bd.earnedOn)}` : bd.progress}>
              <div className="text-[26px] leading-none" aria-hidden>{bd.icon}</div>
              <div className="text-[12.5px] font-extrabold mt-1.5 leading-tight" style={{ color: 'var(--text-primary)' }}>{bd.name}</div>
              <div className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{bd.earnedOn ? monthYear(bd.earnedOn) : bd.progress}</div>
            </div>
          ))}
        </div>
      </div>

      {form.length > 0 && (
        <div className={`${card} px-4 py-3 flex items-center gap-2`} style={cardStyle} data-testid="player-form">
          <span className="flex-1 text-[12px] font-extrabold uppercase" style={{ color: 'var(--text-muted)', letterSpacing: '0.06em' }}>Last {form.length} {form.length === 1 ? 'game' : 'games'}</span>
          {form.map((x, i) => (
            <span key={i} className="inline-flex items-center justify-center rounded-lg text-[12px] font-black" style={{ width: 26, height: 26, ...(x === 'W' ? { background: 'var(--brand-green-muted)', color: 'var(--go-text)' } : { background: 'var(--bg-raised)', color: 'var(--text-muted)' }) }}>{x}</span>
          ))}
        </div>
      )}

      {matches.length > 0 && (
        <div data-testid="recent-matches">
          <SectionLabel>Recent matches</SectionLabel>
          <div className={`${card} px-5 py-1`} style={cardStyle}>
            {matches.slice(0, 6).map((m, i) => {
              const won = wonMatch(m, params.id)
              const t1 = [m.team1_player1?.id, m.team1_player2?.id].includes(params.id)
              const partners = (t1 ? [m.team1_player1, m.team1_player2] : [m.team2_player1, m.team2_player2]).filter((p: any) => p?.id && p.id !== params.id)
              const opponents = (t1 ? [m.team2_player1, m.team2_player2] : [m.team1_player1, m.team1_player2]).filter(Boolean)
              const nm = (p: any) => p?.nickname ?? p?.full_name ?? '?'
              return (
                <div key={m.id} className="flex items-center gap-3 py-2.5" style={{ borderTop: i ? '1px solid var(--border)' : undefined }}>
                  <span className="shrink-0 inline-flex items-center justify-center rounded-[11px] font-black" style={{ width: 34, height: 34, ...(won ? { background: 'var(--brand-green-muted)', color: 'var(--go-text)' } : { background: 'var(--bg-raised)', color: 'var(--text-muted)' }) }}>{won === null ? '–' : won ? 'W' : 'L'}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-[14.5px] font-black truncate">{m.score || (won ? 'Won' : 'Lost')}</div>
                    <div className="text-[12px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {partners.length > 0 ? `with ${partners.map(nm).join(' & ')} ` : ''}vs {opponents.map(nm).join(' & ')}
                    </div>
                  </div>
                  <div className="text-[12px] shrink-0" style={{ color: 'var(--text-muted)' }}>{m.played_at ? formatDate(m.played_at) : ''}</div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {(usual.when || usual.court || ladders.length > 0) && (
        <div data-testid="usually-plays">
          <SectionLabel>Usually plays</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {usual.when && <span className="text-[13px] font-extrabold rounded-full px-3 py-1.5" style={{ background: 'var(--bg-raised)' }} data-testid="usual-when"><span className="inline-flex items-center gap-1.5"><CalendarIcon size={13} />{usual.when}</span></span>}
            {usual.court && <span className="text-[13px] font-extrabold rounded-full px-3 py-1.5" style={{ background: 'var(--bg-raised)' }} data-testid="usual-court"><Glyph name="racket" /> {usual.court}</span>}
            {ladders.map(l => (
              <Link key={l.id} href={`/ladders/${l.id}`} className="text-[13px] font-extrabold rounded-full px-3 py-1.5" style={{ background: 'var(--bg-raised)' }} data-testid="usual-ladder"><span className="inline-flex items-center gap-1.5"><TrophyIcon size={13} />{l.name} · #{l.position}</span></Link>
            ))}
          </div>
        </div>
      )}

      {!isOwnProfile && (
        <Link href={inviteHref} className="btn-main btn-main-lime" style={{ borderRadius: 16 }} data-testid="invite-to-game">Invite to a game</Link>
      )}

      {regularsList.length > 0 && (
        <div>
          <SectionLabel>{isOwnProfile ? 'Your regulars' : 'Plays most with'}</SectionLabel>
          <div className={`${card} px-5 py-1`} style={cardStyle}>
            {regularsList.map((p, i) => {
              const winPct = Math.round((p.winsTogether / p.together) * 100)
              return (
                <Link key={p.id} href={`/players/${p.id}`} className="flex items-center gap-3 py-2.5" style={{ borderTop: i ? '1px solid var(--border)' : undefined }}>
                  <span className="flex-1 text-[14px] font-bold">{p.name}</span>
                  <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{p.together} together</span>
                  <span className="text-[12px] font-extrabold px-2 py-0.5 rounded-full" style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}>{winPct}% won</span>
                </Link>
              )
            })}
          </div>
        </div>
      )}

      {h2hList.length > 0 && (
        <div>
          <SectionLabel>Head to head</SectionLabel>
          <div className={`${card} px-5 py-1`} style={cardStyle}>
            {h2hList.map((opp, i) => {
              const total = opp.wins + opp.losses
              const pct = Math.round((opp.wins / total) * 100)
              return (
                <Link key={opp.id} href={`/players/${opp.id}`} className="flex items-center gap-3 py-2.5" style={{ borderTop: i ? '1px solid var(--border)' : undefined }}>
                  <span className="flex-1 text-[14px] font-bold">{opp.name}</span>
                  <span className="text-[12px] font-extrabold" style={{ color: 'var(--go-text)' }}>{opp.wins} won</span>
                  <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{opp.losses} lost</span>
                  <span className="w-16 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-raised)' }}><span className="block h-full rounded-full" style={{ width: pct + '%', background: '#34d58a' }} /></span>
                </Link>
              )
            })}
          </div>
        </div>
      )}

      <div>
        <SectionLabel>Player details</SectionLabel>
        <div className={`${card} px-5 py-1`} style={cardStyle}>
          {[
            ['Member number', player.member_number != null ? `#${player.member_number}` : '—'],
            ['Skill level', skillLabelForRating(player.skill_rating)],
            ['Favourite court', player.favourite_court ?? usual.court ?? '—'],
            ['Member since', player.created_at ? formatDateWithYear(player.created_at) : '—'],
          ].map(([label, value], i) => (
            <div key={label} className="flex justify-between py-2.5 text-[14px]" style={{ borderTop: i ? '1px solid var(--border)' : undefined }}>
              <span style={{ color: 'var(--text-muted)' }}>{label}</span>
              <span style={{ color: 'var(--text-primary)' }}>{value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
