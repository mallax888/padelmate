'use client'

import { holdLeft, paymentUnfinished } from '@/lib/unpaid-hold'
import Glyph from '@/components/ui/Glyph'
import { whyNot } from '@/lib/why'
import { useOrigin } from '@/lib/use-origin'
import { ask } from '@/components/ui/AskHost'
import { clockAt, fmtClock, fmtClockRange, fmtUntil } from '@/lib/clock'
import { createContext, useContext, useEffect, useState } from 'react'
import { getTimesReady, nearDays } from '@/lib/change-times'
import { clearNote, holdAt, noteOpen, readNote } from '@/lib/open-again'
import { useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import HireCard, { PickupLine } from '@/components/hire/HireCard'
import { BallIcon, WalletIcon, PinIcon, RacketIcon, StatusDot, type DotKind } from '@/components/ui/Icons'
import Sheet, { LIME_PICKED } from '@/components/ui/Sheet'
import MoneyBack, { type MoneyTo } from '@/components/wallet/MoneyBack'
import { venueClock } from '@/lib/today'
import { spotsLeftLine } from '@/lib/first-come'
import { gearLine, type HireView } from '@/lib/hire-rules'
import { durationLabel, cn, formatDate } from '@/lib/utils'
import { weekGroup } from '@/lib/home-rules'
import { hoursUntilBooking, venueInstant, timezoneForVenueSlug } from '@/lib/timezone'
import { currencyForRegion, formatPrice } from '@/lib/currency'
import { MEMBERSHIP_CONFIG } from '@/types/database'
import { BOOK_AHEAD_DAYS, tierLabel } from '@/lib/plan-rules'
import { dayLink } from '@/lib/home-rules'
import { DEFAULT_RULE, bookingRule, cancelOutcome, hoursWord, isFree, policyDetail, policySummary, type CancellationRule } from '@/lib/cancellation-rules'

// Each club's cancellation rule, from the server page. A club that has not changed it keeps the default.
const RulesCtx = createContext<Record<string, CancellationRule>>({})
// The payer's own receipt (Stripe's receipt page), looked up when it's tapped.
const receiptLink = (bookingId: string) => `/api/receipt?booking=${bookingId}`
const useRule = (slug?: string | null): CancellationRule => useContext(RulesCtx)[slug ?? ''] ?? DEFAULT_RULE
import type { Profile } from '@/types/database'
import Link from 'next/link'
import SidePanelLayout from '@/components/ui/SidePanelLayout'
import { HERO_BG } from '@/components/ui/PageHero'
import MonthOfGames from '@/components/booking/MonthOfGames'
import { VENUES, shortClub } from '@/lib/venues'
import { DirectionsButton as SharedDirections, CalendarButton as SharedCalendar, GameBar } from '@/components/booking/GameButtons'
import ChatButton, { ChatUnread } from '@/components/chat/ChatButton'
import { ChatsPill } from '@/components/chat/ChatsButton'
// The game's chat stays open a week after it (lib/chat.ts), for a rematch.
const chatOpenFor = (b: { status: string; date: string }, past?: boolean) => b.status !== 'cancelled' && b.status !== 'blocked' && (!past || Date.now() - Date.parse(b.date + 'T00:00:00Z') < 8 * 864e5)
import dynamic from 'next/dynamic'
import { type VenueSettingsMap } from '@/lib/venue-settings'
import { shareSchedule, shareStage, coverCents, bookerShareCents, friendShareCents } from '@/lib/share-rules'
import { weekCents } from '@/lib/regular-pay'
import KeepGoing from '@/components/booking/KeepGoing'
import { canKeepGoing, canSkipWeek, nextRunDates, weekRows, upcomingWeeks, bookedWeekCount, weekdayPlural, type WeekRow } from '@/lib/regulars-rules'
import PushRemindersPrompt from '@/components/ui/PushRemindersPrompt'
import BookedCelebration from '@/components/booking/BookedCelebration'
import InviteShare from '@/components/invites/InviteShare'
import { inviteMessage } from '@/lib/invite-message'
import { CourtTile } from '@/components/booking/BookingTicket'
import PayButton from '@/components/ui/PayButton'
import PastHistory from '@/components/booking/PastHistory'
import { buildPastHistory, type PastOwn, type PastShare } from '@/lib/past-history'
import { useBackCloses } from '@/lib/use-back-closes'
import { usePlace } from '@/lib/use-place'
// Only fetched when someone taps Change booking.
const ChangeBooking = dynamic(() => import('@/components/booking/ChangeBooking'), { ssr: false })

interface BookingWithCourt {
  id: string
  court_id: string
  date: string
  start_time: string
  end_time: string
  status: string
  price_nzd: number
  duration_minutes: number
  payment_method: string
  stripe_payment_id: string | null
  // Set when this booking is one week of a weekly regular; pay_by is when an unpaid held week is released.
  regular_id?: string | null
  pay_by?: string | null
  created_at?: string
  share_deadline_exempt?: boolean
  courts: { name: string; type: string; is_indoor: boolean } | null
}

interface OutgoingSplit {
  id: string
  booking_id: string
  // Null on an invite seat: a share held open for a friend who has no account
  // yet, until they open the link and take it (see 023_invite_seats.sql).
  user_id: string | null
  invite_token?: string | null
  amount_nzd: number
  status: string
  profiles: { nickname: string | null; full_name: string | null } | null
}

interface SplitRequest {
  id: string
  booking_id: string
  amount_nzd: number
  status: string
  bookings: {
    date: string
    start_time: string
    end_time: string
    created_at?: string
    share_deadline_exempt?: boolean
    courts: { name: string; type: string; venue_slug?: string } | null
  } | null
  profiles: { nickname: string | null; full_name: string | null } | null
}

interface JoinedGame {
  id: string
  amount_nzd: number
  booking_id?: string
  bookings: {
    date: string
    start_time: string
    end_time: string
    duration_minutes: number
    courts: { name: string; type: string; venue_slug: string } | null
    booking_splits?: { user_id: string | null; status: string; profiles: { nickname: string | null; full_name: string | null } | null }[]
  } | null
  profiles: { nickname: string | null; full_name: string | null } | null
}

const AVATAR_COLORS = ['var(--brand-blue)', 'var(--brand-accent)', 'var(--brand-primary)', 'var(--brand-yellow)']

function avatarColor(name: string) {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]
}

function getInitial(name: string) {
  return name.trim().charAt(0).toUpperCase() || '?'
}

const PlayerChip = ({ name, paid }: { name: string; paid: boolean }) => (
  <span className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full text-xs font-medium"
    style={{ background: 'var(--bg-raised)', border: `1px solid ${paid ? 'var(--brand-primary)' : 'var(--border)'}`, color: paid ? 'var(--brand-primary-text)' : 'var(--text-primary)' }}>
    <span className="inline-flex items-center justify-center rounded-full text-[9px] font-bold shrink-0" style={{ width: 18, height: 18, background: avatarColor(name), color: '#fff' }}>
      {getInitial(name)}
    </span>
    {name.split(' ')[0]}{paid ? ' ✓' : ''}
    {!paid && <span style={{ width: 6, height: 6, borderRadius: 999, background: 'var(--brand-yellow)', flexShrink: 0 }} />}
  </span>
)

// Opens the organiser's own WhatsApp with the reminder already written, and
// sends nothing: they pick the recipient and press send themselves.
//
// Deliberately not the WhatsApp Business API, which would let the server
// message a member directly -- that needs a Meta business account, templates
// approved by Meta, a fee per conversation, and every member's phone number
// held with their consent. A wa.me link needs none of those, because it is
// one person messaging another in the app they already use for exactly this.
//
// No number is put in the link even where we hold one: WhatsApp then asks who
// to send to, which keeps phone numbers out of the page's HTML.
const RemindButton = ({ bookingId, name, amount, court, venueName, when }: {
  bookingId: string
  name: string
  amount: string
  court: string
  venueName: string
  when: string
}) => {
  const origin = useOrigin()
  const message = `Hey ${name.split(' ')[0]} — your share for ${court} at ${venueName}, ${when} is ${amount}.\n\nYou can pay it here: ${origin}/mybookings?open=${bookingId}`
  return (
    <a
      href={`https://wa.me/?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={e => e.stopPropagation()}
      title={`Open WhatsApp with a reminder for ${name.split(' ')[0]} — nothing sends until you do`}
      className="inline-flex items-center gap-1.5 text-[11.5px] font-bold px-3 py-1.5 rounded-full whitespace-nowrap shrink-0"
      style={{ background: '#25D36624', border: '1px solid #25D36680', color: '#25D366' }}
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5.1-1.3A10 10 0 1 0 12 2zm5.2 14.1c-.2.6-1.2 1.2-1.7 1.2-.5.1-1 .1-1.6-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1-1.4-1-2.6s.6-1.8.9-2.1c.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.5s.8 1.9.8 2 .1.3 0 .4l-.3.5-.4.4c-.1.1-.3.3-.1.6s.6 1.1 1.4 1.8c1 .9 1.8 1.1 2 1.2s.4.1.6-.1.7-.8.9-1.1.4-.2.6-.1 1.5.7 1.8.8.4.2.5.3 0 .7-.3 1.3z"/></svg>
      Remind
    </a>
  )
}

// A seat the booker gave away free on a court they'd paid for: it never changes anyone's share.
const isFreeSeat = (s: { status: string; amount_nzd: number | string }) => s.status === 'paid' && Number(s.amount_nzd) === 0

function paymentLabel(method: string, stripeId: string | null, notes?: string | null) {
  if (notes?.startsWith('League:')) return { label: 'League match', color: 'var(--brand-primary-text)' }
  if (method === 'card' && stripeId) return { label: 'Paid', color: 'var(--brand-primary-text)' }
  if (method === 'card' && !stripeId) return { label: 'Payment pending', color: 'var(--text-muted)' }
  if (method === 'credits') return { label: 'Paid with credits', color: 'var(--brand-primary-text)' }
  if (method === 'gift') return { label: 'Paid from Padel Wallet', color: 'var(--brand-primary-text)' }
  if (method === 'membership_allowance') return { label: 'Membership', color: 'var(--brand-primary-text)' }
  if (method === 'staff_block') return { label: 'Staff block', color: 'var(--text-muted)' }
  return { label: method, color: 'var(--text-muted)' }
}


function dateParts(dateStr: string) {
  const date = new Date(dateStr + 'T00:00:00')
  return {
    month: new Intl.DateTimeFormat('en-NZ', { month: 'short' }).format(date),
    day: date.getDate(),
    weekday: new Intl.DateTimeFormat('en-NZ', { weekday: 'short' }).format(date),
  }
}

// The blue court tile at the left of every booking: same look as the ticket in Book a court, just smaller.
const MiniCourt = ({ name, muted }: { name: string | null | undefined; muted?: boolean }) => {
  const bare = String(name ?? '').replace(/^court\s*/i, '').trim()
  const short = bare.length > 0 && bare.length <= 3 ? bare : bare.slice(0, 1).toUpperCase() || '?'
  return (
    <div aria-hidden className="shrink-0 flex flex-col items-center justify-center text-white" data-testid="booking-court"
      style={{ width: 52, height: 52, borderRadius: 16, background: muted ? 'linear-gradient(160deg, #3a4150, #2b313c)' : 'linear-gradient(160deg, #2c5fc4, #1d3f8d)' }}>
      <span className="font-black" style={{ fontSize: 8, color: '#cfe0ff' }}>Court</span>
      <span className="font-black leading-none" style={{ fontSize: short.length > 2 ? 15 : 22 }}>{short}</span>
    </div>
  )
}

// Price and status sit in one fixed-width column on every closed row, so the status dots line up down the page.
const STATUS_COL = 92

const TWO_LINE = 'w-full min-h-[54px] rounded-2xl px-2 py-2 text-[13.5px] font-extrabold leading-tight text-center'
const TWO_LINE_SUB = 'block text-[11.5px] font-semibold mt-0.5'
const longDate = (dateStr: string) => { const p = dateParts(dateStr); return `${p.weekday} ${p.day} ${p.month}` }

// Directions and Calendar: the one shared look (components/booking/GameButtons.tsx).
const DirectionsButton = ({ address, full = false }: { address: string; full?: boolean }) => <SharedDirections address={address} full={full} />
const AddToCalendarButton = (p: { booking: { id: string; date: string; start_time: string; end_time: string }; courtLabel: string; venueAddress: string; full?: boolean }) => <SharedCalendar {...p} />

// Closes an opened booking: a round up arrow on the blue ticket, the twin of the down arrow that opened it.
const CloseArrow = ({ onClick, testId, className = '' }: { onClick: () => void; testId: string; className?: string }) => (
  <button type="button" onClick={onClick} data-testid={testId} aria-label="Close" className={`relative shrink-0 grid place-items-center rounded-full before:absolute before:-inset-1.5 before:content-[''] ${className}`}
    style={{ width: 34, height: 34, background: 'rgba(255,255,255,.16)', border: '1px solid rgba(255,255,255,.35)', color: '#ffffff' }}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 15l6-6 6 6"/></svg>
  </button>
)

const BookAgainButton = ({ courtId, durationMinutes }: { courtId: string; durationMinutes: number }) => (
  <Link
    href={`/book?courtId=${courtId}&duration=${durationMinutes}`}
    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg"
    style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)', border: '1px solid var(--brand-primary)' }}
  >
    Book again
  </Link>
)

// "Book again" only ever appeared on a past booking, which lives behind the
// Past tab -- so the one moment a player is most likely to book, having just
// finished a game and having nothing else in the diary, was a dead end
// reading "No upcoming bookings". This is that moment, with their last court
// already in hand.
//
// It deliberately doesn't claim to re-book the same time: the flow can carry
// a court and a duration through, but the date and time still have to be
// picked, and promising otherwise would make the next screen feel broken.
const PlayAgainCard = ({ booking }: { booking: BookingWithCourt }) => {
  const court = booking.courts?.name ?? 'your court'
  const { weekday } = dateParts(booking.date)
  return (
    <div className="rounded-2xl px-5 py-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--brand-primary)' }}>
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-base"
          style={{ background: 'var(--brand-primary-muted)' }}>
          <Glyph name="racket" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[15px]" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display), Manrope, sans-serif', fontWeight: 700 }}>
            Same again?
          </div>
          <div className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            You last played {court} on {weekday} at {fmtClock(booking.start_time)}. Pick a date and we&apos;ll keep the court and the {booking.duration_minutes} minutes.
          </div>
          <Link
            href={`/book?courtId=${booking.court_id}&duration=${booking.duration_minutes}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl mt-3"
            style={{ background: '#d4f53c', color: '#17240a' }}
          >
            Book {court} again
            <span style={{ fontSize: 13 }}>→</span>
          </Link>
        </div>
      </div>
    </div>
  )
}

// Recording a result used to mean going to Record a match and picking all four
// players out of the member list, for a game whose players this booking
// already knows. From here the form arrives with them filled in.
const RecordResultButton = ({ bookingId }: { bookingId: string }) => (
  <Link
    href={`/record-match?bookingId=${bookingId}`}
    className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg"
    style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
  >
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--busy-amber)' }}><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M6 4h12v5a6 6 0 0 1-12 0z"/><path d="M12 15v4M8 21h8"/></svg>
    Record result
  </Link>
)

export type RegularSeries = { id: string; venue_slug: string; start_time: string; duration_minutes: number; start_date: string; weeks: number; clash_dates: string[] | null; status: string }

const fmtWhen = (ms: number, tz: string) =>
  `${new Intl.DateTimeFormat('en-NZ', { timeZone: tz, weekday: 'short' }).format(new Date(ms))} ${clockAt(ms, tz)}`

// "Now" only exists in the browser, so these render nothing until the page has loaded.
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => { setNow(Date.now()) }, [])
  return now
}

// What a friend sees on a share they owe: pay by when, or that it is overdue.
function ShareDeadlineHint({ date, startTime, createdAt, venueSlug }: { date: string; startTime: string; createdAt?: string; venueSlug?: string }) {
  const now = useNow()
  if (now === null || !createdAt) return null
  const tz = timezoneForVenueSlug(venueSlug)
  const startMs = venueInstant(date, `${startTime.slice(0, 5)}:00`, tz).getTime()
  const sched = shareSchedule(startMs, Date.parse(createdAt))
  if (!sched || startMs <= now) return null
  const late = shareStage(sched, now) !== 'before'
  return (
    <div className="text-[11px] font-bold mt-1" data-testid="share-hint" style={{ color: late ? 'var(--brand-crimson)' : 'var(--busy-amber)' }}>
      {late ? 'Overdue. The person who booked has been asked to cover it.' : `Pay by ${fmtWhen(sched.deadline, tz)}, or they will be asked to cover it.`}
    </div>
  )
}

// What the booker sees when friends still owe: the deadline, and a button to
// cover the rest so the court is safe. After the deadline it is the main thing on the row.
function ShareDeadlineBox({ booking, shares }: { booking: BookingWithCourt; shares: OutgoingSplit[] }) {
  const now = useNow()
  const [busy, setBusy] = useState(false)
  const pending = shares.filter(s => s.status === 'pending')
  if (now === null || pending.length === 0) return null
  const slug = (booking.courts as any)?.venue_slug
  const tz = timezoneForVenueSlug(slug)
  const startMs = venueInstant(booking.date, `${booking.start_time.slice(0, 5)}:00`, tz).getTime()
  if (startMs <= now) return null
  const sched = booking.created_at && !booking.share_deadline_exempt ? shareSchedule(startMs, Date.parse(booking.created_at)) : null
  const stage = sched ? shareStage(sched, now) : 'before'
  const currency = currencyForRegion(VENUES.find(v => v.slug === slug)?.region)
  const amount = formatPrice(coverCents(booking.price_nzd, shares.length, pending.length) / 100, currency)
  const cover = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/split-cover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: booking.id }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.url) { toast.error(body.error ?? 'Could not open payment. Please try again.'); return }
      window.location.href = body.url
    } catch {
      toast.error('Could not open payment. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  const urgent = stage !== 'before'
  if (!urgent && sched) return (
    <div className="mt-1 pt-3 flex flex-col gap-2.5" data-testid="share-deadline" style={{ borderTop: '1px solid var(--border)' }}>
      <div className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
        Friends pay by <b style={{ color: 'var(--text-primary)' }}>{fmtWhen(sched.deadline, tz)}</b>. After that you can cover what is left, or the court is released.
      </div>
      <button type="button" onClick={cover} disabled={busy} data-testid="share-cover"
        // A blue outline in both modes, so your own Pay stays the one solid blue button. (Colours live in globals.css.)
        className="w-full rounded-full flex items-center gap-2 text-[15px] font-extrabold whitespace-nowrap disabled:opacity-50"
        style={{ minHeight: 46, padding: '0 5px 0 18px', justifyContent: 'var(--cover-justify)', color: 'var(--cover-fg)', border: '1.5px solid var(--cover-edge)', background: 'var(--cover-bg)' }}>
        {busy ? <span>Opening…</span> : <>
          <span>Cover the rest · {amount}</span>
          <span aria-hidden className="shrink-0 rounded-full flex items-center justify-center" style={{ width: 36, height: 36, background: 'var(--cover-dot-bg)', color: 'var(--cover-dot-fg)' }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0"><path d="M4 12h15M13 6l6 6-6 6"/></svg></span>
        </>}
      </button>
    </div>
  )
  return (
    <div className="rounded-[20px] mt-2.5 p-5 flex flex-wrap items-center justify-between gap-4" data-testid="share-deadline"
      style={{ background: (urgent || !sched) ? 'var(--brand-yellow-muted)' : 'var(--bg-raised)', border: `${(urgent || !sched) ? 1.5 : 1}px solid ${(urgent || !sched) ? 'var(--brand-yellow)' : 'var(--border)'}` }}>
      <div className="min-w-0 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
        {urgent && sched
          ? <><b style={{ color: 'var(--busy-amber)' }}>{pending.length === 1 ? 'A share is' : `${pending.length} shares are`} still unpaid.</b> {stage === 'cover' ? <>Cover {amount} by {fmtWhen(sched.coverUntil, tz)} or</> : <>Cover {amount} now or</>} the court is released and everyone is refunded.</>
          : sched
          ? <>Friends pay by <b style={{ color: 'var(--text-primary)' }}>{fmtWhen(sched.deadline, tz)}</b>. After that you can cover what is left ({amount}), or the court is released.</>
          : <><span className="block text-[17px] sm:text-[18px] font-extrabold" style={{ color: 'var(--open-text)' }}>{pending.length === 1 ? 'A share is' : `${pending.length} shares are`} still unpaid</span><span className="block text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>You can cover {pending.length === 1 ? 'it' : 'them'} for <b style={{ color: 'var(--text-primary)' }}>{amount}</b></span></>}
      </div>
      <div className="w-full"><PayButton amount={amount} onClick={cover} busy={busy} testId="share-cover" /></div>
    </div>
  )
}

// Open Stripe checkout for a booking that is held but not yet paid.
async function startCheckout(b: BookingWithCourt): Promise<void> {
  try {
    const res = await fetch('/api/create-checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId: b.id, courtName: `${b.courts?.name ?? 'Court'} — ${b.courts?.type ?? ''}`, date: formatDate(b.date), time: fmtClockRange(b.start_time, b.end_time) }),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || body.error || !body.url) { toast.error(body.error ?? 'Could not open payment. Please try again.'); return }
    window.location.href = body.url
  } catch {
    toast.error('Could not open payment. Please try again.')
  }
}

const fmtShort = (date: string) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(date + 'T12:00:00Z'))
const fmtPayBy = (iso: string, tz: string) => new Intl.DateTimeFormat('en-NZ', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso))
// Short form for the list chips: "Due Wed" this week, "Due 2 Jan" further out.
const fmtDueShort = (iso: string, tz: string) => 'Due ' + new Intl.DateTimeFormat('en-NZ', Date.parse(iso) - Date.now() < 6 * 864e5 ? { timeZone: tz, weekday: 'short' } : { timeZone: tz, day: 'numeric', month: 'short' }).format(new Date(iso))

// The weekly part of a booking, shown when it is opened: every week of the run as a dated tile, what is still to pay,
// "Keep it going", and the two things a player does with a run: skip a week, or stop. In the list a weekly game is a row
// like any other.
function WeeklyPart({ series: r, bookings, gameId = null, shares, onSkip, prepayOn = false, keepOff = false, keepNow = false }: { series: RegularSeries; /** The booking this is shown in. */ gameId?: string | null; bookings: BookingWithCourt[]; /** Everyone splitting any of their bookings. */ shares: OutgoingSplit[]; onSkip: (bookingId: string) => void; prepayOn?: boolean; /** The club has switched weekly games off. */ keepOff?: boolean; /** Open "Keep it going" straight away: they tapped the alert. */ keepNow?: boolean }) {
  const router = useRouter()
  const [sheet, setSheet] = useState(false)
  const [skipId, setSkipId] = useState<string | null>(null)
  const [stopping, setStopping] = useState(false)
  const [payingAll, setPayingAll] = useState(false)
  const tz = timezoneForVenueSlug(r.venue_slug)
  // Each week keeps the notice it was booked with.
  const clubRule = useRule(r.venue_slug), skipHours = (id: string | null) => bookingRule(bookings.find(b => b.id === id) as any, clubRule).freeHours
  const nowMs = Date.now()
  const rows = weekRows(r, bookings.filter(b => b.regular_id === r.id) as any, tz, nowMs)
  const coming = upcomingWeeks(rows)
  const skippable = coming.filter(w => w.bookingId && (w.kind === 'paid' || w.kind === 'due') && canSkipWeek(w.date, r.start_time, tz, nowMs, skipHours(w.bookingId)))
  const startLabel = r.start_time.slice(0, 5)

  const stop = async () => {
    if (!(await ask({ title: 'Stop these games?', body: 'Weeks you have not paid for yet are let go. Weeks you paid for in advance, a day or more away, are refunded to your card. Other paid weeks stay booked.', action: 'Stop these games', keep: 'Keep them' }))) return
    setStopping(true)
    try {
      const res = await fetch('/api/regulars/stop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(body.error ?? 'Could not stop these games. Please try again.'); return }
      const back = body.refunded > 0 ? ` ${body.refunded === 1 ? '1 week was' : `${body.refunded} weeks were`} refunded to your card.` : ''
      toast.success(body.keptPaid > 0 ? `Stopped. Your ${body.keptPaid === 1 ? 'paid week stays' : 'paid weeks stay'} booked.${back}` : `Stopped.${back}`)
      router.refresh()
    } catch {
      toast.error('Could not stop these games. Please try again.')
    } finally {
      setStopping(false)
    }
  }

  const dueWeeks = coming.filter(w => w.kind === 'due' && w.bookingId)
  const payAll = async () => {
    setPayingAll(true)
    try {
      const res = await fetch('/api/regulars/pay-all', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ regularId: r.id }) })
      const body = await res.json().catch(() => ({}))
      if (res.ok && body.url) { window.location.href = body.url; return }
      toast.error(body.error ?? 'Could not open the payment. Please try again.')
    } catch {
      toast.error('Could not open the payment. Please try again.')
    } finally {
      setPayingAll(false)
    }
  }

  // The first unpaid week is the one to pay next; later unpaid weeks wait their turn.
  const nextDue = dueWeeks[0] ?? null
  const venue = VENUES.find(v => v.slug === r.venue_slug)
  const currency = currencyForRegion(venue?.region)
  // What each week costs them: their own share when friends are splitting it, the same sum the payment page charges. Weeks
  // can cost different amounts, so "Pay all" adds up the real ones.
  const costCents = (id: string | null | undefined) => { const b = bookings.find(x => x.id === id); return b ? weekCents(Number(b.price_nzd) || 0, shares.filter(x => x.booking_id === b.id && !isFreeSeat(x)).length) : 0 }
  const allCents = dueWeeks.reduce((n, w) => n + costCents(w.bookingId), 0)
  // Every week as a dated tile that says what happened or what's left: Played, Not played, To play (paid), To pay (the
  // next one owed) or Later.
  const tile = (w: WeekRow): { word: string; look: 'done' | 'gone' | 'play' | 'pay' | 'later' } =>
    w.kind === 'past' ? (w.bookingId ? { word: 'Played', look: 'done' } : { word: 'Not played', look: 'gone' })
      : w.kind === 'paid' ? { word: 'To play', look: 'play' }
      : w.kind === 'due' ? (w === nextDue ? { word: 'To pay', look: 'pay' } : { word: 'Later', look: 'later' })
      : { word: w.kind === 'taken' ? 'Taken' : 'Skipped', look: 'gone' }
  const TILE: Record<'done' | 'gone' | 'play' | 'pay' | 'later', { box: React.CSSProperties; day: string; word: string }> = {
    done: { box: { border: '1px solid var(--border)' }, day: 'var(--text-primary)', word: 'var(--text-muted)' },
    gone: { box: { border: '1px dashed var(--border)' }, day: 'var(--text-subtle)', word: 'var(--text-subtle)' },
    play: { box: { border: '1px solid #22b06c', background: 'var(--brand-green-muted)' }, day: 'var(--text-primary)', word: 'var(--brand-green)' },
    pay: { box: { border: '1px solid var(--due-chip-edge)', background: 'rgba(242,140,56,.16)' }, day: 'var(--text-primary)', word: 'var(--busy-amber)' },
    later: { box: { border: '1px solid var(--border)' }, day: 'var(--text-primary)', word: 'var(--text-muted)' },
  }
  const dayMonth = (date: string) => fmtShort(date).replace(/^\S+ /, ''), dayWord = (date: string) => fmtShort(date).replace(',', '')
  const payByWord = (iso: string) => fmtDueShort(iso, tz).replace('Due ', 'by ')
  const keep = !keepOff && canKeepGoing(r, tz, nowMs), lastGame = rows.filter(w => w.bookingId).slice(-1)[0]?.date ?? null
  // The ticket above says when this game is to be paid; this line is for a different week that is due first.
  const payLine = nextDue && nextDue.bookingId !== gameId ? `Pay for ${dayWord(nextDue.date)}${nextDue.payBy ? ` ${payByWord(nextDue.payBy)}` : ''} to keep it.` : null
  const endsHere = !!lastGame && lastGame === (bookings.find(b => b.id === gameId)?.date ?? null)

  return (
    <div className="rounded-[18px] p-3.5" id={`run-${r.id}`} data-testid="regular-series" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}>
      <div className="text-[15px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>Every {weekdayPlural(r.start_date).slice(0, -1)}, {fmtClock(startLabel)}</div>
      <div className={`grid grid-cols-4 gap-1.5 mt-3 ${r.weeks > 8 ? 'sm:grid-cols-6' : r.weeks > 4 ? 'sm:grid-cols-8' : ''}`} role="list" data-testid="regular-weeks">
        {rows.map(w => {
          const t = tile(w), l = TILE[t.look]
          return (
            <div key={w.date} role="listitem" className="rounded-[12px] text-center px-0.5 pt-2 pb-1.5" style={l.box} data-testid="regular-week" data-look={t.look}>
              <div className="text-[13.5px] font-extrabold leading-tight whitespace-nowrap" style={{ color: l.day }}>{dayMonth(w.date)}</div>
              <div className="text-[11.5px] font-bold mt-0.5 leading-tight whitespace-nowrap" style={{ color: l.word }} data-testid="week-status">
                {t.look === 'done' && <svg aria-hidden width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="inline-block mr-0.5 -mt-0.5"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>}{t.word}
              </div>
            </div>
          )
        })}
      </div>
      {payLine && <p className="text-[13.5px] mt-3 leading-snug" style={{ color: 'var(--text-muted)' }} data-testid="regular-next">{payLine}</p>}
      {prepayOn && dueWeeks.length > 1 && (
        <button type="button" onClick={payAll} disabled={payingAll} data-testid="pay-all-due"
          className="w-full rounded-[13px] mt-3 px-2 text-[14px] font-extrabold whitespace-nowrap disabled:opacity-50" style={{ minHeight: 46, color: 'var(--text-primary)', border: '1px solid var(--border)', background: 'var(--bg-surface)' }}>
          {payingAll ? 'Opening…' : `Pay all ${dueWeeks.length}${allCents > 0 ? ` · ${formatPrice(allCents / 100, currency)}` : ''}`}
        </button>
      )}
      {keep && lastGame && <KeepGoing run={r} lastGame={lastGame} endsHere={endsHere} over={!coming.some(w => w.bookingId)} currency={currency} startOpen={keepNow} />}
      {coming.some(w => w.bookingId) && (
        <div className="flex gap-2 mt-3" data-testid="regular-more">
          <button type="button" {...whyNot(skippable.length === 0 && 'No coming weeks can be skipped right now', () => setSheet(true))} className="flex-1 rounded-[13px] px-2 text-[13.5px] font-extrabold" style={{ minHeight: 46, background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>Skip a week</button>
          <button type="button" onClick={stop} disabled={stopping} className="flex-1 rounded-[13px] px-2 text-[13.5px] font-extrabold disabled:opacity-40" style={{ minHeight: 46, background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>{stopping ? 'Stopping…' : 'Stop these games'}</button>
        </div>
      )}
      {sheet && (
        <Sheet title="Skip a week" sub="The court goes back on sale and anyone waiting for it is told. You keep your other weeks." onClose={() => { setSheet(false); setSkipId(null) }} cancelText="Keep all" testId="skip-week"
          action={skippable.find(w => w.bookingId === skipId) ? `Skip ${fmtShort(skippable.find(w => w.bookingId === skipId)!.date)}` : 'Skip a week'} disabled={!skipId} why={!skipId && 'Pick the week to skip first'}
          onAction={() => { const id = skipId!; setSheet(false); setSkipId(null); onSkip(id) }}>
          <div role="radiogroup" aria-label="Which week" className="rounded-[18px] px-3.5 mt-4" style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }}>
            {skippable.map((w, k) => {
              const on = w.bookingId === skipId
              return (
                <button key={w.date} type="button" role="radio" aria-checked={on} data-kind={w.kind} data-testid="skip-week-row" onClick={() => setSkipId(w.bookingId!)} className="flex items-center justify-between gap-3 w-full text-left py-3" style={{ borderTop: k ? '1px solid var(--border)' : 'none', minHeight: 58 }}>
                  <span><span className="block text-[14.5px] font-extrabold mb-0.5" style={{ color: 'var(--text-primary)' }}>{fmtShort(w.date)}</span><StatusDot kind={w.kind === 'paid' ? 'paid' : 'none'} text={w.kind === 'paid' ? 'Paid' : 'Not paid yet'} /></span>
                  <span aria-hidden className="shrink-0 rounded-full" style={{ width: 22, height: 22, border: on ? '7px solid var(--lime)' : '2px solid var(--text-subtle)' }} />
                </button>
              )
            })}
          </div>
          <p className="text-[12px] mt-3 leading-relaxed" style={{ color: 'var(--text-muted)' }}>You can skip a week up to {hoursWord(skipHours(skipId ?? skippable[0]?.bookingId ?? null))} before it starts, the same as cancelling. A week you have already paid for is refunded.</p>
        </Sheet>
      )}
    </div>
  )
}

export type WaitingFor = { id: string; venue_slug: string; date: string; start_time: string; duration_minutes: number; status: string }

// Full times the player asked to be told about. "Notified" ones lead with a
// book-it button: a court has opened and nobody is holding it.
function WaitingCard({ waits }: { waits: WaitingFor[] }) {
  const router = useRouter()
  const [stopping, setStopping] = useState<string | null>(null)
  const [hidden, setHidden] = useState<string[]>([])
  const rows = waits.filter(w => !hidden.includes(w.id))
  if (rows.length === 0) return null
  const stop = async (id: string) => {
    setStopping(id)
    try {
      const res = await fetch('/api/waitlist/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
      if (!res.ok) { toast.error('Could not stop waiting. Please try again.'); return }
      setHidden(h => [...h, id])
      toast.success('You are no longer waiting for that time.')
      router.refresh()
    } catch {
      toast.error('Could not stop waiting. Please try again.')
    } finally {
      setStopping(null)
    }
  }
  const clubName = (slug: string) => VENUES.find(v => v.slug === slug)?.name ?? slug
  return (
    <div className="mt-4" data-testid="waiting-card">
      <div className="text-[12.5px] font-bold mb-2" style={{ color: 'var(--text-subtle)' }}><Glyph name="bell" /> Waiting for</div>
      <div className="space-y-4">
        {rows.map(w => {
          const [h, m] = w.start_time.slice(0, 5).split(':').map(Number)
          const end = h * 60 + m + w.duration_minutes
          const endLabel = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`
          const opened = w.status === 'notified'
          return (
            <div key={w.id} className="rounded-2xl p-3.5 flex items-center gap-3" style={{ background: 'var(--bg-surface)', border: `1px ${opened ? 'solid' : 'dashed'} ${opened ? 'var(--brand-primary)' : 'var(--border)'}` }}>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{clubName(w.venue_slug)}</div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {formatDate(w.date)}, {fmtClockRange(w.start_time, endLabel)} · {opened ? 'A court opened. Book it now.' : 'We will tell you if it opens'}
                </div>
              </div>
              {opened && <Link href={dayLink(w.venue_slug, w.date, w.duration_minutes)} className="rounded-full px-3 text-xs font-bold flex items-center" style={{ minHeight: 40, background: '#d4f53c', color: '#17240a' }}>Book</Link>}
              <button onClick={() => stop(w.id)} disabled={stopping === w.id} className="rounded-full px-3 text-xs font-bold" style={{ minHeight: 40, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                {stopping === w.id ? 'Stopping…' : 'Stop'}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MyBookingsListInner({
  bookings,
  profile,
  splitRequests = [],
  pastUnpaid = [],
  pastRefunded = [],
  outgoingSplits = [],
  joinedGames = [],
  currentUserId,
  venueSettings = {},
  waits = [],
  regulars = [],
  keepOffAt = [],
  sharesOn = false,
  prepayOn = false,
  plan = null,
  openGone = null,
  hire = {},
  walletOn = false,
  walletCents = 0,
}: {
  /** Padel Wallet (083): whether it's there, and what's in it at their home club. */
  walletOn?: boolean
  walletCents?: number
  /** Racket and ball hire per game (078): what can be added, and what you've got. */
  hire?: Record<string, HireView>
  /** The game a link pointed at, if it has since been cancelled (?open=<id>). */
  openGone?: { date: string; time: string; court: string; status: string } | null
  bookings: BookingWithCourt[]
  profile: Profile
  splitRequests?: SplitRequest[]
  // Unpaid shares on games that are already over: nothing is owed on them, so they only show in Past.
  pastUnpaid?: SplitRequest[]
  // Shares the player paid on a game that was then cancelled: the money went back to their card.
  pastRefunded?: SplitRequest[]
  outgoingSplits?: OutgoingSplit[]
  joinedGames?: JoinedGame[]
  currentUserId?: string
  // Supplied by the server page: whether receipts point at Stripe's test or
  // live dashboard depends on which secret key the deployment holds, and that
  // key must never reach the browser.
  // Each club's opening hours, for rescheduling.
  venueSettings?: VenueSettingsMap
  // Times the player is waiting on (full times they asked to be told about).
  waits?: WaitingFor[]
  // The player's active weekly regulars.
  regulars?: RegularSeries[]
  // Clubs that have switched weekly games off: runs there can't be added to.
  keepOffAt?: string[]
  // Whether unpaid shares have a deadline (the share-deadline database change has been run).
  sharesOn?: boolean
  prepayOn?: boolean
  // The member's plan at their home club, from the server page.
  plan?: { name: string; windowDays: number } | null
}) {
  const router = useRouter()
  const rules = useContext(RulesCtx)
  const searchParams = useSearchParams()
  // Stripe sends the booker back here with ?payment=success. That is the one
  // moment a reminder is obviously worth having, so the permission ask leans
  // on it rather than waiting to be found in the navbar.
  const justPaid = searchParams?.get('payment') === 'success' || searchParams?.get('split') === 'paid'
  const changePaid = searchParams?.get('change') === 'done'
  useEffect(() => {
    if (!changePaid) return
    // The booking moves a moment after the payment, so look again before saying where it is.
    toast.success('Paid. Moving your booking now.', { id: 'change-done', duration: 6000 })
    router.replace('/mybookings'); const t = setTimeout(() => router.refresh(), 1500)
    return () => clearTimeout(t)
  }, [changePaid]) // eslint-disable-line react-hooks/exhaustive-deps
  const noReceipt = searchParams?.get('receipt') === 'none'
  useEffect(() => { if (noReceipt) { toast('That receipt isn\u2019t ready. Yours was emailed to you when you paid.', { id: 'no-receipt', duration: 6000 }); router.replace('/mybookings') } }, [noReceipt]) // eslint-disable-line react-hooks/exhaustive-deps
  const hirePaid = searchParams?.get('hire') === 'paid'
  const joinedPaid = searchParams?.get('joined') === '1'
  useEffect(() => { if (joinedPaid) toast.success("You're in! Your spot is paid for.", { id: 'fc-joined', duration: 5000 }) }, [joinedPaid])
  useEffect(() => { if (hirePaid) toast.success('Gear paid for. It will be waiting at the desk.', { id: 'hire-paid' }) }, [hirePaid])
  const [hireSkipped, setHireSkipped] = useState(false)
  // A link to one game (an email's Pay button, a notification): ?open=<booking id> lands on that game, its share lit
  // and the booking opened; ?open=owed lands on the first share still to pay.
  const openParam = searchParams?.get('open') ?? null
  // Home's Change button: ?open=<id>&change=start goes straight to picking a new court and time.
  const changeParam = searchParams?.get('change') === 'start'
  // Back from a page opened inside a booking (its chat): that booking opens again, where it was on the screen.
  // (Read on the first draw, so a link's own ?open= game doesn't open as well.)
  const [again] = useState(() => { const n = typeof window === 'undefined' ? null : readNote(); return n && { ...n, param: openParam } })
  useEffect(() => { if (!again) return; clearNote(); return holdAt(`booking-${again.id}`, again.top) }, [again])
  const opensOn = (id: string) => (again && again.param === openParam ? again.id === id : openParam === id)
  const keepPlace = (e: React.MouseEvent) => {
    const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null, card = a?.closest<HTMLElement>('[id^="booking-"]')
    if (!a || !card || a.target === '_blank' || a.hasAttribute('download') || e.metaKey || e.ctrlKey || e.shiftKey) return
    const own = !!card.querySelector('[data-testid=booking-open]')
    if (own || card.querySelector('[data-testid=joined-close]')) noteOpen({ id: card.id.slice('booking-'.length), top: card.getBoundingClientRect().top }, own)
  }
  useEffect(() => {
    if (!openParam || again?.param === openParam) return
    const t = setTimeout(() => {
      const el = openParam === 'owed'
        ? document.querySelector('[data-share-row]')
        : document.getElementById(`share-${openParam}`) ?? document.getElementById(`booking-${openParam}`)
      // An opened booking is taller than a phone, so it lands on its top (the date and time), not its middle.
      if (el) el.scrollIntoView({ block: el.id.startsWith('booking-') ? 'start' : 'center', behavior: 'smooth' })
      else if (openGone) { /* the card at the top says it */ }
      else if (openParam === 'owed') toast.success('Nothing to pay right now. You\u2019re all square.')
      else if (searchParams?.get('back') === '1') { /* Back from the chat of a game that's over: just the list */ }
      else toast('That game isn\u2019t in your upcoming bookings any more.')
    }, 250)
    return () => clearTimeout(t)
  }, [openParam, openGone]) // eslint-disable-line react-hooks/exhaustive-deps
  // The "Keep your Wednesdays?" alert (?keep=<run id>) lands on that run with its four dates open, or says why it can't.
  const keepParam = searchParams?.get('keep') ?? null, keepFrom = searchParams?.get('from') ?? null
  useEffect(() => {
    if (!keepParam) return
    const run = regulars.find(x => x.id === keepParam)
    const t = setTimeout(() => {
      document.getElementById(`run-${keepParam}`)?.scrollIntoView({ block: 'center' })
      if (run && keepFrom && nextRunDates(run)[0] > keepFrom) toast('You\u2019ve already added those games.')
      else if (!run) toast('Those weekly games have finished.')
    }, 250)
    return () => clearTimeout(t)
  }, [keepParam]) // eslint-disable-line react-hooks/exhaustive-deps
  const [cancelling, setCancelling] = useState<string | null>(null)
  const [payingSplit, setPayingSplit] = useState<string | null>(null)
  const [showHistory, setShowHistory] = usePlace('past', false)

  // The member's plan at their home club (name and how many days ahead they can book).
  const legacy = MEMBERSHIP_CONFIG[profile?.membership_tier ?? 'casual'] ?? MEMBERSHIP_CONFIG['casual']
  const mem = { name: plan?.name ?? legacy.name ?? tierLabel(profile?.membership_tier), bookingWindowDays: BOOK_AHEAD_DAYS - 1 }
  const now = new Date()
  // Booking times are the club's wall clock. "Has it ended" and "what is today" are worked out in the club's
  // time zone, not the viewer's, so the server (UTC) and the player's phone always agree and the page does not
  // flip between "This week" and "Next week" while it loads.
  const homeSlug: string | null = (profile as any)?.home_venue_slug ?? null
  const homeCurrency = currencyForRegion(VENUES.find(v => v.slug === homeSlug)?.region)
  const hasEnded = (date: string, endTime: string, venueSlug?: string | null) =>
    venueInstant(date, String(endTime), timezoneForVenueSlug(venueSlug ?? homeSlug)).getTime() <= now.getTime()
  const upcoming = bookings.filter(b => b.status !== 'cancelled' && !hasEnded(b.date, b.end_time, (b.courts as any)?.venue_slug))
  // One rule line under the list, when these bookings all share a rule.
  const footerRules = Array.from(new Set(upcoming.map(b => JSON.stringify(bookingRule(b as any, rules[(b.courts as any)?.venue_slug ?? ''] ?? DEFAULT_RULE))))).map(x => JSON.parse(x) as CancellationRule)
  const footerRule = footerRules.length > 0 && footerRules.every(x => x.freeHours === footerRules[0].freeHours && x.after === footerRules[0].after) ? footerRules[0] : footerRules.length === 0 ? DEFAULT_RULE : null
  // Weekly games: each is a row of its own; the run's details open inside it.
  const runGames = (id: string) => upcoming.filter(b => b.regular_id === id).sort((x, y) => x.date.localeCompare(y.date))
  const lastOfRun = (b: BookingWithCourt) => { const r = regulars.find(x => x.id === b.regular_id); return !!r && r.weeks > 1 && runGames(r.id).slice(-1)[0]?.id === b.id }
  const weekly = (r: RegularSeries, gameId: string | null) => <WeeklyPart key={r.id} series={r} gameId={gameId} bookings={bookings} shares={outgoingSplits} onSkip={handleCancel} prepayOn={prepayOn} keepOff={keepOffAt.includes(r.venue_slug)} keepNow={r.id === keepParam && (gameId === null || gameId === keepRow)} />
  const keepRow = keepParam ? runGames(keepParam)[0]?.id ?? null : null
  // Every game played, but the slot after them can still be kept for a few days: no row to open, so it has its own card.
  const keepAlone = regulars.filter(r => runGames(r.id).length === 0 && !keepOffAt.includes(r.venue_slug) && canKeepGoing(r, timezoneForVenueSlug(r.venue_slug), Date.now()))
  const past = bookings.filter(b => b.status === 'cancelled' || hasEnded(b.date, b.end_time, (b.courts as any)?.venue_slug))
  const upcomingJoined = joinedGames.filter(j => j.bookings && !hasEnded(j.bookings.date, j.bookings.end_time, (j.bookings as any).courts?.venue_slug))
  const pastJoined = joinedGames.filter(j => j.bookings && hasEnded(j.bookings.date, j.bookings.end_time, (j.bookings as any).courts?.venue_slug))
  const nameOf = (p: { nickname: string | null; full_name: string | null } | null) => p?.nickname ?? p?.full_name ?? null
  const pastOwn: PastOwn[] = past.map(b => ({ id: b.id, date: b.date, startTime: b.start_time, court: b.courts?.name ?? 'Court', venueSlug: (b.courts as any)?.venue_slug ?? null, status: b.status, price: Number(b.price_nzd) || 0, method: b.payment_method, stripeId: b.stripe_payment_id, refundCents: (b as any).refund_cents ?? null, refundKind: (b as any).refund_kind ?? null }))
  const pastJoinedPaid: PastShare[] = pastJoined.map(j => ({ id: j.id, date: j.bookings!.date, startTime: j.bookings!.start_time, court: j.bookings!.courts?.name ?? 'Court', venueSlug: j.bookings!.courts?.venue_slug ?? null, amount: Number(j.amount_nzd) || 0, from: nameOf(j.profiles) }))
  const pastUnpaidShares: PastShare[] = pastUnpaid.filter(s => s.bookings?.date).map(s => ({ id: s.id, date: s.bookings!.date, startTime: s.bookings!.start_time, court: s.bookings!.courts?.name ?? 'Court', venueSlug: s.bookings!.courts?.venue_slug ?? null, amount: Number(s.amount_nzd) || 0, from: nameOf(s.profiles) }))
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: timezoneForVenueSlug(homeSlug) }).format(now)
  const pastRefundedShares: PastShare[] = pastRefunded.filter(s => s.bookings?.date).map(s => ({ id: s.id, date: s.bookings!.date, startTime: s.bookings!.start_time, court: s.bookings!.courts?.name ?? 'Court', venueSlug: s.bookings!.courts?.venue_slug ?? null, amount: Number(s.amount_nzd) || 0, from: nameOf(s.profiles) }))
  const pastCount = buildPastHistory({ own: pastOwn, joinedPaid: pastJoinedPaid, unpaid: pastUnpaidShares, refunded: pastRefundedShares, year: todayStr.slice(0, 4) }).reduce((t, m) => t + m.items.length, 0)
  const hasUpcoming = upcoming.length > 0 || upcomingJoined.length > 0
  // Every day with a game on it, for the month beside the list. A cancelled booking was never a game.
  const gameDays = [...upcoming, ...past.filter(b => b.status !== 'cancelled')].map(b => b.date).concat([...upcomingJoined, ...pastJoined].map(j => j.bookings!.date))
  // A tap on one of those days: a game still to come is shown in the list and lit up for a moment; a past one is under Past.
  const goToDay = (day: string) => {
    const b = upcoming.find(x => x.date === day)?.id ?? upcomingJoined.find(x => x.bookings!.date === day)?.booking_id
    setShowHistory(!b)
    setTimeout(() => {
      const el = b ? document.getElementById(`booking-${b}`) : document.querySelector('[data-testid=mine-tabs]')
      el?.scrollIntoView({ block: b ? 'center' : 'start', behavior: 'smooth' })
      if (b && el) { el.classList.add('lit-game'); setTimeout(() => el.classList.remove('lit-game'), 1800) }
    }, 60)
  }
  // "You're booked!" after paying for a booking: the booking just made is the newest upcoming one.
  const paidBooking = searchParams?.get('payment') === 'success'
    ? [...upcoming].sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))[0] ?? null
    : null
  const celebrate = searchParams?.get('payment') === 'success' && !!paidBooking
  // The most recent game actually played, for the "Same again?" card. A
  // cancelled booking was never a game, so it isn't a court to offer back.
  const lastPlayed = past
    .filter(b => b.status !== 'cancelled')
    .sort((a, b) => (b.date + b.start_time).localeCompare(a.date + a.start_time))[0] ?? null

  const [cancelAsk, setCancelAsk] = useState<{ body: string; club: string; resolve: (to: MoneyTo | null) => void } | null>(null)
  const [cancelTo, setCancelTo] = useState<MoneyTo>('wallet')
  const handleCancel = async (id: string) => {
    const booking = bookings.find(b => b.id === id)
    if (!booking) return
    // The court's clock, the same way the server works it out. Using the
    // browser's zone instead was right for a member sitting in the venue's
    // country and wrong for one who isn't -- and either way it was a second
    // opinion, which is how this dialog came to promise 50% on bookings the
    // server then refunded in full.
    const hoursUntil = hoursUntilBooking(
      booking.date,
      booking.start_time,
      (booking.courts as any)?.venue_slug,
    )
    const giftOnly = (booking as any).payment_method === 'gift'
    const giftUsed = Number((booking as any).gift_cents) || 0
    const isPaid = !!(booking as any).stripe_payment_id || giftOnly
    const currency = currencyForRegion(VENUES.find(v => v.slug === (booking.courts as any)?.venue_slug)?.region)
    // Quote 50% of what this member paid, not 50% of the court fee -- on a
    // split booking they were only ever charged their own share of it.
    const bookingSplits = outgoingSplits.filter(s => s.booking_id === booking.id && !isFreeSeat(s))
    const yourShare = bookerShareCents(booking.price_nzd, bookingSplits.length + 1) / 100
    // Everyone else on the booking is refunded in full whatever the notice,
    // so say so -- cancelling is a lot easier to face when you know you
    // aren't leaving your mates out of pocket.
    const othersNote = bookingSplits.some(s => s.status === 'paid')
      ? '\n\nEveryone else on this booking is refunded in full.'
      : ''
    const rule = bookingRule(booking as any, rules[(booking.courts as any)?.venue_slug] ?? DEFAULT_RULE)
    const outcome = cancelOutcome(hoursUntil, rule)
    const giftNote = giftUsed > 0 && !giftOnly ? (outcome === 'full' ? ' The wallet credit you used comes back too.' : outcome === 'half' ? ' Half the wallet credit you used comes back too.' : '') : ''
    const policy = (!isPaid
      ? 'No payment has been charged yet, so it is simply cancelled, with no charge or credit.'
      : giftOnly
      ? (outcome === 'full' ? 'It is more than ' + hoursWord(rule.freeHours) + ' away, so it all goes back in your Padel Wallet.'
        : outcome === 'half' ? 'It is less than ' + hoursWord(rule.freeHours) + ' away, so half of it (' + formatPrice(giftUsed / 200, currency) + ') goes back in your Padel Wallet.'
        : 'It is less than ' + hoursWord(rule.freeHours) + ' away, so the club keeps the credit you used and nothing comes back.')
      : outcome === 'full'
      ? 'It is more than ' + hoursWord(rule.freeHours) + ' away, so you get ' + (walletOn ? 'all of it back.' : 'a full refund to your card within 5 to 10 business days.')
      : outcome === 'half'
      ? 'It is less than ' + hoursWord(rule.freeHours) + ' away, so half comes back (' + formatPrice(yourShare * 0.5, currency) + ') as credit in your Padel Wallet.'
      : 'It is less than ' + hoursWord(rule.freeHours) + ' away, so the club keeps the payment and nothing comes back.') + giftNote + othersNote
    // It all comes back and some of it was paid by card: they say where it goes. Otherwise a plain "are you sure".
    let moneyTo: MoneyTo = 'card'
    if (walletOn && outcome === 'full' && (booking as any).stripe_payment_id) {
      const picked = await new Promise<MoneyTo | null>(resolve => setCancelAsk({ body: policy, club: VENUES.find(v => v.slug === (booking.courts as any)?.venue_slug)?.name ?? 'the club', resolve }))
      setCancelAsk(null)
      if (!picked) return
      moneyTo = picked
    } else if (!(await ask({ title: 'Cancel this booking?', body: policy, action: 'Cancel booking', keep: 'Keep it' }))) return
    setCancelling(id)
    const res = await fetch('/api/cancel-booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId: id, moneyTo }),
    })
    const data = await res.json()
    if (!res.ok) {
      toast.error(data.error ?? 'Could not cancel — please try again.')
    } else {
      const receiptUrl = (booking as any).stripe_payment_id ? receiptLink(id) : null
      const giftBack = Number(data.giftBackCents) || 0
      const othersRefunded = data.splitsRefunded > 0
        ? ` Your other ${data.splitsRefunded === 1 ? 'player has' : 'players have'} been refunded in full.`
        : ''
      const message = data.refundFailed
        ? 'Booking cancelled, but your refund could not be processed automatically — please contact support so we can sort it out.'
        : !data.isPaid
        ? 'Booking cancelled.' + othersRefunded
        : giftOnly
        ? (giftBack > 0 ? 'Booking cancelled. ' + formatPrice(giftBack / 100, currency) + ' is back in your Padel Wallet.' : "Booking cancelled. Under the club's cancellation rule the credit was kept.") + othersRefunded
        : !isFree(data.hoursUntil, rule)
        ? (data.creditAmount > 0 ? 'Booking cancelled. ' + formatPrice(data.creditAmount, currency) + ' is in your Padel Wallet.' : "Booking cancelled. Under the club's cancellation rule the payment was kept.") + othersRefunded
        : data.walletCents > 0
        ? 'Booking cancelled. ' + formatPrice((data.walletCents + giftBack) / 100, currency) + ' is in your Padel Wallet.' + othersRefunded
        : 'Booking cancelled. Full refund will appear on your card in 5-10 business days.' + othersRefunded
      if (data.refundFailed) {
        toast.error(message, { duration: 8000 })
        router.refresh()
        setCancelling(null)
        return
      }
      toast.success(
        receiptUrl ? (
          <span>
            {message}{' '}
            <a href={receiptUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', fontWeight: 600 }}>
              View receipt
            </a>
          </span>
        ) : message,
        { duration: receiptUrl ? 8000 : 4000 }
      )
      router.refresh()
    }
    setCancelling(null)
  }

  return (
    <div>
      {cancelAsk && (
        <Sheet title="Cancel this booking?" onClose={() => cancelAsk.resolve(null)} cancelText="Keep it" action="Cancel booking" onAction={() => cancelAsk.resolve(cancelTo)} testId="cancel-money">
          <p className="text-[14px] mt-3 leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-muted)' }}>{cancelAsk.body}</p>
          <MoneyBack to={cancelTo} onPick={setCancelTo} club={cancelAsk.club} />
        </Sheet>
      )}
      {openGone && (
        <div className="rounded-2xl p-4 mb-6" data-testid="open-gone" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
          <div className="text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>This game was cancelled</div>
          <div className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>{openGone.court} · {formatDate(openGone.date)} · {fmtClock(openGone.time)}. There&apos;s nothing to pay. If you&apos;d already paid a share, it has gone back to your card.</div>
        </div>
      )}
      {splitRequests.length > 0 && (
        <div className="rounded-2xl p-4 mb-6" style={{ background: 'var(--brand-crimson-muted)', border: '1px solid var(--brand-crimson)' }}>
          <div className="text-sm font-extrabold mb-3" style={{ color: 'var(--brand-crimson)' }}>Outstanding split requests</div>
          <div className="space-y-4">
            {splitRequests.map((s, si) => {
              const lit = openParam === s.booking_id || (openParam === 'owed' && si === 0)
              const who = s.profiles?.nickname ?? s.profiles?.full_name ?? 'Someone'
              const court = s.bookings?.courts?.name ?? 'a court'
              const date = s.bookings?.date ? formatDate(s.bookings.date) : ''
              const time = s.bookings?.start_time ? fmtClock(s.bookings.start_time) : ''
              // A share is a slice of the court fee, which is already in the
              // venue's own currency -- and pay-split charges it in that
              // currency. Formatting as NZD showed a South African "$37.00"
              // for a charge Stripe puts through as R37.00.
              const splitCurrency = currencyForRegion(
                VENUES.find(v => v.slug === s.bookings?.courts?.venue_slug)?.region,
              )
              return (
                <div key={s.id} id={`share-${s.booking_id}`} data-share-row data-lit={lit ? 'yes' : undefined} className="flex flex-col gap-3 scroll-mt-24 rounded-xl"
                  style={lit ? { boxShadow: '0 0 0 3px var(--lime), 0 0 0 9px rgba(212,245,60,.18)', padding: 10, margin: -10 } : undefined}>
                  <div>
                    <div className="text-sm font-medium" style={{ color: 'var(--brand-crimson)' }}>You owe {who} {formatPrice(s.amount_nzd, splitCurrency)}</div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{court} · {date} · {time}</div>
                    {sharesOn && !s.bookings?.share_deadline_exempt && s.bookings?.date && s.bookings.start_time && <ShareDeadlineHint date={s.bookings.date} startTime={s.bookings.start_time} createdAt={s.bookings.created_at} venueSlug={s.bookings.courts?.venue_slug} />}
                  </div>
                  <PayButton testId="share-pay" amount={formatPrice(s.amount_nzd, splitCurrency)} busy={payingSplit === s.id}
                    onClick={async () => {
                      setPayingSplit(s.id)
                      const court = s.bookings?.courts?.name ?? 'Court'
                      const date = s.bookings?.date ?? ''
                      const time = s.bookings?.start_time ? fmtClock(s.bookings.start_time) : ''
                      const invitedByName = s.profiles?.nickname ?? s.profiles?.full_name ?? 'Someone'
                      const res = await fetch('/api/pay-split', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ splitId: s.id, courtName: court, date, time, invitedByName }),
                      })
                      const { url, error } = await res.json()
                      if (error) { toast.error(error); setPayingSplit(null); return }
                      window.location.href = url
                    }} />
                </div>
              )
            })}
          </div>
        </div>
      )}

      {celebrate && paidBooking && (() => {
        const venueSlug = (paidBooking.courts as any)?.venue_slug
        const currency = currencyForRegion(VENUES.find(v => v.slug === venueSlug)?.region)
        const splits = outgoingSplits.filter(x => x.booking_id === paidBooking.id && !isFreeSeat(x))
        const share = bookerShareCents(paidBooking.price_nzd, splits.length + 1) / 100
        return (
          <BookedCelebration firstName={String(profile?.full_name ?? '').split(' ')[0]} onDone={() => router.replace('/mybookings')}
            shareText={(origin: string) => {
              // When, where, what it costs, then one link. An open spot gets its own join link (each person who taps it takes
              // the next one); otherwise the game link, which opens My bookings to pay or chat.
              const open = outgoingSplits.filter(x => x.booking_id === paidBooking.id && x.invite_token && !x.user_id && !isFreeSeat(x))
              const each = formatPrice(share, currency)
              return inviteMessage({ bold: true, when: `${formatDate(paidBooking.date)} at ${fmtClock(paidBooking.start_time)}`, court: paidBooking.courts?.name ?? 'Court', venueName: VENUES.find(v => v.slug === venueSlug)?.name ?? 'the club',
                ...(open.length ? { kind: 'spots', left: open.length, each, link: `${origin}/join/${open[0].invite_token}` } : { kind: 'game', share: splits.length > 0 ? each : undefined, link: `${origin}/g/${paidBooking.id}` }) })
            }}
            ticket={{ courtName: paidBooking.courts?.name ?? 'Court', dateLabel: formatDate(paidBooking.date), time: fmtClock(paidBooking.start_time), endTime: fmtUntil(paidBooking.start_time, paidBooking.end_time),
              lengthLabel: durationLabel(paidBooking.duration_minutes), venueName: VENUES.find(v => v.slug === venueSlug)?.name ?? '', you: profile?.full_name ?? 'You', price: formatPrice(share, currency) }} />
        )
      })()}
      {celebrate && paidBooking && hire[paidBooking.id]?.offer && !hireSkipped && (
        <div className="mb-5 max-w-[560px] mx-auto"><HireCard bookingId={paidBooking.id} offer={hire[paidBooking.id].offer!} highlight onSkip={() => setHireSkipped(true)} /></div>
      )}

      {/* A quiet line for the two things worth knowing up top: credit to spend, and a paid plan. */}
      {(walletCents > 0 || (mem.name && !/casual/i.test(String(mem.name)))) && (
        <div className="flex flex-wrap gap-2 mb-4 lg:hidden" data-testid="my-summary">
          {walletCents > 0 && <Link href="/wallet" className="text-xs font-extrabold rounded-full px-3 inline-flex items-center gap-1.5" style={{ minHeight: 32, background: 'rgba(212,245,60,.14)', color: 'var(--lime-text)' }} data-testid="wallet-chip"><WalletIcon size={14} />{formatPrice(walletCents / 100, homeCurrency)} in your wallet</Link>}
          {mem.name && !/casual/i.test(String(mem.name)) && <span className="text-xs font-extrabold rounded-full px-3 py-1.5" style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}>{mem.name} member</span>}
        </div>
      )}

      {hasUpcoming && justPaid && <PushRemindersPrompt highlight />}

      <SidePanelLayout anchor="[data-testid=mine-tabs]" panel={<>
        <div className="hidden lg:block rounded-[24px] p-5" data-testid="my-account" style={{ background: HERO_BG, color: '#fff', boxShadow: 'var(--shadow-float)' }}>
          <div className="flex justify-between gap-4">
            <div><div className="text-[12.5px] font-black" style={{ color: '#cfe0ff' }}>Your wallet</div><div className="text-[32px] font-black leading-none mt-2">{formatPrice(walletCents / 100, homeCurrency)}</div></div>
            <div className="text-right"><div className="text-[12.5px] font-black" style={{ color: '#cfe0ff' }}>Your plan</div><div className="text-[20px] font-black leading-none mt-3.5">{!mem.name || /casual/i.test(String(mem.name)) ? 'Casual' : String(mem.name)}</div></div>
          </div>
          <div className="flex gap-2.5 mt-4">
            {[['/wallet', 'Open wallet'], ['/membership', 'See the plans']].map(([href, t]) => <Link key={href} href={href} className="flex-1 rounded-[14px] inline-flex items-center justify-center text-[13.5px] font-black" style={{ minHeight: 44, background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.34)', color: '#fff' }}>{t}</Link>)}
          </div>
        </div>
        {gameDays.length > 0 && <MonthOfGames days={gameDays} today={todayStr} onPick={goToDay} />}
      </>}>
      {/* One tab bar that actually switches. "Upcoming" used to appear twice
          on this screen: as the heading of a list that never hid, and again
          on a pill below it that only revealed past bookings — so tapping
          "Upcoming" did nothing visible. */}
      <div className="flex gap-2 mb-5" data-testid="mine-tabs">
        {([[false, 'Coming up', upcoming.length + upcomingJoined.length], [true, 'Past', pastCount]] as const).map(([past, name, n]) => (
          <button key={name} type="button" onClick={() => setShowHistory(past)} aria-pressed={showHistory === past} className="rounded-full px-3.5 md:px-4 text-[13.5px] font-extrabold whitespace-nowrap" style={{ minHeight: 42, ...(showHistory === past ? LIME_PICKED : { background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border)' }) }}>{name} {n}</button>
        ))}
        <ChatsPill />
      </div>

      {!showHistory && keepAlone.length > 0 && <div className="mb-5 space-y-3">{keepAlone.map(r => weekly(r, null))}</div>}

      {!showHistory && (
        !hasUpcoming ? (
          lastPlayed ? (
            <PlayAgainCard booking={lastPlayed} />
          ) : (
            <div className="rounded-2xl text-center py-8 text-sm" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
              No upcoming bookings — <Link href="/book" style={{ color: 'var(--brand-primary-text)' }}>book a court</Link>
            </div>
          )
        ) : (
          /* Courts you booked and games you joined, in one list. From the
             member's side they're the same thing — somewhere to be this week
             — and keeping them apart meant checking two places to see what
             was on. The row's own badge says which is which. */
          <div className="space-y-5" data-testid="upcoming-list" onClickCapture={keepPlace}>
            {(() => {
              const today = new Intl.DateTimeFormat('en-CA', { timeZone: timezoneForVenueSlug(homeSlug) }).format(now)
              const items = [
                ...upcoming.map((b, i) => ({ key: b.id, date: b.date, time: b.start_time, node: (
                  <div key={b.id} id={`booking-${b.id}`} className="scroll-mt-24"><BookingRow booking={b} hire={hire[b.id]} isNext={i === 0} startOpen={opensOn(b.id) || b.id === keepRow} cameBack={again?.id === b.id} startChange={changeParam && openParam === b.id} run={regulars.find(r => r.id === b.regular_id)} lastOfRun={lastOfRun(b)} weekly={(() => { const r = regulars.find(x => x.id === b.regular_id); return r ? weekly(r, b.id) : null })()} collapsible onCancel={() => handleCancel(b.id)} cancelling={cancelling === b.id} splits={outgoingSplits.filter(s => s.booking_id === b.id)} bookingWindowDays={mem.bookingWindowDays} venueSettings={venueSettings} sharesOn={sharesOn} /></div>
                ) })),
                ...upcomingJoined.map(j => ({ key: j.id, date: j.bookings!.date, time: j.bookings!.start_time, node: <div key={j.id} id={`booking-${j.booking_id}`} className="scroll-mt-24"><JoinedGameRow game={j} currentUserId={currentUserId} hire={hire[(j as any).booking_id]} startOpen={opensOn((j as any).booking_id)} /></div> })),
              ].sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time))
              return (['This week', 'Next week', 'Later'] as const).map(g => {
                const rows = items.filter(it => weekGroup(it.date, today) === g)
                return rows.length === 0 ? null : (
                  <section key={g} data-testid="week-group">
                    <h3 className="text-[17px] font-bold mb-2.5 px-0.5" style={{ letterSpacing: '-0.01em', color: 'var(--text-primary)', border: 0, padding: 0 }}>{g}</h3>
                    <div className="space-y-4">{rows.map(r => r.node)}</div>
                  </section>
                )
              })
            })()}
          </div>
        )
      )}

      {!showHistory && waits.length > 0 && <WaitingCard waits={waits} />}

      {hasUpcoming && !justPaid && !showHistory && <div className="mt-5"><PushRemindersPrompt highlight={false} /></div>}

      {showHistory && <PastHistory own={pastOwn} joinedPaid={pastJoinedPaid} unpaid={pastUnpaidShares} refunded={pastRefundedShares} year={todayStr.slice(0, 4)} />}

      </SidePanelLayout>

      {/* The line that matters stays visible; the rest opens on demand. */}
      <details className="mt-6 text-xs text-center" style={{ color: 'var(--text-muted)' }}>
        <summary className="cursor-pointer select-none" style={{ listStyle: 'none' }}>
          {footerRule ? policySummary(footerRule) : 'Each booking keeps the cancellation rule it was made under'} · <span style={{ color: 'var(--brand-primary-text)', fontWeight: 600 }}>Full policy</span>
        </summary>
        <div className="mt-2 pt-2 leading-relaxed mx-auto max-w-md" style={{ borderTop: '1px solid var(--border)' }}>
          {footerRule ? policyDetail(footerRule) : 'The rule for each booking is shown when you cancel or change it. Everyone else on a split booking is refunded in full, whatever the notice.'}
        </div>
      </details>
    </div>
  )
}

function BookingRow({ booking: saved, onCancel, cancelling, past, isNext, collapsible, startOpen = false, cameBack = false, startChange = false, splits = [], bookingWindowDays = 14, venueSettings = {}, sharesOn = false, hire, run, lastOfRun = false, weekly = null }: { /** The weekly run this game is part of, if it's still going. */ run?: RegularSeries; lastOfRun?: boolean; /** The run's details, for when it's opened. */ weekly?: React.ReactNode; hire?: HireView; sharesOn?: boolean; startOpen?: boolean; /** Opened again by Back, from its chat. */ cameBack?: boolean; startChange?: boolean; booking: BookingWithCourt; onCancel?: () => void; cancelling?: boolean; past?: boolean; isNext?: boolean; collapsible?: boolean; splits?: OutgoingSplit[]; bookingWindowDays?: number; venueSettings?: VenueSettingsMap }) {
  const router = useRouter()
  // Just moved: the card says where the game is now straight away, until the page has caught up.
  const spotOf = (x: BookingWithCourt) => `${x.date} ${x.start_time} ${x.court_id}`
  const [moved, setMoved] = useState<{ was: string; to: Partial<BookingWithCourt> } | null>(null)
  const b = moved && moved.was === spotOf(saved) ? { ...saved, ...moved.to } : saved
  // The court's clock, matching the server -- otherwise the Change
  // button offers itself on bookings the API will refuse, or hides on ones
  // it would allow.
  const bookingDateTime = venueInstant(
    b.date,
    b.start_time,
    timezoneForVenueSlug((b.courts as any)?.venue_slug),
  )
  const now = new Date()
  const hoursUntil = (bookingDateTime.getTime() - now.getTime()) / (1000 * 60 * 60)
  const canCancel = !past && b.status === 'confirmed' && bookingDateTime > now
  const rule = bookingRule(b as any, useRule((b.courts as any)?.venue_slug))
  const canReschedule = canCancel && isFree(hoursUntil, rule)
  const tooLate = `It\u2019s too late to move this game. Changes close ${hoursWord(rule.freeHours)} before it starts.`
  const isLateCancel = !isFree(hoursUntil, rule)
  const isPaid = !!b.stripe_payment_id
  // What cancelling gives back, in a few words (the pop-up says it in full). Paid from the Padel Wallet: it goes back there.
  const byWallet = b.payment_method === 'gift'
  const cancelLine = !isPaid && !byWallet ? 'no charge' : !isLateCancel ? (byWallet ? 'back in your wallet' : 'full refund') : rule.after === 'half' ? 'half back in wallet' : 'no refund'
  const payment = paymentLabel(b.payment_method, b.stripe_payment_id, (b as any).notes)
  const venue = VENUES.find(v => v.slug === (b.courts as any)?.venue_slug)
  const [showReschedule, setShowReschedule] = useState(false), [changeUp, setChangeUp] = useState(false)
  // Every booking starts closed, one line each. Tap one to open it. (A booking with a spot waiting for a
  // friend used to open itself on the share buttons; that left some open and some closed on arrival.)
  const [expanded, setExpanded] = useState(false)
  // The phone's Back closes an opened booking first (it doesn't leave My bookings).
  useBackCloses(expanded, () => setExpanded(false), cameBack)
  // A link to this booking (?open=<id>) opens it once the page is up (after the Back helper's own first run).
  useEffect(() => { if (startOpen) setExpanded(true) }, [startOpen])
  // Tapped Change on Home: straight to the courts and times, or say why it can't be moved. Asked once, so a refresh doesn't ask again.
  useEffect(() => {
    if (!startChange) return
    window.history.replaceState(window.history.state, '', `/mybookings?open=${b.id}`)
    if (canReschedule) setShowReschedule(true)
    else if (canCancel) toast(tooLate, { id: 'change-late', duration: 6000 })
  }, [startChange]) // eslint-disable-line react-hooks/exhaustive-deps
  // Opened: its free times are fetched now, so Change booking comes up complete.
  useEffect(() => {
    if (!expanded || showReschedule || !canReschedule || !venue) return
    void import('@/components/booking/ChangeBooking'); getTimesReady(b.id, nearDays(venueClock(venue.slug, Date.now()).date, b.date, bookingWindowDays))
  }, [expanded, showReschedule, canReschedule, b.id, b.date, b.start_time]) // eslint-disable-line react-hooks/exhaustive-deps
  const [addingGear, setAddingGear] = useState(false)
  const muted = !isNext && !past
  const [paying, setPaying] = useState(false)
  const payNow = async () => { setPaying(true); try { await startCheckout(b) } finally { setPaying(false) } }

  // price_nzd is the whole court fee, but a booking with splits only ever
  // charged the booker their own share of it -- see create-checkout, which
  // divides by the split rows + 1 for the booker. Showing the court fee with
  // "Paid" under it read as "you paid $120" when $30 left the account.
  //
  // Rounded in cents the same way create-checkout works out the charge, so
  // this figure always matches the Stripe receipt the link goes to.
  const shareSplits = splits.filter(s => !isFreeSeat(s))
  const shareCount = shareSplits.length + 1
  // A share held open for a friend who hasn't joined yet still counts in the
  // split above -- the court fee is divided by every row -- but it has no name
  // to show and no payment to chase, so it is kept apart from the people.
  const members = splits.filter(s => s.user_id)
  const openSeats = past ? [] : splits.filter(s => !s.user_id && s.invite_token && (s.status === 'pending' || isFreeSeat(s)))
  const yourShare = shareSplits.length > 0
    ? bookerShareCents(b.price_nzd, shareCount) / 100
    : null
  const bookingCurrency = currencyForRegion(venue?.region)

  // Every upcoming booking used to be a full card with Directions, Add to
  // calendar, Change and Cancel on it, so three bookings filled the
  // screen with four copies of the same four buttons. The next game stays
  // open, because that is the one people come here to check; the rest are a
  // line each until you ask for more.
  if (collapsible && !expanded) {
    const unpaidCount = splits.filter(s => s.status !== 'paid').length
    const needsPay = !b.stripe_payment_id && b.payment_method !== 'gift' && !!b.pay_by
    const unfinished = !past && paymentUnfinished(b)
    const bareCourt = String(b.courts?.name ?? '').replace(/^court\s*/i, '').trim()
    const namedCourt = !(bareCourt.length > 0 && bareCourt.length <= 3)
    // One chip says the thing worth knowing: you still have to pay, friends still owe you, or it is paid. That it's
    // weekly is a quiet line of its own under it, so it never hides whether the game is paid.
    const chip = unfinished ? { text: 'Not paid yet', kind: 'owe' }
      : needsPay ? { text: splits.length > 0 ? 'Pay share' : fmtDueShort(b.pay_by as string, timezoneForVenueSlug((b.courts as any)?.venue_slug)), kind: 'owe' }
      : unpaidCount > 0 ? { text: `${unpaidCount} to pay`, kind: 'owe' }
      : b.stripe_payment_id || b.payment_method === 'gift' ? { text: 'Paid', kind: 'paid' } : null
    // Today's game is lit white (the same today as the Board), and says so.
    const isToday = new Intl.DateTimeFormat('en-CA', { timeZone: timezoneForVenueSlug((b.courts as any)?.venue_slug) }).format(new Date()) === b.date
    return (
      <button
        onClick={() => setExpanded(true)}
        data-testid="booking-row" data-today={isToday ? 'true' : undefined}
        className="w-full flex items-center gap-2 sm:gap-3 rounded-[20px] p-3 sm:p-4 text-left transition-colors"
        style={isToday ? { background: 'var(--today-grad)', border: '1px solid var(--today-edge)' } : { background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        <MiniCourt name={b.courts?.name} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            {isToday
              ? <span data-testid="booking-today" className="inline-block text-[11.5px] font-extrabold rounded-lg px-2 py-0.5" style={{ background: 'var(--today-block-bg)', color: 'var(--today-block-fg)' }}>Today</span>
              : <span className="block text-[12px] font-extrabold" style={{ color: 'var(--text-muted)' }}>{longDate(b.date)}</span>}
            {chatOpenFor(b, past) && <ChatUnread bookingId={b.id} />}
          </span>
          <span className="block text-[19px] font-black leading-tight whitespace-nowrap" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>{fmtClock(b.start_time)}</span>
          <span className="block text-[11.5px] truncate" style={{ color: 'var(--text-muted)' }}>
            {[String(b.courts?.type ?? '').startsWith('Lesson with') ? b.courts?.type : null, namedCourt ? b.courts?.name : null, venue ? shortClub(venue.name) : null, durationLabel(b.duration_minutes)].filter(Boolean).join(' · ')}{splits.length > 0 && <span className="hidden sm:inline"> · split</span>}
          </span>
          {splits.length > 0 && <span className="block sm:hidden text-[11.5px]" style={{ color: 'var(--text-muted)' }}>Split</span>}
        </span>
        <span className="shrink-0 flex flex-col items-start gap-1.5" style={{ width: STATUS_COL }} data-testid="booking-status-col">
          <span className="text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>{formatPrice(yourShare ?? b.price_nzd, bookingCurrency)}</span>
          {chip && <StatusDot kind={chip.kind as DotKind} text={chip.text} testId="booking-chip" />}
          {run && <span className="text-[11.5px] sm:text-[12.5px] font-bold leading-tight whitespace-nowrap" style={{ color: 'var(--text-muted)' }} data-testid="booking-weekly">{lastOfRun ? 'Weekly, last one' : 'Weekly'}</span>}
        </span>
        <span aria-hidden className="shrink-0 grid place-items-center rounded-full" data-testid="booking-open-arrow" style={{ width: 30, height: 30, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
        </span>
      </button>
    )
  }

  const changeSheet = showReschedule && venue ? (
    <ChangeBooking bookingId={b.id} venueName={venue.name} currency={currencyForRegion(venue.region)} today={venueClock(venue.slug, Date.now()).date} startDate={b.date} windowDays={bookingWindowDays}
      onReady={() => setChangeUp(true)} onClose={() => { setShowReschedule(false); setChangeUp(false) }} onChanged={to => { setChangeUp(false);  setMoved({ was: spotOf(saved), to: { date: to.date, start_time: `${to.start}:00`, end_time: `${to.end}:00`, court_id: to.court.id, courts: { ...(saved.courts as any), name: to.court.name, type: to.court.type } } }); setShowReschedule(false); router.refresh() }} />
  ) : null

  // An opened booking is a set of tiles: the ticket across the top, then where, what you pay, the friends, sharing,
  // and the two things you can change. (Past bookings keep the plain card below.)
  if (collapsible && expanded) {
    const unpaidShares = splits.filter(s => s.status !== 'paid')
    const paidShares = splits.length - unpaidShares.length
    const tile = 'rounded-[18px] p-3.5 flex flex-col gap-2'
    const tileStyle = { background: 'var(--bg-raised)', border: '1px solid var(--border)' } as const
    const label = { fontSize: 12, color: 'var(--text-subtle)' } as const
    return (
      <div className="rounded-[20px] p-3 sm:p-4" data-testid="booking-open" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
        <div className="grid grid-cols-2 gap-2">
          {/* Everything about the game on the ticket: when, where, what you pay and whether it's paid. */}
          <div className="relative col-span-2 rounded-[18px] p-4 flex flex-wrap sm:flex-nowrap items-start gap-x-3.5 gap-y-2.5" data-testid="booking-ticket" style={{ background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', color: '#ffffff' }}>
            <CourtTile name={b.courts?.name ?? ''} size={66} />
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-extrabold pr-11 sm:pr-0" style={{ color: '#cfe0ff' }}>
                {isNext && 'Up next · '}{longDate(b.date)}{b.regular_id ? ' · Weekly' : ''}
              </div>
              <div className="font-black leading-none whitespace-nowrap mt-1" style={{ fontSize: 36, letterSpacing: '-0.03em' }}>{fmtClock(b.start_time)}</div>
              <div className="text-[13px] font-bold mt-1" style={{ color: '#cfe0ff' }}>until {fmtClock(b.end_time)} · {durationLabel(b.duration_minutes)}{b.courts?.type ? (/^Lesson with/.test(b.courts.type) ? <span className="block">{b.courts.type}</span> : <span className="hidden sm:inline whitespace-nowrap"> · {b.courts.type}</span>) : ''}</div>
              {venue && <div className="text-[13px] font-bold mt-0.5 truncate" style={{ color: '#ffffff' }} data-testid="booking-where"><span className="inline-flex items-center gap-1.5 max-w-full"><PinIcon size={13} /><span className="truncate">{venue.name}</span></span></div>}
            </div>
            <CloseArrow onClick={() => setExpanded(false)} testId="booking-close" className="max-sm:!absolute max-sm:right-4 max-sm:top-4 sm:order-last sm:self-center" />
            <div className="basis-full sm:basis-auto shrink-0 flex flex-wrap sm:flex-col items-center sm:items-end gap-x-2.5 gap-y-1 sm:text-right pl-20 sm:pl-0">
              <div className="price-figure leading-none" style={{ fontSize: 28 }} data-testid="booking-price">{formatPrice(yourShare ?? b.price_nzd, bookingCurrency)}</div>
              {b.stripe_payment_id || b.payment_method === 'gift'
                ? <span style={{ ['--text-primary' as any]: '#ffffff' }}><StatusDot kind="paid" text="Paid" testId="ticket-status" /></span>
                : !past && b.status === 'confirmed' && b.pay_by
                  ? <span style={{ ['--text-primary' as any]: '#ffffff' }}><StatusDot kind="owe" text={`Pay by ${fmtPayBy(b.pay_by, timezoneForVenueSlug((b.courts as any)?.venue_slug))}`} testId="ticket-status" /></span>
                  : !past && paymentUnfinished(b)
                    ? <span style={{ ['--text-primary' as any]: '#ffffff' }}><StatusDot kind="owe" text="Not paid yet" testId="ticket-status" /></span>
                    : <span className="text-[11px] font-bold" style={{ color: '#cfe0ff' }}>{payment.label}</span>}
              {b.stripe_payment_id && <a href={receiptLink(b.id)} target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold underline" style={{ color: '#cfe0ff' }}>Receipt</a>}
              {yourShare !== null && <div className="basis-full sm:basis-auto text-[11px] font-bold" style={{ color: '#cfe0ff' }} data-testid="booking-your-share">Your share of the {formatPrice(b.price_nzd, bookingCurrency)} court</div>}
            </div>
          </div>

          {!past && paymentUnfinished(b) && (() => {
            const hold = holdLeft(b, Date.now())
            const until = hold ? new Intl.DateTimeFormat('en-NZ', { timeZone: timezoneForVenueSlug((b.courts as any)?.venue_slug), hour: 'numeric', minute: '2-digit' }).format(new Date(hold.untilMs)).replace(/\s/g, ' ').toLowerCase() : null
            return (
              <div className={`col-span-2 ${tile}`} style={{ ...tileStyle, borderColor: 'rgba(212,245,60,.45)' }} data-testid="booking-unfinished">
                <div className="text-[14.5px] font-black" style={{ color: 'var(--text-primary)' }}>Your payment didn&apos;t finish</div>
                <div className="text-[12.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {hold && hold.minutes > 0
                    ? <>The court is held for you until <b style={{ color: 'var(--text-primary)' }}>{until}</b> ({hold.minutes} min).</>
                    : <>Pay now to keep the court: it&apos;s about to be released.</>}
                  {splits.length > 0 ? ' Your friends are asked to pay once you\u2019ve paid.' : ''}
                </div>
                <button type="button" onClick={payNow} disabled={paying} data-testid="booking-finish-pay"
                  className="w-full rounded-full text-[14.5px] font-extrabold disabled:opacity-60" style={{ minHeight: 48, background: '#d4f53c', color: '#17240a' }}>
                  {paying ? 'Opening payment…' : `Finish paying · ${formatPrice(yourShare ?? b.price_nzd, bookingCurrency)}`}
                </button>
              </div>
            )
          })()}
          {!past && weekly && <div className="col-span-2">{weekly}</div>}
          {!past && hire && hire.got.rackets + hire.got.balls > 0 && <div className="col-span-2"><PickupLine gear={gearLine(hire.got)} /></div>}
          {!past && hire?.offer && (addingGear
            ? <div className="col-span-2"><HireCard bookingId={b.id} offer={hire.offer} title={hire.got.rackets + hire.got.balls > 0 ? 'Add more gear' : 'Need gear for this game?'} onSkip={() => setAddingGear(false)} /></div>
            : <button type="button" onClick={() => setAddingGear(true)} className="col-span-2 w-full min-h-[44px] rounded-xl text-[13px] font-extrabold inline-flex items-center justify-center gap-2" data-testid="booking-add-gear"
                style={{ background: 'transparent', border: '1.5px dashed var(--border-strong, var(--border))', color: 'var(--text-primary)' }}>
                <RacketIcon size={16} />{hire.got.rackets + hire.got.balls > 0 ? 'Add more gear' : 'Hire a racket or balls'}
              </button>)}
          <GameBar testId="booking-bar" chat={chatOpenFor(b, past) && <ChatButton bookingId={b.id} bar testId="booking-chat" />}
            address={venue?.address} calendar={venue ? { booking: b, courtLabel: `${b.courts?.name} — ${b.courts?.type}`, venueAddress: venue.address } : undefined} />
          {/* The two things that change the booking, each with what it costs under it. Too late to change: the button stays in
              its place, greyed, and says why, so Cancel never sits off to one side. */}
          {canCancel && (
            <div className="col-span-2 grid grid-cols-2 gap-2" data-testid="booking-actions">
              <button type="button" {...whyNot(!canReschedule && tooLate, () => setShowReschedule(true))} aria-busy={showReschedule && !changeUp} className={TWO_LINE} data-testid="booking-reschedule"
                style={{ border: `1.5px solid ${canReschedule ? 'var(--brand-primary)' : 'var(--border)'}`, color: canReschedule ? 'var(--brand-primary-text)' : 'var(--text-muted)' }}>
                Change booking<small className={TWO_LINE_SUB} style={{ color: 'var(--text-muted)' }}>{showReschedule && !changeUp ? 'opening…' : canReschedule ? 'pay any difference' : `closed ${hoursWord(rule.freeHours)} before`}</small></button>
              <button type="button" onClick={onCancel} disabled={cancelling} className={`${TWO_LINE} disabled:opacity-60`} data-testid="booking-cancel" style={{ border: '1.5px solid var(--brand-accent)', color: 'var(--brand-accent)' }}>
                {cancelling ? 'Cancelling…' : 'Cancel booking'}<small className={TWO_LINE_SUB} style={{ color: 'var(--text-muted)' }}>{cancelLine}</small></button>
            </div>
          )}

          {!past && b.status === 'confirmed' && !b.stripe_payment_id && b.pay_by && (
            <div className="col-span-2"><PayButton amount={formatPrice(yourShare ?? b.price_nzd, bookingCurrency)} onClick={payNow} busy={paying} testId="booking-pay" /></div>
          )}

          {splits.length > 0 && (
            <div className={`col-span-2 ${tile}`} style={tileStyle}>
              <div className="flex items-center justify-between gap-2">
                <div className="font-extrabold" style={label}>Friends</div>
                <div className="text-[12.5px] font-extrabold" style={{ color: unpaidShares.length > 0 ? 'var(--text-muted)' : 'var(--go-text)' }}>
                  {unpaidShares.length > 0 ? `${unpaidShares.length} of ${splits.length} still to pay` : 'All paid'}
                </div>
              </div>
              <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--border)' }} aria-hidden>
                <div className="h-full rounded-full" style={{ width: `${Math.round((paidShares / splits.length) * 100)}%`, background: 'linear-gradient(90deg, #1f9a5f, #34D399)' }} />
              </div>
              {members.length > 0 && (
                <div className="flex flex-col gap-2" data-testid="split-friends">
                  {members.map(sp => {
                    const name = sp.profiles?.nickname ?? sp.profiles?.full_name ?? 'Player'
                    const paid = sp.status === 'paid'
                    return (
                      <span key={sp.id} className="flex items-center justify-between gap-2 w-full" data-testid="split-friend">
                        <PlayerChip name={name} paid={paid} />
                        {!paid && !paymentUnfinished(b) && (
                          <RemindButton bookingId={b.id} name={name} amount={formatPrice(yourShare ?? b.price_nzd, bookingCurrency)} court={b.courts?.name ?? 'the court'} venueName={venue?.name ?? 'the club'} when={`${formatDate(b.date)} at ${fmtClock(b.start_time)}`} />
                        )}
                      </span>
                    )
                  })}
                </div>
              )}
              {sharesOn && b.status === 'confirmed' && !paymentUnfinished(b) && <div className="[&>*]:!mt-0"><ShareDeadlineBox booking={b} shares={splits} /></div>}
            </div>
          )}

          {/* First come, first serve: one link for the group, however many spots are open; the first to pay take them. */}
          {openSeats.filter(x => !isFreeSeat(x)).length > 0 && (
            <div className={`col-span-2 ${tile}`} style={tileStyle} data-testid="fcfs-tile">
              <div className="flex items-center justify-between gap-2">
                <div className="font-extrabold inline-flex items-center gap-1.5" style={label}><BallIcon size={13} />First come, first serve</div>
                <StatusDot kind="owe" text={spotsLeftLine(openSeats.filter(x => !isFreeSeat(x)).length)} testId="fcfs-left" />
              </div>
              <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Share the link with your group. The first to pay get the spots, and you&apos;ll get a buzz as each one does.</div>
              <InviteShare
                token={openSeats.find(x => !isFreeSeat(x))!.invite_token as string}
                court={b.courts?.name ?? 'the court'}
                venueName={venue?.name ?? 'the club'}
                when={`${formatDate(b.date)} at ${fmtClock(b.start_time)}`}
                amount={formatPrice(friendShareCents(b.price_nzd, shareCount) / 100, bookingCurrency)}
                spotsLeft={openSeats.filter(x => !isFreeSeat(x)).length}
              />
            </div>
          )}
          {openSeats.filter(x => isFreeSeat(x)).length > 0 && (
            <div className={`col-span-2 ${tile}`} style={tileStyle}>
              {openSeats.filter(x => isFreeSeat(x)).map((seat, i, free) => (
                <div key={seat.id} className="flex flex-col gap-2">
                  <div className="font-extrabold" style={label}>
                    {free.length > 1 ? `Spot ${i + 1} is waiting for a friend` : 'A spot is waiting for a friend'}
                    <span className="normal-case font-medium" style={{ letterSpacing: 0 }}> · send them the link</span>
                  </div>
                  <InviteShare
                    token={seat.invite_token as string}
                    court={b.courts?.name ?? 'the court'}
                    venueName={venue?.name ?? 'the club'}
                    when={`${formatDate(b.date)} at ${fmtClock(b.start_time)}`}
                    amount={formatPrice(bookerShareCents(b.price_nzd, shareCount) / 100, bookingCurrency)}
                    free={isFreeSeat(seat)}
                  />
                </div>
              ))}
            </div>
          )}

        </div>
        {changeSheet}
      </div>
    )
  }

  return (
    <div className="rounded-[20px] p-5" style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--border)',
      boxShadow: isNext ? '0 0 0 1px var(--ring-primary), 0 30px 70px -20px var(--ring-primary)' : 'var(--shadow-float)',
      opacity: muted ? 0.72 : 1,
    }}>
      {isNext && (
        <div className="flex items-center gap-1.5 text-xs font-semibold mb-2.5" style={{ color: 'var(--brand-primary-text)' }}>
          <span style={{ width: 5, height: 5, borderRadius: 999, background: 'var(--brand-primary)' }} />
          Up next
        </div>
      )}
      {collapsible && expanded && (
        <div className="flex justify-end mb-2.5">
          <button onClick={() => setExpanded(false)} className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-extrabold"
            style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 15l6-6 6 6"/></svg>
            Close
          </button>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
        <div className="flex items-start gap-3 min-w-0 sm:flex-1">
          <MiniCourt name={b.courts?.name} muted={muted} />
          <div className="min-w-0">
            <div className="text-[12px] font-extrabold" style={{ color: 'var(--text-muted)' }}>{longDate(b.date)}</div>
            <div className="text-[15px]" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display), Manrope, sans-serif', fontWeight: 500 }}>
              {b.courts?.name} — {b.courts?.type}
              {b.regular_id && <span className="ml-2 align-middle text-[10px] font-extrabold rounded-full px-2 py-0.5" style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}>Weekly</span>}
            </div>
            {venue && (
              <div className={muted ? 'text-xs font-semibold mt-0.5 flex items-center gap-1.5' : 'text-xs font-bold mt-0.5 flex items-center gap-1.5'} style={{ color: muted ? 'var(--text-muted)' : 'var(--brand-primary-text)' }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                {venue.name}
              </div>
            )}
            <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {fmtClockRange(b.start_time, b.end_time)} · {durationLabel(b.duration_minutes)}
            </div>
          </div>
        </div>
        <div className="sm:ml-auto text-right shrink-0 flex flex-col items-end gap-1.5">
          <div className="text-[30px] leading-none price-figure" style={{ color: muted ? 'var(--text-muted)' : 'var(--text-primary)'}}>{formatPrice(yourShare ?? b.price_nzd, bookingCurrency)}</div>
          {yourShare !== null && (
            <div className="text-[10px] font-bold rounded-full px-2 py-0.5 whitespace-nowrap"
              style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)', border: '1px solid var(--brand-primary)' }}>
              Split {shareCount} ways · {formatPrice(b.price_nzd, bookingCurrency)} court
            </div>
          )}
          <div className="text-[11.5px] font-bold" style={{ color: !muted && b.status === 'confirmed' ? 'var(--brand-primary-text)' : 'var(--text-muted)' }}>{b.status}</div>
          {b.stripe_payment_id ? (
            <a href={receiptLink(b.id)} target="_blank" rel="noopener noreferrer"
              className="text-[10px] font-medium -mt-1" style={{ color: payment.color, textDecoration: 'underline' }}>
              {payment.label} · Receipt
            </a>
          ) : (
            <div className="text-[10px] font-medium -mt-1" style={{ color: payment.color }}>{payment.label}</div>
          )}
          {/* A held week of a regular: say when it must be paid by, and let them pay now. */}
          {!past && b.status === 'confirmed' && !b.stripe_payment_id && b.pay_by && (
            <>
              <div className="text-[10px] font-bold" style={{ color: 'var(--busy-amber)' }}>Pay by {fmtPayBy(b.pay_by, timezoneForVenueSlug((b.courts as any)?.venue_slug))}</div>
            </>
          )}
        </div>
      </div>
      {!past && b.status === 'confirmed' && !b.stripe_payment_id && b.pay_by && (
        <div className="mt-3"><PayButton amount={formatPrice(yourShare ?? b.price_nzd, bookingCurrency)} onClick={payNow} busy={paying} testId="booking-pay" /></div>
      )}
      {!past && sharesOn && b.status === 'confirmed' && <ShareDeadlineBox booking={b} shares={splits} />}
      {!past && venue && (
        <div className="flex flex-wrap gap-1.5 mt-2.5 pt-2.5" style={{ borderTop: '1px solid var(--border)' }}>
          {chatOpenFor(b, past) && <ChatButton bookingId={b.id} />}
          <DirectionsButton address={venue.address} />
          <AddToCalendarButton booking={b} courtLabel={`${b.courts?.name} — ${b.courts?.type}`} venueAddress={venue.address} />
        </div>
      )}
      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 pt-2.5 mt-2.5" style={{ borderTop: '1px solid var(--border)' }}>
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {splits.length > 0 && (
            <>
              {/* "Has Jonesy paid me back yet" is the real question behind a
                  split booking, and a chip's colour alone was answering it too
                  quietly. Unpaid shares are now counted in words. */}
              <span className="text-xs font-medium" style={{ color: 'var(--text-subtle)' }}>
                {!past && splits.some(s => s.status !== 'paid')
                  ? `${splits.filter(s => s.status !== 'paid').length} of ${splits.length} still to pay`
                  : 'With'}
              </span>
              {members.map(s => {
              const name = s.profiles?.nickname ?? s.profiles?.full_name ?? 'Player'
              const paid = s.status === 'paid'
              return (
                <span key={s.id} className="flex items-center justify-between gap-1.5 sm:inline-flex sm:justify-start">
                  <PlayerChip name={name} paid={paid} />
                  {!paid && !past && (
                    <RemindButton
                      bookingId={b.id}
                      name={name}
                      amount={formatPrice(yourShare ?? b.price_nzd, bookingCurrency)}
                      court={b.courts?.name ?? 'the court'}
                      venueName={venue?.name ?? 'the club'}
                      when={`${formatDate(b.date)} at ${fmtClock(b.start_time)}`}
                    />
                  )}
                </span>
              )
            })}
            </>
          )}
        </div>
        <div className="grid grid-cols-2 [&>*:last-child:nth-child(odd)]:col-span-2 gap-2 sm:flex sm:items-start sm:ml-auto [&>*:only-child]:col-span-2 sm:[&>*:only-child]:col-span-1">
          {past && b.status !== 'cancelled' && <RecordResultButton bookingId={b.id} />}
          {past && b.status !== 'cancelled' && <BookAgainButton courtId={b.court_id} durationMinutes={b.duration_minutes} />}
          {past && b.stripe_payment_id && (
            <a href={receiptLink(b.id)} target="_blank" rel="noopener noreferrer"
              className="btn btn-sm" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
              Receipt
            </a>
          )}
          {canReschedule && (
            <div className="flex flex-col items-center gap-1 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setShowReschedule(true)}
                className="btn btn-sm w-full sm:w-auto justify-center"
                style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)', border: '1px solid var(--brand-primary)', fontWeight: 600 }}
              >
                Change booking
              </button>
              <span className="text-xs text-center" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Any price difference</span>
            </div>
          )}
          {canCancel && (
            <div className="flex flex-col items-center gap-1 w-full sm:w-auto">
              <button className="btn btn-danger btn-sm w-full sm:w-auto justify-center" onClick={onCancel} disabled={cancelling}>
                {cancelling ? '…' : 'Cancel'}
              </button>
              <span className="text-xs text-center" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{!isPaid ? 'No charge' : isLateCancel ? (rule.after === 'half' ? 'Half as credit' : 'No refund') : 'Full refund'}</span>
            </div>
          )}
        </div>
      </div>
      {openSeats.length > 0 && (
        <div className="mt-2.5 pt-2.5 space-y-3" style={{ borderTop: '1px solid var(--border)' }}>
          {openSeats.map((seat, i) => (
            <div key={seat.id}>
              <div className="text-xs font-medium mb-2" style={{ color: 'var(--text-muted)' }}>
                {openSeats.length > 1 ? `Spot ${i + 1} is waiting for a friend` : 'A spot is waiting for a friend'}
                <span style={{ color: 'var(--text-subtle)' }}> · send them the link</span>
              </div>
              <InviteShare
                token={seat.invite_token as string}
                court={b.courts?.name ?? 'the court'}
                venueName={venue?.name ?? 'the club'}
                when={`${formatDate(b.date)} at ${fmtClock(b.start_time)}`}
                amount={formatPrice(bookerShareCents(b.price_nzd, shareCount) / 100, bookingCurrency)}
                free={isFreeSeat(seat)}
              />
            </div>
          ))}
        </div>
      )}
      {changeSheet}
    </div>
  )
}


function JoinedGameRow({ game: j, currentUserId, hire, startOpen = false }: { game: JoinedGame; currentUserId?: string; hire?: HireView; startOpen?: boolean }) {
  const [addingGear, setAddingGear] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => { if (startOpen) setOpen(true) }, [startOpen])
  const b = j.bookings
  if (!b) return null
  const venue = VENUES.find(v => v.slug === b.courts?.venue_slug)
  const organizerName = j.profiles?.nickname ?? j.profiles?.full_name ?? 'Someone'
  const organizerFirst = String(organizerName).split(' ')[0]
  const coPlayers = (b.booking_splits ?? []).filter(s => s.user_id && s.user_id !== currentUserId)
  const bookingId = (j as any).booking_id as string | undefined
  const currency = currencyForRegion(venue?.region)
  const gear = hire && hire.got.rackets + hire.got.balls > 0 ? gearLine(hire.got) : null

  // Closed: the same row as your own games, with a green Paid dot.
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} data-testid="joined-row" className="w-full flex items-center gap-2 sm:gap-3 rounded-[20px] p-3 sm:p-4 text-left transition-colors"
        style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        <MiniCourt name={b.courts?.name} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 whitespace-nowrap"><span className="text-[12px] font-extrabold" style={{ color: 'var(--text-muted)' }}>{longDate(b.date)}</span>{bookingId && <ChatUnread bookingId={bookingId} />}</span>
          <span className="block text-[19px] font-black leading-tight whitespace-nowrap" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>{fmtClock(b.start_time)}</span>
          <span className="block text-[11.5px] truncate" style={{ color: 'var(--text-muted)' }}>{[venue ? shortClub(venue.name) : null, durationLabel(b.duration_minutes), `${organizerFirst}'s game`].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="shrink-0 flex flex-col items-start gap-1.5" style={{ width: STATUS_COL }}>
          <span className="text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>{formatPrice(j.amount_nzd, currency)}</span>
          <StatusDot kind="paid" text="Paid" testId="joined-chip" />
        </span>
        <span aria-hidden className="shrink-0 grid place-items-center rounded-full" style={{ width: 30, height: 30, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
        </span>
      </button>
    )
  }

  // Open: the blue ticket, then big even buttons.
  return (
    <div className="rounded-[20px] p-3 sm:p-4" data-testid="joined-open" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2 rounded-[18px] p-4" data-testid="joined-ticket" style={{ background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', color: '#ffffff' }}>
          <div className="float-right ml-3"><CloseArrow onClick={() => setOpen(false)} testId="joined-close" /></div>
          <div className="text-[12.5px] font-extrabold" style={{ color: '#cfe0ff' }}>{longDate(b.date)} · {organizerFirst}&apos;s game</div>
          <div className="font-black leading-none whitespace-nowrap mt-1" style={{ fontSize: 36, letterSpacing: '-0.03em' }}>{fmtClock(b.start_time)}</div>
          <div className="text-[13px] font-bold mt-1" style={{ color: '#cfe0ff' }}>until {fmtClock(b.end_time)} · {b.courts?.name}{b.courts?.type ? <> · <span className="whitespace-nowrap">{b.courts.type}</span></> : null}</div>
          {venue && <div className="text-[13px] font-bold mt-0.5 inline-flex items-center gap-1.5 max-w-full" style={{ color: '#ffffff' }}><PinIcon size={13} /><span className="truncate">{venue.name}</span></div>}
          <div className="flex items-center justify-between gap-2 mt-3 pt-2.5" style={{ borderTop: '1px solid rgba(255,255,255,.18)' }}>
            <span className="text-[12px] font-bold" style={{ color: '#cfe0ff' }}>Your share · paid ✓</span>
            <span className="price-figure leading-none" style={{ fontSize: 24 }}>{formatPrice(j.amount_nzd, currency)}</span>
          </div>
        </div>
        {gear && <div className="col-span-2"><PickupLine gear={gear} /></div>}
        <GameBar testId="joined-bar" chat={bookingId && <ChatButton bookingId={bookingId} bar testId="joined-chat" />} address={venue?.address}
          calendar={venue ? { booking: { id: j.id, date: b.date, start_time: b.start_time, end_time: b.end_time }, courtLabel: `${b.courts?.name} — ${b.courts?.type}`, venueAddress: venue.address } : undefined} />
        {hire?.offer && bookingId && (addingGear
          ? <div className="col-span-2"><HireCard bookingId={bookingId} offer={hire.offer} title={gear ? 'Add more gear' : 'Need gear for this game?'} onSkip={() => setAddingGear(false)} /></div>
          : <button type="button" onClick={() => setAddingGear(true)} className="col-span-2 w-full min-h-[44px] rounded-xl text-[13px] font-extrabold inline-flex items-center justify-center gap-2" data-testid="joined-add-gear"
              style={{ background: 'transparent', border: '1.5px dashed var(--border-strong, var(--border))', color: 'var(--text-primary)' }}><RacketIcon size={16} />{gear ? 'Add more gear' : 'Hire a racket or balls'}</button>)}
        {coPlayers.length > 0 && (
          <div className="col-span-2 flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-medium" style={{ color: 'var(--text-subtle)' }}>With</span>
            {coPlayers.map(cp => (
              <PlayerChip key={cp.user_id} name={cp.profiles?.nickname ?? cp.profiles?.full_name ?? 'Player'} paid={cp.status === 'paid'} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// The page passes each club's cancellation rule; every row and the regular cards read theirs from here.
export default function MyBookingsList(props: Parameters<typeof MyBookingsListInner>[0] & { rules?: Record<string, CancellationRule> }) {
  const { rules = {}, ...rest } = props
  return <RulesCtx.Provider value={rules}><MyBookingsListInner {...rest} /></RulesCtx.Provider>
}
