// The "booking confirmed" email for a booking paid without a card payment landing (gift credit covered all of it).
// The webhook sends the same email for card payments.
import { fmtClockRange } from '@/lib/clock'
import { loadBookingRule } from '@/lib/cancellation-server'
import { afterText, freeUntilLine } from '@/lib/cancellation-rules'
import { sendBookingConfirmationEmail } from '@/lib/emails'
import { formatDate } from '@/lib/utils'
import { currencyForRegion, formatPrice } from '@/lib/currency'
import { getVenue } from '@/lib/venues'
import { getActiveSpecialsForVenueDate } from '@/lib/specials'

// "You paid" on the email is what this player paid (their share when the court is split, card and wallet together), never
// the price of the whole court; `whole` is only given when the two differ.
export function paidWords(cents: number, courtPrice: number, currency: Parameters<typeof formatPrice>[1], note?: string): { paid: string; whole?: string; note?: string } {
  return {
    paid: formatPrice(cents / 100, currency),
    ...(note ? { note } : {}),
    ...(cents < Math.round(courtPrice * 100) ? { whole: formatPrice(courtPrice, currency) } : {}),
  }
}

export async function sendPaidBookingEmail(admin: any, bookingId: string, appUrl: string, paid: { cents: number; note?: string }): Promise<void> {
  try {
    const { data: b } = await admin.from('bookings').select('date, start_time, end_time, duration_minutes, price_nzd, user_id, courts(name, type, venue_slug)').eq('id', bookingId).maybeSingle()
    if (!b?.user_id) return
    const { data: who } = await admin.from('profiles').select('email, full_name, nickname').eq('id', b.user_id).maybeSingle()
    if (!who?.email) return
    const venueSlug = b.courts?.venue_slug
    const venue = venueSlug ? getVenue(venueSlug) : null
    await sendBookingConfirmationEmail({
      to: who.email,
      name: who.nickname ?? who.full_name ?? 'there',
      court: `${b.courts?.name ?? 'Court'} — ${b.courts?.type ?? ''}`,
      date: formatDate(b.date),
      time: fmtClockRange(b.start_time, b.end_time),
      duration: `${b.duration_minutes} min`,
      ...paidWords(paid.cents, Number(b.price_nzd), currencyForRegion(venue?.region), paid.note),
      appUrl, bookingId,
      specials: venueSlug ? getActiveSpecialsForVenueDate(venueSlug, b.date) : [],
      venueLabel: venue ? `PadelTech · ${venue.name}, ${venue.region}` : 'PadelTech',
      venueName: venue?.name,
      cancelLine: await loadBookingRule(admin, bookingId, venueSlug).then(r => `${freeUntilLine(r)}. ${afterText(r)}`).catch(() => undefined),
    })
  } catch (err) {
    console.error('Failed to send booking confirmation email:', err)
  }
}
