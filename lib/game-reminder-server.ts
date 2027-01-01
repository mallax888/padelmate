import { sendPushToUser } from '@/lib/push'
import { resend, emailFrom } from '@/lib/resend'
import { renderEmailShell } from '@/lib/email-template'
import { getVenue } from '@/lib/venues'
import { fmtClock, fmtClockRange } from '@/lib/clock'
import { formatPrice, currencyForVenueSlug } from '@/lib/currency'
import { reminderPush } from '@/lib/game-reminder'

const nameOf = (p: any): string => (p?.nickname ?? p?.full_name ?? '').trim()
const first = (p: any): string => nameOf(p).split(/\s+/)[0] ?? ''

// Reminds everyone in one game: whoever booked, friends sharing the court, and Open play joiners, once each. All of
// them get the phone alert. The email goes to whoever booked, as it always has, and to anyone whose phone can't get
// alerts, so nobody is told twice for the sake of it. Returns false when the game isn't on or was already done.
export async function remindGame(admin: any, b: any, late: boolean, appUrl: string): Promise<boolean> {
  // On the payment page, or left it: the court isn't theirs yet.
  const { data: splitRows } = await admin.from('booking_splits').select('user_id, status, amount_nzd').eq('booking_id', b.id)
  const splits = ((splitRows ?? []) as any[]).filter(s => s.status === 'pending' || s.status === 'paid')
  if (b.payment_method === 'card' && !b.stripe_payment_id && !(await heldWeek(admin, b.id))) return false

  // Take the game before telling anyone, so two runs at once can't both send.
  const { data: mine } = await admin.from('bookings').update({ reminder_sent_at: new Date().toISOString() }).eq('id', b.id).eq('status', 'confirmed').is('reminder_sent_at', null).select('id')
  if (!mine?.length) return false

  const { data: open } = await admin.from('open_matches').select('open_match_players(player_id, status)').eq('booking_id', b.id).in('status', ['open', 'full']).order('created_at', { ascending: false }).limit(1)
  const joined = ((open?.[0]?.open_match_players ?? []) as any[]).filter(p => p.status === 'accepted').map(p => p.player_id)
  const ids = Array.from(new Set([b.user_id, ...splits.map(s => s.user_id), ...joined].filter(Boolean))) as string[]

  const [{ data: people }, { data: web }, { data: apps }] = await Promise.all([
    admin.from('profiles').select('id, email, full_name, nickname').in('id', ids),
    admin.from('push_subscriptions').select('user_id').in('user_id', ids),
    admin.from('native_push_tokens').select('user_id').in('user_id', ids),
  ])
  const who = new Map(((people ?? []) as any[]).map(p => [p.id, p]))
  const alerts = new Set([...(web ?? []), ...(apps ?? [])].map((r: any) => r.user_id))
  const currency = currencyForVenueSlug(b.courts?.venue_slug ?? null)
  const owes = (id: string): string | null => {
    const s = splits.find(x => x.user_id === id && x.status === 'pending')
    return s ? formatPrice(Number(s.amount_nzd), currency) : null
  }
  await Promise.all(ids.map(async id => {
    const others = ids.filter(x => x !== id).map(x => first(who.get(x))).filter(Boolean)
    await sendPushToUser(admin, id, { ...reminderPush({ late, court: b.courts?.name ?? 'Your court', time: fmtClock(b.start_time), others, owes: owes(id) }), url: `/mybookings?open=${b.id}` })
      .catch(err => console.error('Reminder alert failed', b.id, err))
    if (id === b.user_id || !alerts.has(id)) await email(b, late, who.get(id), ids.filter(x => x !== id).map(x => nameOf(who.get(x))).filter(Boolean), splits, owes(id), id === b.user_id, appUrl)
  }))
  return true
}

// A held week of a weekly game is paid later on purpose, and is really theirs.
async function heldWeek(admin: any, id: string): Promise<boolean> {
  const { data } = await admin.from('bookings').select('pay_by').eq('id', id).maybeSingle()
  return !!data?.pay_by
}

// The game at a glance: who's playing, what's still to pay, and directions. Best effort.
async function email(b: any, late: boolean, to: any, others: string[], splits: any[], owes: string | null, booker: boolean, appUrl: string): Promise<void> {
  if (!process.env.RESEND_API_KEY || !to?.email) return
  try {
    const unpaid = splits.filter(s => s.status === 'pending').length
    const venue = b.courts?.venue_slug ? getVenue(b.courts.venue_slug) : null
    const me = nameOf(to) || 'there', time = fmtClock(b.start_time), court = b.courts?.name ?? 'Your court'
    const row = owes ? { rowLabel: 'Your share to pay', rowValue: owes, rowAccent: false }
      : booker && splits.length ? { rowLabel: unpaid ? 'Still to pay' : "Everyone's paid", rowValue: unpaid ? `${unpaid} ${unpaid === 1 ? 'player' : 'players'}` : `${splits.length + 1} of ${splits.length + 1} ✓`, rowAccent: !unpaid } : {}
    await resend.emails.send({
      from: emailFrom(), to: to.email, subject: late ? `Today: padel at ${time} 🎾` : `In 2 hours: padel at ${time} 🎾`,
      html: renderEmailShell({
        preheader: `${court}${venue ? ` at ${venue.name}` : ''} · ${time}`,
        heading: `Game on, ${me.split(' ')[0]}!`,
        intro: late ? `Your game starts at ${time}. Here it is at a glance.` : 'Your game starts in about 2 hours. Here it is at a glance.',
        ticket: {
          kicker: late ? 'Today' : 'In 2 hours',
          title: `${fmtClockRange(b.start_time, b.end_time)}, ${court}`,
          sub: venue ? `${venue.name}, ${venue.address}` : undefined,
          people: [me, ...others],
          ...row,
        },
        ctaText: owes ? 'Pay your share' : 'See your booking', ctaUrl: `${appUrl}/mybookings?open=${b.id}`,
        ...(venue ? { secondText: 'Get directions', secondUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue.name}, ${venue.address}`)}` } : {}),
        footer: '',
      }),
    })
  } catch (err) { console.error('Reminder email failed', b.id, err) }
}
