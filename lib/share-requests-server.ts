// Server-only: ask the friends on a booking to pay their share, once the person who booked has paid theirs.
// Asking any earlier sent friends a request for a game that might never happen (the booker leaves the payment page
// and the court is released 20 minutes later), and asked them again on every try.
import { sendPushToUser } from '@/lib/push'
import { withLink } from '@/lib/notify-links'
import { formatPrice, currencyForVenueSlug } from '@/lib/currency'
import { formatDate } from '@/lib/utils'
import { fmtClock } from '@/lib/clock'

export async function askFriendsToPay(admin: any, bookingId: string): Promise<number> {
  const { data: b } = await admin.from('bookings')
    .select('id, user_id, date, start_time, courts(name, venue_slug), profiles!bookings_user_id_fkey(full_name, nickname)')
    .eq('id', bookingId).maybeSingle()
  if (!b) return 0
  const { data: splits } = await admin.from('booking_splits').select('id, user_id, amount_nzd')
    .eq('booking_id', bookingId).eq('status', 'pending').not('user_id', 'is', null)
  const owed = ((splits ?? []) as any[]).filter(s => s.user_id && s.user_id !== b.user_id)
  if (owed.length === 0) return 0
  const who = b.profiles?.full_name ?? b.profiles?.nickname ?? 'A friend'
  const court = b.courts?.name ?? 'a court'
  const currency = currencyForVenueSlug(b.courts?.venue_slug)
  const when = `${formatDate(b.date)} at ${fmtClock(String(b.start_time))}`
  const type = withLink('split_request', `/mybookings?open=${bookingId}`)
  const rows = owed.map(s => ({ user_id: s.user_id, type, message: `${who} booked ${court} on ${when} with you. Your share is ${formatPrice(Number(s.amount_nzd) || 0, currency)}.` }))
  const { error } = await admin.from('notifications').insert(rows)
  if (error) console.error('Could not ask friends to pay their share for', bookingId, error)
  for (const s of owed) {
    await sendPushToUser(admin, s.user_id, { title: 'Pay your share', body: `${who} booked ${court} on ${when}. Your share is ${formatPrice(Number(s.amount_nzd) || 0, currency)}.`, url: `/mybookings?open=${bookingId}` }).catch(() => null)
  }
  return owed.length
}
