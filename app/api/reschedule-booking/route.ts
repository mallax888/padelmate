import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { formatDate, localDateStr } from '@/lib/utils'
import { hoursUntilBooking } from '@/lib/timezone'
import { loadBookingRule } from '@/lib/cancellation-server'
import { hoursWord, isFree } from '@/lib/cancellation-rules'
import { rainFor, setChoice } from '@/lib/rain-server'
import { RAIN_FREE } from '@/lib/rain'
import { postUpdate } from '@/lib/chat-server'
import { fmtClock } from '@/lib/clock'
import { outsideHours } from '@/lib/move-booking'
import { loadCoach } from '@/lib/lessons-server'
import { toMinutes } from '@/lib/venue-hours'
import { applyChange, changeRows, coachWorks, gearFree, loadChange } from '@/lib/change-booking'
import { giftBalanceAt, holdGift, releaseGiftHolds, settleGift } from '@/lib/gift-cards-server'
import { cardMoney } from '@/lib/booker-money'
import { bookerShareCents } from '@/lib/share-rules'
import { createCheckout, paymentTarget } from '@/lib/club-payments'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { changeWords } from '@/lib/wallet'
import { getVenue } from '@/lib/venues'
import { getAppUrl } from '@/lib/env'
import { syncClubs } from '@/lib/clubs-sync'
import { randomUUID } from 'node:crypto'

const DATE = /^\d{4}-\d{2}-\d{2}$/, UUID = /^[0-9a-f-]{36}$/i

// What a booking could change to: every start time with its free courts, and what each would cost or give back.
// ?date= one day, or ?dates= a few at once (the pop-up asks for the days it shows, so tapping one is instant).
// ?part=money: only how much could go back to their card. That one asks Stripe, so the list never waits for it.
export async function GET(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const url = new URL(request.url), id = url.searchParams.get('bookingId') ?? '', one = url.searchParams.get('date'), money = url.searchParams.get('part') === 'money'
  const dates = Array.from(new Set((one ?? url.searchParams.get('dates') ?? '').split(','))).slice(0, 3)
  if (!UUID.test(id) || (!money && !dates.every(d => DATE.test(d)))) return NextResponse.json({ error: 'Pick a day.' }, { status: 400 })
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const admin = createAdminClient() as any, c = await loadChange(admin, id)
  if (!c || c.userId !== session.user.id || c.booking.status !== 'confirmed') return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
  if (money) {
    // The most that could go back to their card. The rest was wallet credit and goes back there.
    const own = Math.max(0, bookerShareCents(c.priceCents / 100, c.others.length + 1) - (Number(c.booking.gift_cents) || 0))
    const list = c.kind === 'paid' ? await cardMoney(admin, c.booking, own / 100) : []
    return NextResponse.json({ cardCents: list.reduce((t, m) => t + m.cents, 0) })
  }
  const nowMs = Date.now()
  const [found, wallet] = await Promise.all([Promise.all(dates.map(d => changeRows(admin, c, d, nowMs))), giftBalanceAt(admin, session.user.id, c.slug)])
  const days = Object.fromEntries(dates.map((d, i) => [d, { rows: found[i].rows, gearShort: found[i].short }]))
  return NextResponse.json({
    ...(one ? days[one] : { days }), now: c.now, minutes: c.minutes, courts: c.courts.map(x => ({ id: x.id, name: x.name, type: x.type })),
    paid: c.kind === 'paid', walletCents: wallet,
  })
}

export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  // newCourtId: another court at the same club. moneyTo: where money back goes. agreedCents: what the player was shown it
  // would cost (or give back, below zero); if that isn't what it is now, nothing moves and they are told.
  const { bookingId, newDate, newStartTime, newCourtId, rain, moneyTo, agreedCents, useWallet } = await request.json()
  if (!bookingId || !newDate || !newStartTime) {
    return NextResponse.json({ error: 'Missing bookingId, newDate or newStartTime' }, { status: 400 })
  }
  if (newDate < localDateStr()) {
    return NextResponse.json({ error: 'Pick a date that has not already passed.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: booking } = await admin
    .from('bookings')
    .select('id, court_id, date, start_time, end_time, duration_minutes, status, user_id, courts(name, type, venue_slug, is_indoor)')
    .eq('id', bookingId)
    .eq('user_id', session.user.id)
    .maybeSingle()

  if (!booking) {
    return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
  }
  if (booking.status !== 'confirmed') {
    return NextResponse.json({ error: 'Only confirmed bookings can be rescheduled.' }, { status: 400 })
  }

  // Against the court's own clock, not the server's -- read as UTC this sat
  // twelve hours out for NZ, letting reschedules through inside the very
  // window the check exists to close.
  const hoursUntil = hoursUntilBooking(
    booking.date,
    booking.start_time,
    (booking.courts as any)?.venue_slug,
  )
  const slug = (booking.courts as any)?.venue_slug, day = typeof newDate === 'string' && DATE.test(newDate) && typeof newStartTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(newStartTime)
  // Everything the answer depends on, read at the same time so the player isn't kept waiting. Checked in order below.
  // Rain likely on an outdoor court: moving to a drier time is allowed whatever the notice (checked again here).
  const [rule, wet, closed, change] = await Promise.all([
    loadBookingRule(admin, booking.id, slug), rain === true ? rainFor(booking as any) : null,
    day ? outsideHours(admin, slug, newDate, newStartTime, booking.duration_minutes) : null, day ? loadChange(admin as any, bookingId) : null,
  ])
  const rainMove = !!wet && wet.pct >= RAIN_FREE
  if (rain === true && !rainMove) {
    return NextResponse.json({ error: 'Rain is no longer likely for this game, so the usual rules apply.' }, { status: 400 })
  }
  if (!rainMove && !isFree(hoursUntil, rule)) {
    return NextResponse.json({ error: `Reschedule is only available more than ${hoursWord(rule.freeHours)} before your booking.` }, { status: 400 })
  }

  if (!day) return NextResponse.json({ error: 'Pick a day and a start time.' }, { status: 400 })
  if (closed) return NextResponse.json({ error: closed }, { status: 400 })
  if (hoursUntilBooking(newDate, newStartTime, slug) <= 0) return NextResponse.json({ error: 'That time has already gone. Pick a later one.' }, { status: 400 })

  if (!change) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
  const to = { date: newDate, start: newStartTime, courtId: typeof newCourtId === 'string' && !rainMove ? newCourtId : booking.court_id }
  if (to.courtId !== booking.court_id && !change.courts.some(c => c.id === to.courtId)) return NextResponse.json({ error: 'Pick a court at the same club.' }, { status: 400 })
  if (to.courtId === change.now.courtId && to.date === change.now.date && to.start === change.now.start) return NextResponse.json({ error: 'That is where your booking already is. Pick another time.' }, { status: 400 })

  const [coachIn, gear] = await Promise.all([coachWorks(admin, change, to.date), gearFree(admin, change, to.date, Date.now())])
  if (change.coachId && !coachIn(toMinutes(to.start))) {
    return NextResponse.json({ error: `${(await loadCoach(admin, change.coachId))?.name.split(' ')[0] ?? 'The coach'} isn\u2019t working then. Pick another time.` }, { status: 400 })
  }

  if (!gear(toMinutes(to.start))) return NextResponse.json({ error: 'The rackets you hired are all taken then. Pick another time.' }, { status: 400 })

  // Moving out of the rain costs nothing and gives nothing back: it is the weather's doing.
  const cents = rainMove ? 0 : change.centsFor(to.courtId, to.date, to.start), currency = currencyForVenueSlug(slug)
  if (cents !== (Number(agreedCents) || 0)) {
    return NextResponse.json({ error: cents === 0 ? 'The price for that time has changed. Pick it again.' : `That time is ${changeWords(cents, n => formatPrice(n, currency))}. Pick it again to go ahead.`, cents }, { status: 409 })
  }
  // A payment page may be open for the old price, so a dearer time waits until that is settled. (Paying the old price for a
  // cheaper one is put right when the payment lands: the difference goes back.)
  if (!rainMove && change.openPayment && change.priceAt(to.courtId, to.date, to.start).priceCents > change.priceCents) {
    return NextResponse.json({ error: 'Finish paying for this game first, then you can move it to that time.' }, { status: 400 })
  }

  const changeId = randomUUID()
  const record = (o: Record<string, unknown>) => (admin as any).from('booking_changes').insert({
    id: changeId, booking_id: bookingId, user_id: session.user.id, from_date: change.now.date, from_start: booking.start_time, from_court: change.now.courtId,
    to_date: to.date, to_start: `${to.start}:00`, to_court: to.courtId, price_nzd: change.priceAt(to.courtId, to.date, to.start).priceCents / 100, cents, ...o,
  })

  // Dearer: the difference is paid before anything moves. Wallet credit first, then the card.
  let held = 0
  if (cents > 0) {
    held = useWallet === false ? 0 : await holdGift(admin, session.user.id, slug, bookingId, cents)
    if (held < cents) {
      const card = cents - held, court = change.courts.find(c => c.id === to.courtId)?.name ?? 'Court'
      const { error: rowError } = await record({ card_cents: card })
      if (rowError) { await releaseGiftHolds(admin, bookingId); return NextResponse.json({ error: 'Could not change the booking. Please try again.' }, { status: 500 }) }
      try {
        const checkout = await createCheckout({
          payment_method_types: ['card'], mode: 'payment',
          line_items: [{ price_data: { currency, product_data: { name: `Change booking — ${getVenue(slug).name}`, description: `${court}, ${formatDate(newDate)} at ${fmtClock(newStartTime)}${held > 0 ? ` · ${formatPrice(held / 100, currency)} from your Padel Wallet` : ''}` }, unit_amount: card }, quantity: 1 }],
          success_url: `${getAppUrl(request)}/mybookings?change=done`, cancel_url: `${getAppUrl(request)}/mybookings?open=${bookingId}`,
          metadata: { type: 'booking_change', changeId, userId: session.user.id },
        }, await paymentTarget(admin, slug, card))
        return NextResponse.json({ url: checkout.url })
      } catch (err: any) {
        await releaseGiftHolds(admin, bookingId)
        await (admin as any).from('booking_changes').update({ status: 'dropped' }).eq('id', changeId)
        return NextResponse.json({ error: err?.message ?? 'Could not open the payment' }, { status: 500 })
      }
    }
  }

  const result = await applyChange(admin, change, to, { changeId, moveTo: moneyTo === 'card' ? 'card' : 'wallet', free: rainMove, quietInChat: rainMove })
  if ('error' in result) {
    if (held > 0) await releaseGiftHolds(admin, bookingId)
    return NextResponse.json({ error: result.error }, { status: result.taken ? 409 : 400 })
  }
  if (held > 0) await settleGift(admin, bookingId)
  await record({ status: 'done', done_at: new Date().toISOString() })

  if (rainMove) {
    await setChoice(admin, bookingId, 'moved', wet!.pct).catch(() => {})
    await postUpdate(admin, bookingId, `🌤️ Moved to a drier time because of rain: ${formatDate(newDate)} at ${fmtClock(newStartTime)}`)
  }
  return NextResponse.json({ success: true, newDate, newStartTime, paidCents: held, backCents: result.backCents, backTo: result.backTo, refundFailed: result.refundFailed })
}
