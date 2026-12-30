import PageHello from '@/components/ui/PageHello'
import { TitleButton, titleButtonStyle } from '@/components/ui/BigTitle'
import Glyph from '@/components/ui/Glyph'
import { PinIcon, StatusDot } from '@/components/ui/Icons'
import BringFriendCard from '@/components/home/BringFriendCard'
import { ConfirmResult, WhoWonCard } from '@/components/home/WhoWon'
import type { ClaimToConfirm, GameToRecord } from '@/lib/results-server'
import ClubPicker from '@/components/ui/ClubPicker'
import { DirectionsButton, CalendarButton } from '@/components/booking/GameButtons'
import ChatButton from '@/components/chat/ChatButton'
import FitRow from '@/components/ui/FitRow'
import NoGameHome from '@/components/home/NoGameHome'
import RenewCard from '@/components/membership/RenewCard'
import type { Renewal } from '@/lib/plan-renewal'
import type { NoGameHome as NoGameFacts } from '@/lib/new-player-home-server'
import Link from 'next/link'
import { InviteMateButton, type InviteInfo } from '@/components/home/InviteMate'
import { christmasFor } from '@/lib/gift-cards'
import { VENUES, getVenue } from '@/lib/venues'
import { currencyForRegion, formatPrice } from '@/lib/currency'
import { fmtClock, fmtHour, fmtUntil } from '@/lib/clock'
import { countdownLabel, dayWord, greetingFor, inDays, weekStrip, levelText, nextOccurrence, shareChips, startsAtMs, usualLink, dayLink, type HomeBooking, type Usual } from '@/lib/home-rules'
import { Avatars, CourtTile } from '@/components/booking/BookingTicket'
import GameCountdown from '@/components/home/GameCountdown'
import NextGameCourt from '@/components/home/NextGameCourt'
import GameWeather from '@/components/weather/GameWeather'

// Coming up reminders (option 3): a small coloured dot before the words. Orange = money to pay, lime = weekly game.
const TAG = 'inline-flex items-center gap-1.5 text-[12.5px] font-extrabold whitespace-nowrap'
const Dot = ({ c }: { c: string }) => <span aria-hidden className="rounded-full shrink-0" style={{ width: 8, height: 8, background: c }} />

const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const label = { letterSpacing: '0.14em', color: 'var(--text-subtle)' } as const
const SOFT = '#cfe0ff'
const TICKET = 'linear-gradient(160deg, #2c5fc4, #1d3f8d)'
const BALL = '#d4f53c'
const INK = '#17240a'
const dateParts = (date: string) => {
  const d = new Date(date + 'T12:00:00Z')
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', ...o }).format(d)
  return { weekday: f({ weekday: 'short' }), day: f({ day: 'numeric' }), month: f({ month: 'short' }), long: f({ weekday: 'long', day: 'numeric', month: 'long' }), short: `${f({ weekday: 'short' })} ${f({ day: 'numeric' })} ${f({ month: 'short' })}` }
}
const venueName = (slug: string) => VENUES.find(v => v.slug === slug)?.name ?? slug

type Game = { id: string; date: string; start_time: string; venue_slug: string; court: string | null; skill_min: number; skill_max: number; spotsTotal: number; filled: number; ratings: number[] }
type Offer = { venue_slug: string; date: string; start_time: string; end_time: string; discount_percent: number; closes_at?: string | null }

// Phones show the ticket, two tiles and cards. From tablet width up Home becomes the scoreboard: a flip clock counting down to the
// next game beside a court that shows who is in, then fixtures to join, what is coming up, and the numbers.
// The next game's actions: the same look as My bookings, a plain chip with the colour on its icon (a blue compass for
// Directions, a yellow calendar for Add to calendar), lightened a touch to read on the blue ticket.
const ACT = {
  directions: { icon: '#8cc0ff' },
  edit: { icon: 'var(--act-edit-icon)' },
  calendar: { icon: '#FFD400' },
} as const
// Colour-coded (on the blue ticket): Edit amber; Directions and Calendar come from GameButtons.
// Edit on the ticket: a see-through pill like Chat, with a white pencil and the word.
const actStyle = (_k: keyof typeof ACT, minHeight: number) => ({ background: 'rgba(255,255,255,.16)', border: '1px solid rgba(255,255,255,.3)', color: '#ffffff', minHeight })
function ActIcon({ k, color }: { k: keyof typeof ACT; color?: string }) {
  const c = color ?? ACT[k].icon
  const p = { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: c, strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  if (k === 'directions') return <svg {...p}><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>
  if (k === 'edit') return <svg {...p} width={15} height={15}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
  return <svg {...p}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>
}

export default function HomeView({ noGame = null, name, fullName, homeSlug, tz, nowMs, next, shares, usual, games, offer, saved: savedAll, renewal = null, month, later, notices = [], giftsOn = true, giftName = null, roleTag = null, clubChoices = null, clubFilter = null, bringFriend = null, whoWon = null, toConfirm = null, rainKept = false, usualOn = null, member = false, gameDays = [] }: {
  /** The first day their usual slot is still theirs to book; null when it already is. */ usualOn?: string | null; /** Has a paid plan now. */ member?: boolean; /** Every date with a game on it. */ gameDays?: string[]
  renewal?: Renewal | null // their plan ends this week, or ended in the last week
  rainKept?: boolean // the booker chose to keep the next game after a rain alert
  noGame?: NoGameFacts | null // no game booked: club, games and tournaments to start from
  giftName?: string | null // the club the Christmas card is for (the club whose games are showing)
  bringFriend?: { userId: string; slug: string; club: string; credit: string } | null // the home club runs Bring a friend (Ideas)
  whoWon?: GameToRecord | null // a game an hour or more ago with no result yet ("Who won?")
  toConfirm?: ClaimToConfirm | null // a result another player sent, waiting for this player's Yes or No
  roleTag?: string | null // 'Player', for someone who also manages or owns a club
  // The clubs their coming games are at (when more than one): a picker to see one club's games. clubFilter: the one chosen.
  clubChoices?: { slug: string; name: string }[] | null; clubFilter?: string | null
  name: string | null; fullName?: string | null; homeSlug: string | null; tz: string; nowMs: number
  next: (HomeBooking & { id: string }) | null
  shares: { paid: string[]; waiting: string[]; guests?: string[] }
  usual: Usual | null; games: Game[]; offer: Offer | null; saved: number
  // The "Your month" numbers; null when there is nothing to show yet (a brand-new player).
  month: { games: number; people: number; weeks: number; coming: number } | null
  // The bookings after the next game (desktop "Coming up").
  later: (HomeBooking & { id: string })[]
  // Messages from the player's club (an owner's announcement), still within their week on Home.
  notices?: { id: string; club: string; title: string; body: string; age: string }[]
  // Whether the player's club sells gift cards (the owner can switch them off); the Christmas card shows only then.
  giftsOn?: boolean
}) {
  const hour = Number(new Intl.DateTimeFormat('en-NZ', { timeZone: tz, hour: 'numeric', hour12: false }).format(new Date(nowMs)).replace(/\D/g, '')) % 24
  const todayDate = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs))
  const today = dateParts(todayDate).long
  const saved = renewal ? 0 : savedAll // the Renew line says it instead
  const homeName = homeSlug ? VENUES.find(v => v.slug === homeSlug)?.name : null
  const nextVenue = next?.courts?.venue_slug ? getVenue(next.courts.venue_slug) : null
  const cur = currencyForRegion(nextVenue?.region)
  const chips = shareChips(shares)
  const usualDate = usual ? usualOn : null
  // This week's is just "Fri 10:00 am"; a later one says which Friday.
  const usualWhen = usual && usualDate ? `${usualDate === nextOccurrence(usual, nowMs) ? usual.weekdayName.slice(0, 3) : dateParts(usualDate).short} ${fmtClock(usual.startTime)}` : ''
  const gameCount = month && (month.weeks > 0 ? { n: month.weeks, long: month.weeks === 1 ? 'week in a row' : 'weeks in a row', short: 'Week streak' } : { n: month.coming, long: month.coming === 1 ? 'game coming up' : 'games coming up', short: 'Coming up' })
  // With nothing above it, the bottom row is one row: every column starts and ends on the same line.
  const oneRow = games.length === 0 && later.length > 0
  // Where a tapped day in This week opens: the player's own club, else the club of their next game.
  const weekVenue = homeSlug ?? next?.courts?.venue_slug ?? null
  const usualCur = usual ? currencyForRegion(getVenue(usual.venueSlug)?.region) : cur
  // "ends Sunday": the weekday an offer stops, at the club's own clock ("ends today" if that is today).
  const endsOn = (iso: string | null | undefined): string => {
    if (!iso) return ''
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
    return day === todayDate ? 'ends today' : `ends ${new Intl.DateTimeFormat('en-NZ', { timeZone: tz, weekday: 'long' }).format(new Date(iso))}`
  }
  const seatNames = [fullName ?? name ?? 'You', ...shares.paid, ...shares.waiting, ...(shares.guests ?? [])].slice(0, 4)
  const seatsOpen = 4 - seatNames.length
  // What the "Invite a mate" sheet needs to write the message (only the booker's own next game has seats to give).
  const inviteInfo: InviteInfo | null = next ? {
    bookingId: next.id, court: next.courts?.name ?? 'the court', venueName: nextVenue?.name ?? 'the club',
    when: `${dateParts(next.date).short} at ${fmtClock(next.start_time)}`, currency: cur,
  } : null

  return (
    <div className="w-full flex flex-col gap-4" data-testid="home">
      <PageHello greeting={greetingFor(hour)} name={name} date={today} role={roleTag} right={next && (
        <span className="hidden md:inline-flex">
          {/* One button: the player's usual slot if they have one, otherwise Book a court. (With no game booked, the club card
              below has the button, so this one isn't shown twice.) */}
          <Link href={usual && usualDate ? usualLink(usual, usualDate) : '/book'} data-testid="book-court" className={TitleButton} style={titleButtonStyle}>
            {usual && usualDate ? `Book your usual · ${usualWhen}` : 'Book a court'}
          </Link>
        </span>)} />
      {toConfirm && <ConfirmResult claim={toConfirm} />}
      {whoWon && <WhoWonCard key={whoWon.bookingId} game={whoWon} />}
      {clubChoices && clubChoices.length > 1 && (
        <ClubPicker choices={[{ slug: 'all', name: 'All your clubs' }, ...clubChoices]} current={clubFilter ?? 'all'} hrefPrefix="/home?club=" />
      )}

      {notices.map(n => (
        <div key={n.id} data-testid="club-notice" className="rounded-[20px] p-4" style={{ border: '1px solid var(--brand-primary)', background: 'linear-gradient(160deg, var(--brand-primary-muted), var(--bg-surface))' }}>
          <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--brand-primary-text)' }}>From {n.club} · {n.age}</div>
          <div className="text-[17px] font-extrabold mt-1.5" style={{ color: 'var(--text-primary)' }}>{n.title}</div>
          {n.body && <div className="text-sm mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{n.body}</div>}
        </div>
      ))}



      {next ? (
        <>
          {/* Phones: the ticket, then the Book a court and usual tiles */}
          <div className="md:hidden flex flex-col gap-4">
            <div>
              <section className="relative text-white" data-testid="next-game" style={{ background: TICKET, borderRadius: 24 }}>
                <div className="flex items-center gap-4 px-5 pt-5 pb-5">
                  <CourtTile name={next.courts?.name ?? 'Court'} size={72} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold uppercase whitespace-nowrap truncate" style={{ letterSpacing: '0.12em', color: SOFT }}>Next game · {dateParts(next.date).short}</div>
                    <h2 className="font-black leading-none" style={{ fontSize: 38, letterSpacing: '-0.03em', color: '#ffffff' }}>{fmtClock(next.start_time)}</h2>
                    <div className="text-[14px] font-bold mt-1.5" style={{ color: SOFT }}>until {fmtUntil(next.start_time, next.end_time ?? next.start_time)}{next.duration_minutes ? ` · ${next.duration_minutes} min` : ''}</div>
                    {nextVenue && <div className="text-[13.5px] font-extrabold mt-1.5 truncate" style={{ color: '#ffffff' }} data-testid="next-game-club"><span className="inline-flex items-center gap-1.5 max-w-full"><PinIcon size={13} /><span className="truncate">{nextVenue.name}</span></span></div>}
                  </div>
                </div>
                <div className="relative" style={{ height: 0 }} aria-hidden>
                  <div style={{ position: 'absolute', left: 20, right: 20, top: -1, borderTop: '2px dashed #ffffff55' }} />
                  <span style={{ position: 'absolute', left: -13, top: -13, width: 26, height: 26, borderRadius: 13, background: 'var(--bg-base)' }} />
                  <span style={{ position: 'absolute', right: -13, top: -13, width: 26, height: 26, borderRadius: 13, background: 'var(--bg-base)' }} />
                </div>
                <div className="px-5 pt-4 pb-5 flex flex-col gap-3" data-testid="next-game-actions">
                  {/* Top: who's in, the countdown, and a small Edit. Below: Directions and Add to calendar, side by side. */}
                  <FitRow className="flex items-center gap-1.5 min-w-0" testId="ticket-row">
                    {seatsOpen > 0
                      ? <InviteMateButton info={inviteInfo} label="Invite a friend"><Avatars names={seatNames} plus size={28} /></InviteMateButton>
                      : <Avatars names={seatNames} size={28} />}
                    <span className="text-[11px] font-black rounded-full px-2.5 py-1 whitespace-nowrap" data-testid="countdown" style={{ background: BALL, color: INK }}>{countdownLabel(next, nowMs)}</span>
                    <span className="ml-auto"><ChatButton bookingId={next.id} onTicket compact minHeight={36} testId="home-chat" /></span>
                    <Link href={`/mybookings?open=${next.id}`} aria-label="Change booking" className="rounded-full px-2.5 text-[13px] font-extrabold inline-flex items-center justify-center gap-[5px] whitespace-nowrap shrink-0" style={actStyle('edit', 36)}><ActIcon k="edit" color="#ffffff" /><span className="fit-word">Change</span></Link>
                  </FitRow>
                  <div className="grid grid-cols-2 gap-2">
                    {nextVenue && <DirectionsButton address={`${nextVenue.name}, ${nextVenue.address}`} onTicket full minHeight={38} />}
                    <span className={nextVenue ? '' : 'col-span-2'}><CalendarButton booking={{ id: next.id, date: next.date, start_time: next.start_time, end_time: next.end_time ?? next.start_time }} courtLabel={next.courts?.name ?? 'Court'} venueAddress={nextVenue ? `${nextVenue.name}, ${nextVenue.address}` : ''} onTicket full minHeight={38} /></span>
                  </div>
                </div>
              </section>
              {chips.length > 0 && (
                <div className="flex flex-wrap gap-1.5 px-1.5 pt-2" data-testid="share-chips">
                  {chips.map(c => (
                    <span key={c.text} className="rounded-full px-2.5 py-1" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}><StatusDot kind={c.paid ? 'paid' : 'owe'} text={c.text} /></span>
                  ))}
                </div>
              )}
            </div>
            {next.courts?.venue_slug && <GameWeather bookingId={next.id} kept={rainKept} club={next.courts.venue_slug} date={next.date} time={next.start_time} indoor={next.courts.is_indoor} />}
            {usual && usualDate ? (
              <Link href={usualLink(usual, usualDate)} data-testid="usual-card" className="rounded-[20px] p-4 flex flex-col justify-between gap-2 min-h-[104px]" style={{ background: BALL, color: INK }}>
                <span className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.1em', opacity: 0.8 }}>Book your usual</span>
                <span className="text-[19px] font-black leading-tight">{usualWhen} · {usual.courtName} →</span>
                <span className="text-[12px] font-bold">{formatPrice(usual.price, usualCur)} · tap to rebook</span>
                <span className="sr-only">{venueName(usual.venueSlug)}. Pick the time on {dateParts(usualDate).short}.</span>
              </Link>
            ) : (
              <Link href="/book" data-testid="book-court" className="rounded-[20px] p-4 flex items-center justify-between gap-3 min-h-[72px]" style={{ background: BALL, color: INK }}>
                <span className="text-[18px] font-black leading-tight">Book a court</span>
                <span className="text-lg font-extrabold leading-none" aria-hidden>→</span>
              </Link>
            )}
          </div>

          {/* Tablet and desktop: the scoreboard */}
          <section className="hidden md:block relative overflow-hidden text-white" data-testid="next-game-desktop"
            style={{ borderRadius: 20, background: 'radial-gradient(120% 160% at 50% 0%, #1d3f8d 0%, #12234f 55%, #0c1736 100%)', border: '1px solid #ffffff1c' }}>
            <div aria-hidden className="absolute inset-0 pointer-events-none" style={{ background: 'repeating-linear-gradient(90deg, #ffffff06 0 2px, transparent 2px 28px)' }} />
            <div className="relative flex flex-wrap items-center gap-6 p-6 xl:px-7">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 mb-4 w-0 min-w-full" data-testid="kickoff-row">
                  <span className="text-[14px] font-extrabold uppercase" style={{ letterSpacing: '0.1em', color: SOFT }}>Next game · {dateParts(next.date).short} · {next.courts?.name ?? 'Court'}{nextVenue ? <> · <span style={{ color: '#ffffff' }} data-testid="next-game-club-desktop">{nextVenue.name}</span></> : null}</span>
                  <span className="text-[14px] font-black rounded-full px-3.5 py-1.5 whitespace-nowrap" style={{ background: BALL, color: INK }}>{fmtClock(next.start_time)} – {fmtUntil(next.start_time, next.end_time ?? next.start_time)}{next.duration_minutes ? ` · ${next.duration_minutes} min` : ''}</span>
                </div>
                {/* "Kick-off in" sits right above the numbers it describes (the line above says what and where). */}
                <div className="text-[11.5px] font-black uppercase mb-2" style={{ letterSpacing: '0.14em', color: SOFT }} data-testid="kickoff-label">Kick-off in</div>
                <GameCountdown startMs={startsAtMs(next)} nowMs={nowMs} />
                <div className="flex flex-wrap gap-2 mt-4">
                  <ChatButton bookingId={next.id} onTicket minHeight={38} testId="home-chat-desktop" />
                  {nextVenue && <DirectionsButton address={`${nextVenue.name}, ${nextVenue.address}`} onTicket minHeight={38} testId="directions-desktop" />}
                  <Link href={`/mybookings?open=${next.id}`} aria-label="Change booking" className="rounded-full px-4 text-[13px] font-extrabold inline-flex items-center gap-1.5" style={actStyle('edit', 38)}><ActIcon k="edit" color="#ffffff" />Change</Link>
                  <CalendarButton booking={{ id: next.id, date: next.date, start_time: next.start_time, end_time: next.end_time ?? next.start_time }} courtLabel={next.courts?.name ?? 'Court'} venueAddress={nextVenue ? `${nextVenue.name}, ${nextVenue.address}` : ''} onTicket minHeight={38} testId="add-to-calendar-desktop" />
                </div>
              </div>
              <div className="flex-1 min-w-[300px]">
                <div className="mx-auto" style={{ maxWidth: 430 }}><NextGameCourt courtName={next.courts?.name ?? 'Court'} names={seatNames} invite={inviteInfo} /></div>
                <p className="text-center text-[12px] mt-1" style={{ color: SOFT }} data-testid="seats-line">
                  {seatsOpen > 0 ? `${seatsOpen === 1 ? 'One seat is' : `${seatsOpen === 2 ? 'Two' : 'Three'} seats are`} open · tap a dashed seat to invite a mate` : 'Full house · everyone is in'}
                </p>
                {chips.length > 0 && <p className="text-center text-[12px] mt-1 font-bold" style={{ color: SOFT }} data-testid="share-chips-desktop">{chips.map(c => c.text).join(' · ')}</p>}
              </div>
            </div>
          </section>
          {next.courts?.venue_slug && <div className="hidden md:block"><GameWeather bookingId={next.id} kept={rainKept} club={next.courts.venue_slug} date={next.date} time={next.start_time} indoor={next.courts.is_indoor} /></div>}
        </>
      ) : (
        <NoGameHome facts={noGame} usual={usual && usualDate ? { href: usualLink(usual, usualDate), text: `Book your usual · ${usualWhen}` } : null} />
      )}
      {renewal && <RenewCard renewal={renewal} currency={currencyForRegion(homeSlug ? getVenue(homeSlug)?.region : nextVenue?.region)} />}

      <div className="flex flex-col gap-4 xl:grid xl:grid-cols-[minmax(0,1fr)_300px] xl:items-stretch">
        <div className="flex flex-col gap-4 min-w-0">
          {games.length > 0 && (
            <section data-testid="open-games">
              <div className="flex items-baseline justify-between mb-2.5 px-0.5">
                <h3 className="text-[11px] font-extrabold uppercase" style={label}>Games you can join</h3>
                <Link href="/find-a-game" className="text-xs font-bold" style={{ color: 'var(--brand-primary-text)' }}>See all →</Link>
              </div>
              <div className="md:hidden grid grid-cols-1 gap-4">
                {games.map(g => {
                  const left = g.spotsTotal - g.filled
                  const word = dayWord(g.date, todayDate, g.start_time)
                  const where = [g.court, g.venue_slug !== homeSlug ? venueName(g.venue_slug) : null].filter(Boolean).join(' · ')
                  return (
                    <Link key={g.id} href="/find-a-game" className="rounded-[20px] p-4 flex items-center gap-3.5" style={card}>
                      <span className="shrink-0 flex flex-col items-center justify-center rounded-[15px]" style={{ width: 52, height: 52, background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }} aria-hidden>
                        <span className="text-[8px] font-black" style={{ letterSpacing: '0.12em' }}>LEVEL</span>
                        <span className="text-[13px] font-black leading-none mt-0.5">{levelText(g.skill_min, g.skill_max)}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{word}{/^(Tonight|Today|Tomorrow)$/.test(word) ? ' ' : ' · '}{fmtClock(g.start_time)}</span>
                        <span className="block text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {where || 'Open game'}
                          {left === 1 && <span className="ml-1.5 text-[10px] font-black rounded-full px-1.5 py-0.5 whitespace-nowrap" style={{ background: BALL, color: INK }}>1 spot left</span>}
                        </span>
                        <span className="flex items-center gap-1.5 mt-2" aria-label={`${g.filled} of ${g.spotsTotal} in`}>
                          {Array.from({ length: g.spotsTotal }, (_, i) => <i key={i} style={{ width: 16, height: 16, borderRadius: 8, display: 'block', background: i < g.filled ? 'var(--brand-primary)' : 'transparent', border: i < g.filled ? 'none' : '1.5px dashed var(--text-subtle)' }} />)}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full px-3.5 py-2 text-[12px] font-black" style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }} aria-hidden>Join</span>
                    </Link>
                  )
                })}
              </div>
              <div className="hidden md:block rounded-[20px] overflow-hidden" style={card} data-testid="fixtures">
                {games.map((g, i) => {
                  const left = g.spotsTotal - g.filled
                  const word = dayWord(g.date, todayDate, g.start_time)
                  const where = [g.court, g.venue_slug !== homeSlug ? venueName(g.venue_slug) : null].filter(Boolean).join(' · ')
                  return (
                    <Link key={g.id} href="/find-a-game" className="flex items-center gap-4 px-4 py-3.5" style={{ borderTop: i ? '1px solid var(--border)' : 'none' }}>
                      <span className="shrink-0 w-[150px] text-[13.5px] font-black whitespace-nowrap" style={{ color: 'var(--brand-primary-text)', fontFamily: 'var(--font-display), Manrope, sans-serif', fontVariantNumeric: 'tabular-nums' }}>
                        {word.toUpperCase()}{/^(Tonight|Today|Tomorrow)$/.test(word) ? ' ' : ' · '}{fmtClock(g.start_time)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[14.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>
                        {where || 'Open game'} <span className="font-semibold" style={{ color: 'var(--text-subtle)' }}>· Level {levelText(g.skill_min, g.skill_max)}</span>
                      </span>
                      <span className="flex items-center gap-1" aria-label={`${g.filled} of ${g.spotsTotal} in`}>
                        {Array.from({ length: g.spotsTotal }, (_, k) => <i key={k} style={{ width: 12, height: 12, borderRadius: 6, display: 'block', background: k < g.filled ? 'var(--brand-primary)' : 'transparent', border: k < g.filled ? 'none' : '1.5px dashed var(--text-subtle)' }} />)}
                      </span>
                      <span className="shrink-0 w-[84px] text-right">{left === 1 && <span className="text-[10px] font-black rounded-full px-2 py-0.5 whitespace-nowrap" style={{ background: BALL, color: INK }}>1 spot left</span>}</span>
                      <span className="shrink-0 rounded-full px-4 py-1.5 text-[12px] font-black" style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }} aria-hidden>Join</span>
                    </Link>
                  )
                })}
              </div>
            </section>
          )}

          {later.length > 0 && (
            // On a computer it stretches to end level with the right-hand column (Your month and the cards under it).
            <section className="hidden md:flex md:flex-col xl:flex-1" data-testid="coming-up">
              <h3 className="text-[11px] font-extrabold uppercase mb-2.5 px-0.5" style={label}>Coming up</h3>
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-stretch flex-1">
                <div className="rounded-[20px] overflow-hidden flex flex-col" style={card}>
                  {later.map((b, i) => {
                    const v = b.courts?.venue_slug ? getVenue(b.courts.venue_slug) : null
                    const owes = !b.stripe_payment_id && !!b.pay_by
                    return (
                      // C: a small blue date block (like the week strip), the time in bold, court and club under it, and on the
                      // right a lime WEEKLY tag (or Pay your share) over "in 2 days". Nothing is cut off.
                      <Link key={b.id} href="/mybookings" className={`${later.length >= 3 ? 'flex-1 ' : ''}flex items-center gap-3.5 px-4 py-2.5`} style={{ minHeight: 68, borderTop: i ? '1px solid var(--border)' : 'none' }}>
                        <span data-testid="coming-up-date" className="shrink-0 rounded-[12px] text-center text-white" style={{ width: 48, padding: '5px 0 6px', lineHeight: 1.05, background: 'linear-gradient(160deg,#2c5fc4,#1d3f8d)' }}
                          aria-label={dateParts(b.date).short}>
                          <span className="block text-[10.5px] font-black uppercase" style={{ letterSpacing: '0.08em', color: '#cfe0ff' }}>{dateParts(b.date).weekday}</span>
                          <span className="block text-[20px] font-black">{dateParts(b.date).day}</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15.5px] font-black" style={{ color: 'var(--text-primary)' }}>{fmtClock(b.start_time)}</span>
                          <span className="block text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{b.courts?.name ?? 'Court'}{v ? ` · ${v.name.split(' ').slice(-1)[0]}` : ''}</span>
                        </span>
                        <span className="shrink-0 flex flex-col items-end gap-1">
                          {owes ? <span data-testid="coming-up-owes" className={TAG} style={{ color: 'var(--text-primary)' }}><Dot c="#F28C38" />Pay your share</span>
                            : b.regular_id ? <span data-testid="coming-up-weekly" className={TAG} style={{ color: 'var(--text-primary)' }}><Dot c="#c4e62a" />Weekly</span> : null}
                          <span className="text-[12px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }} data-testid="coming-up-in">{inDays(b.date, todayDate)}</span>
                        </span>
                      </Link>
                    )
                  })}
                  {/* One or two games: the space under them invites the next one, instead of a lonely row in a big box. */}
                  {later.length < 3 && (
                    <Link href="/book" data-testid="coming-up-more" className="flex-1 flex items-center justify-center gap-2 m-3 rounded-[14px] text-[14px] font-extrabold"
                      style={{ minHeight: 56, border: '1.5px dashed var(--border-strong, var(--border))', color: 'var(--text-muted)' }}>
                      <span aria-hidden className="inline-grid place-items-center rounded-full" style={{ width: 24, height: 24, background: BALL, color: INK, fontSize: 16, lineHeight: 1 }}>+</span>
                      Book another game
                    </Link>
                  )}
                </div>
                <div className="rounded-[20px] p-5 flex flex-col" style={card} data-testid="week-panel">
                  <h4 className="text-[11px] font-extrabold uppercase mb-3 flex items-baseline justify-between gap-2" style={label}><span>This week</span>{weekVenue && <span className="normal-case font-semibold tracking-normal text-[11.5px]" style={{ color: 'var(--text-muted)', letterSpacing: 0 }}>tap a day to book it</span>}</h4>
                  <div className="grid grid-cols-7 gap-1">
                    {weekStrip(todayDate, gameDays).map(d => {
                      const inner = (
                        <>
                          <div className="text-[10.5px] font-extrabold" style={{ color: 'var(--text-muted)' }}>{d.weekday}</div>
                          <div className="text-[15px] font-extrabold mt-0.5 mb-1.5" style={{ color: 'var(--text-primary)' }}>{d.day}</div>
                          <i className="block mx-auto rounded-full" style={{ width: 9, height: 9, background: d.booked ? BALL : 'transparent', border: d.booked ? '1.5px solid #6b8a00' : '1.5px solid var(--text-subtle)', boxSizing: 'border-box' }} />
                        </>
                      )
                      const cls = 'block text-center rounded-xl py-2'
                      const st = { background: d.isToday ? 'var(--bg-raised)' : 'transparent' }
                      // A day that has not passed opens Book a court on that day, at the player's club.
                      return d.date >= todayDate && weekVenue
                        ? <Link key={d.date} href={dayLink(weekVenue, d.date, usual?.durationMin ?? 60)} data-testid="week-day" data-booked={d.booked ? 'yes' : 'no'} aria-label={`Book ${d.weekday} ${d.day}`} className={cls} style={st}>{inner}</Link>
                        : <div key={d.date} data-testid="week-day" data-booked={d.booked ? 'yes' : 'no'} className={cls} style={st}>{inner}</div>
                    })}
                  </div>
                  <div className="mt-auto pt-4 flex items-center justify-between gap-3" style={{ borderTop: '1px solid var(--border)' }}>
                    {(() => {
                      const n = weekStrip(todayDate, gameDays).filter(d => d.booked).length
                      return <span className="text-[12.5px]" style={{ color: 'var(--text-muted)' }} data-testid="week-count"><b style={{ color: 'var(--text-primary)' }}>{n} {n === 1 ? 'day' : 'days'}</b> with a game this week</span>
                    })()}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>

        <div className="flex flex-col gap-4 min-w-0">
          {month && (
            <section data-testid="your-month" className={`order-2 xl:order-1 ${oneRow && !offer && saved <= 0 ? 'xl:flex-1 xl:flex xl:flex-col' : ''}`}>
              <h3 className="text-[11px] font-extrabold uppercase mb-2.5 px-0.5" style={label}>Your padel</h3>
              <div className="grid grid-cols-3 gap-4 xl:hidden">
                {[
                  { n: month.games, t: month.games === 1 ? 'game this month' : 'games this month' },
                  { n: month.people, t: month.people === 1 ? 'person you\u2019ve played with' : 'people you\u2019ve played with' },
                  { n: gameCount!.n, t: gameCount!.long },
                ].map(x => (
                  <div key={x.t} className="rounded-[20px] p-4" style={card}>
                    <b className="block text-[28px] font-black leading-none" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>{x.n}</b>
                    <span className="block text-[11px] mt-1.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{x.t}</span>
                  </div>
                ))}
              </div>
              <div className="hidden xl:flex gap-2.5 flex-1" data-testid="score-digits">
                {[
                  { n: month.games, t: 'Played this month' },
                  { n: month.people, t: 'Players met' },
                  { n: gameCount!.n, t: gameCount!.short },
                ].map(x => (
                  <div key={x.t} className="flex-1 text-center rounded-[14px] px-1.5 pt-3 pb-2.5 flex flex-col justify-center" style={{ background: '#0f1318', border: '1px solid #ffffff12' }}>
                    <b className="block font-black leading-none text-[38px]" style={{ color: BALL, textShadow: '0 0 16px #d4f53c88', fontFamily: 'var(--font-display), Manrope, sans-serif', fontVariantNumeric: 'tabular-nums' }}>{x.n}</b>
                    <span className="block mt-2 text-[9.5px] font-extrabold uppercase leading-tight" style={{ letterSpacing: '0.12em', color: '#9fb0c0' }}>{x.t}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
          {(offer || saved > 0) && (
            <section data-testid="for-you" className={`order-1 xl:order-2 ${oneRow ? 'xl:flex-1 xl:flex xl:flex-col' : ''}`}>
              <div className={`grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-1 gap-4 ${oneRow ? 'xl:flex-1' : ''}`}>
                {offer && (
                  <Link href="/book?offer=1" data-testid="offer-card" className="rounded-[20px] px-4 py-3.5 flex items-center justify-between gap-3 text-white" style={{ background: 'linear-gradient(160deg, #1f9a5f, #0f5c38)' }}>
                    <span className="min-w-0">
                      <span className="block text-[10.5px] font-extrabold uppercase" style={{ letterSpacing: '0.1em', opacity: 0.85 }}>Offer from your club</span>
                      <span className="block text-[19px] font-black leading-tight mt-1">{offer.discount_percent}% off {dateParts(offer.date).weekday} {fmtHour(offer.start_time)}</span>
                      <span className="block text-xs mt-1" style={{ opacity: 0.9 }}>Quiet time{offer.venue_slug !== homeSlug ? ` · ${venueName(offer.venue_slug)}` : ''}{endsOn(offer.closes_at) ? ` · ${endsOn(offer.closes_at)}` : ''}</span>
                    </span>
                    <span className="shrink-0 rounded-full px-3.5 py-2 text-[12px] font-black" style={{ background: '#ffffff', color: '#0f5c38' }} aria-hidden>Grab it</span>
                  </Link>
                )}
                {saved > 0 && (
                  <Link href="/membership" data-testid="saved-card" className="rounded-[20px] px-4 py-3.5 text-white flex flex-col justify-center" style={{ background: TICKET }}>
                    <span className="block text-[10.5px] font-extrabold uppercase" style={{ letterSpacing: '0.1em', color: SOFT }}>Your membership</span>
                    <span className="block text-[18px] font-black leading-tight mt-1">{member ? 'You\u2019ve' : 'You'} saved {formatPrice(saved, cur)}{clubFilter && clubFilter !== 'all' ? ` at ${(VENUES.find(v => v.slug === clubFilter)?.name ?? '').split(' ').slice(-1)[0]}` : ''} {member ? 'in the last 30 days' : 'as a member'}</span>
                    <span className="block text-xs mt-1" style={{ color: SOFT }}>{member ? 'Your plan discount on court bookings' : 'In the last 30 days. Join again to keep saving ›'}</span>
                  </Link>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
      {/* From 1 December to Christmas Day: give padel. After that, gift cards live under More › Gift cards. (No "add your
          mobile" card: everyone has a number, as an account without one is asked for it once at log in.) */}
      {bringFriend && <BringFriendCard {...bringFriend} />}
      {giftsOn && christmasFor(todayDate) ? (
        <div className="contents" data-testid="home-bottom-row">
          <Link href="/gift" data-testid="give-padel" className="rounded-[20px] p-4 flex items-center justify-between gap-4 text-white"
            style={{ background: 'radial-gradient(110% 120% at 100% 0%, rgba(212,245,60,.22), transparent 55%), linear-gradient(150deg, #1f9a5f, #0f5f3b)' }}>
            <span className="min-w-0">
              <span className="block text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: '#cdeedd' }}>This Christmas</span>
              <span className="block text-[19px] font-black leading-tight mt-1">Gift padel <Glyph name="gift" /></span>
              <span className="block text-[13px] mt-1" style={{ color: '#dff5e9' }}>A gift card{(giftName ?? homeName) ? ` for ${giftName ?? homeName}` : ''}, emailed on Christmas morning.</span>
            </span>
            <span className="shrink-0 rounded-full px-3.5 text-[12.5px] font-black inline-flex items-center whitespace-nowrap" style={{ minHeight: 36, background: BALL, color: INK }}>Buy a gift card</span>
          </Link>
        </div>
      ) : null}
    </div>
  )
}
