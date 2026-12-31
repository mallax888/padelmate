import { fmtClock, fmtClockRange } from '@/lib/clock'
import { resend, emailFrom } from '@/lib/resend'
import { renderEmailShell } from '@/lib/email-template'
import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { formatDate } from '@/lib/utils'
import { getVenue } from '@/lib/venues'
import { tell } from '@/lib/tell'
import { withLink } from '@/lib/notify-links'
import { syncClubs } from '@/lib/clubs-sync'

// Previously trusted an arbitrary `players` array of {email, name} straight
// from the client with no auth check -- anyone could make the app blast a
// "your match is full" email to any list of addresses they supplied. Now
// requires the organizer's session and re-derives the accepted player list
// from the database.
export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { matchId } = await request.json()
  if (!matchId) {
    return NextResponse.json({ error: 'Missing matchId' }, { status: 400 })
  }

  const admin = createAdminClient()

  const { data: match } = await admin
    .from('open_matches')
    .select('organizer_id, booking_id, date, start_time, end_time, venue_slug, status, courts(name)')
    .eq('id', matchId)
    .maybeSingle()
  if (!match?.organizer_id) {
    return NextResponse.json({ error: 'Match not found' }, { status: 404 })
  }
  if (match.organizer_id !== session.user.id) {
    return NextResponse.json({ error: 'Only the match organizer can trigger this' }, { status: 403 })
  }
  if (match.status !== 'full') {
    return NextResponse.json({ error: 'This match is not full' }, { status: 400 })
  }

  const { data: accepted } = await admin
    .from('open_match_players')
    .select('player_id, profiles!player_id(email, full_name, nickname)')
    .eq('match_id', matchId)
    .eq('status', 'accepted')
  // The organiser has just filled it themselves, and the last player in has just been told they're in.
  const url = match.booking_id ? `/chat/${match.booking_id}` : `/find-a-game?game=${matchId}`
  const { data: justIn } = await admin.from('notifications').select('user_id').eq('type', withLink('join_accepted', url)).gte('created_at', new Date(Date.now() - 2 * 60000).toISOString())
  const skip = new Set([match.organizer_id, ...((justIn ?? []) as any[]).map(n => n.user_id)])
  await tell(admin, (accepted ?? []).map(a => a.player_id).filter(id => !skip.has(id)), { type: 'match_full', url, title: 'Your game is full', body: `All the spots are filled: ${(match.courts as any)?.name ?? 'Court'}, ${formatDate(match.date)} at ${fmtClock(match.start_time)}. See you on court!` })
  const recipients = (accepted ?? [])
    .map(a => a.profiles as any)
    .filter(p => p?.email)
    .map(p => ({ email: p.email as string, name: p.nickname ?? p.full_name ?? 'Player' }))

  if (recipients.length === 0) {
    return NextResponse.json({ success: true })
  }

  const venue = getVenue(match.venue_slug)
  const court = (match.courts as any)?.name ?? 'Court'
  const date = formatDate(match.date)
  const time = fmtClockRange(match.start_time, match.end_time)
  const matchUrl = `${new URL(request.url).origin}/find-a-game`

  try {
    await Promise.all(
      recipients.map(player =>
        resend.emails.send({
          from: emailFrom(),
          to: player.email,
          subject: `Match is full — ${court}, ${date}`,
          html: renderEmailShell({
            heading: '🎾 Your match is full!',
            intro: `Hi ${player.name}, all 4 spots are filled. See you on the court!`,
            rows: [
              { label: 'Court', value: court },
              { label: 'Date', value: date },
              { label: 'Time', value: time },
            ],
            ctaText: 'View match',
            ctaUrl: matchUrl,
            footer: `PadelTech · ${venue.name}, ${venue.region}`,
          }),
        })
      )
    )
  } catch (error) {
    console.error('Failed to send match-full emails:', error)
  }

  return NextResponse.json({ success: true })
}
