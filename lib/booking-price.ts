import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { basePricePerHour } from '@/lib/pricing'
import { offerValidForBooking, priceWithOffer } from '@/lib/offer-rules'
import { toMin } from '@/lib/waitlist-rules'
import { memberDiscount } from '@/lib/plan-rules'
import { loadPlanRows } from '@/lib/club-plans'
import { loadPriceTests } from '@/lib/price-tests-server'
import { lastMinutePercent } from '@/lib/ideas'
import { loadClubIdeas } from '@/lib/ideas-server'
import { venueClock } from '@/lib/today'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { coachFrom, lessonPrice } from '@/lib/lessons'

// Bookings are inserted directly by the browser client, so price_nzd on the
// row can't be trusted -- this recomputes the authoritative price from the
// court's real rate + the booker's current membership discount, corrects the
// row if it's wrong, and returns the verified amount for whoever is about to
// charge a card against it (create-checkout, pay-split).
//
// A booking made under a "fill my empty courts" offer carries an offer_id, which is
// also a claim from the browser. It is honoured only if the offer really covers that
// booking and was open when the booking was made; otherwise the offer is dropped and
// the price goes back to the normal one. The player gets the better of the offer and
// their member discount, never both.
// Everything the price depends on, read once: then ask for the price on any court at any time (the booking's own, or
// anywhere it could move to).
export type Pricer = {
  booking: { id: string; court_id: string; date: string; start_time: string; duration_minutes: number; price_nzd: number; user_id: string | null; status: string; stripe_payment_id: string | null; payment_method: string | null }
  court: any; claimedOffer: string | null; lesson: boolean
  priceAt: (court: any, date: string, start: string) => { price: number; offerKept: boolean }
}
export async function loadPricer(admin: SupabaseClient<Database>, bookingId: string): Promise<Pricer | null> {
  // Read in two goes rather than nine, one after another: this runs every time someone pays for or changes a game.
  // A lesson costs the coach's price for its length, never the court's rate, a member discount or an offer. (The coach
  // columns only exist once the lessons database change has been run, and offer_id once the offers one has, so a failed
  // read just means "not a lesson" and "no offer".)
  const [{ data: found }, { data: lessonRow, error: lessonError }, { data: claim, error: claimError }] = await Promise.all([
    admin.from('bookings').select('id, court_id, date, start_time, duration_minutes, price_nzd, user_id, status, stripe_payment_id, payment_method, courts(id, price_per_hour, price_per_hour_peak, venue_slug)').eq('id', bookingId).single(),
    (admin as any).from('bookings').select('coach_id, coaches(price_30, price_60, price_90)').eq('id', bookingId).maybeSingle(),
    (admin as any).from('bookings').select('offer_id, created_at').eq('id', bookingId).maybeSingle(),
  ])
  if (!found) return null
  const { courts: court, ...booking } = found as any
  if (!lessonError && lessonRow?.coach_id) {
    const lesson = lessonRow.coaches ? lessonPrice(coachFrom({ ...lessonRow.coaches, id: lessonRow.coach_id }), booking.duration_minutes) : null
    if (lesson === null) return null
    return { booking, court, claimedOffer: null, lesson: true, priceAt: () => ({ price: lesson, offerKept: false }) }
  }
  if (!court) return null

  const slug = court.venue_slug as string
  const claimedOffer: string | null = !claimError ? claim?.offer_id ?? null : null
  // The member's plan at their home club (see lib/plan-rules.ts): its discount applies
  // to bookings at that club only. A database without club plans yet gives the
  // standard plans, as before.
  const loadDiscount = async () => {
    if (!booking.user_id) return 0
    const { data: profile } = await admin.from('profiles').select('membership_tier, home_venue_slug').eq('id', booking.user_id).single()
    const home = (profile as any)?.home_venue_slug ?? null
    const rows = home ? await loadPlanRows(admin, [home]) : null
    return memberDiscount(rows, { tier: profile?.membership_tier, homeSlug: home, bookingSlug: slug })
  }
  const [discount, { data: offer }, allTests, ideas] = await Promise.all([
    loadDiscount(),
    claimedOffer ? (admin as any).from('court_offers').select('*').eq('id', claimedOffer).maybeSingle() : Promise.resolve({ data: null }),
    loadPriceTests(admin, [slug]),
    loadClubIdeas(admin, [slug]),
  ])

  // Any price test the owner is trying at this club (Suggestions) applies here exactly as on the booking screen.
  // A booking made before a test started keeps the price it was made at.
  const madeAt = !claimError && claim?.created_at ? Date.parse(claim.created_at) : null
  const tests = allTests.filter(t => madeAt == null || !t.created_at || Date.parse(t.created_at) <= madeAt)
  // Last-minute deals (Ideas): booked within the last couple of hours before it starts. Worked out from when the
  // booking was really made, never from anything the browser says.
  const at = madeAt ?? Date.now(), madeOn = venueClock(slug, at).date
  return {
    booking, court, claimedOffer, lesson: false,
    priceAt: (c, date, start) => {
      const offerPercent: number | null = offer && offerValidForBooking(offer, {
        createdAtMs: Date.parse(claim.created_at), venueSlug: slug, date, startMin: toMin(start), durMin: booking.duration_minutes,
      }) ? offer.discount_percent : null
      const last = lastMinutePercent(ideas, slug, madeOn, venueInstant(date, `${start.slice(0, 5)}:00`, timezoneForVenueSlug(slug)).getTime(), at)
      const lastWins = last != null && (offerPercent == null || last > offerPercent)
      const { price, offerApplied } = priceWithOffer(basePricePerHour(c as any, date, start.slice(0, 5), tests), booking.duration_minutes / 60, discount, lastWins ? last : offerPercent)
      return { price, offerKept: offerApplied && !lastWins }
    },
  }
}

export async function verifyAndCorrectBookingPrice(
  admin: SupabaseClient<Database>,
  bookingId: string,
): Promise<{ verifiedPrice: number; userId: string | null; status: string; stripePaymentId: string | null; paid: boolean } | null> {
  const pricer = await loadPricer(admin, bookingId)
  if (!pricer) return null
  const { booking } = pricer
  // Paid for already: the price is settled. A new court price or a membership change since then must not alter what the
  // friends on it still owe.
  const paid = !!booking.stripe_payment_id || (!!booking.payment_method && booking.payment_method !== 'card')
  if (paid) return { verifiedPrice: Number(booking.price_nzd), userId: booking.user_id, status: booking.status, stripePaymentId: booking.stripe_payment_id, paid }
  // A held game (a week of a weekly run, or a spot found by Find me a game) was made and priced by our own server, never
  // the browser, and can wait weeks to be paid: it keeps the price it was booked at, whatever the club changes since.
  const { data: held } = await (admin as any).from('bookings').select('pay_by').eq('id', bookingId).maybeSingle()
  if (held?.pay_by) return { verifiedPrice: Number(booking.price_nzd), userId: booking.user_id, status: booking.status, stripePaymentId: booking.stripe_payment_id, paid }
  const { price: verifiedPrice, offerKept } = pricer.priceAt(pricer.court, booking.date, booking.start_time)
  if (verifiedPrice !== Number(booking.price_nzd)) await admin.from('bookings').update({ price_nzd: verifiedPrice }).eq('id', bookingId)
  // An offer that did not end up applying is dropped, so results never count it.
  if (pricer.claimedOffer && !offerKept) await (admin as any).from('bookings').update({ offer_id: null }).eq('id', bookingId)
  return { verifiedPrice, userId: booking.user_id, status: booking.status, stripePaymentId: booking.stripe_payment_id, paid }
}
