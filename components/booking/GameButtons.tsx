'use client'
// Directions and Calendar for a game: one look everywhere a game shows (Home on a phone and a computer, an opened
// booking in My bookings, "You're booked!"). Plain outlined pills with a small icon in the text colour (a compass, a calendar). `onTicket` is for the blue ticket,
// where they're white on blue; elsewhere they sit on a card.
import { buildBookingIcsDataUri } from '@/lib/ics'

const mapsHref = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
// Colour-coded: Directions sky blue, Calendar violet (Edit, on Home, is amber). On the blue ticket the bright set is
// always used; on a card they follow light and dark mode (app/globals.css).
const TICKET = {
  dir: { background: 'rgba(56,189,248,.18)', color: '#7dd3fc', border: '1.5px solid rgba(56,189,248,.45)' },
  cal: { background: 'rgba(167,139,250,.18)', color: '#c4b5fd', border: '1.5px solid rgba(167,139,250,.45)' },
}
const look = (onTicket: boolean, full: boolean, minHeight: number, kind: 'dir' | 'cal') => ({
  className: `inline-flex items-center justify-center gap-[7px] text-[13px] font-extrabold rounded-full whitespace-nowrap transition-colors ${full ? 'w-full px-3' : 'px-4'}`,
  style: onTicket
    ? { minHeight, ...TICKET[kind] }
    : { minHeight, background: `var(--act-${kind}-bg)`, color: `var(--act-${kind}-fg)`, border: `1.5px solid var(--act-${kind}-edge)` },
})
// The icons take the button's text colour: white on the ticket, the normal text colour on a card.
const ico = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
const Compass = () => <svg {...ico}><circle cx="12" cy="12" r="10" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" /></svg>
const CalIcon = () => <svg {...ico}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>

export function DirectionsButton({ address, onTicket = false, full = false, minHeight = 40, testId = 'directions' }: { address: string; onTicket?: boolean; full?: boolean; minHeight?: number; testId?: string }) {
  const l = look(onTicket, full, minHeight, 'dir')
  return <a href={mapsHref(address)} target="_blank" rel="noopener noreferrer" data-testid={testId} onClick={e => e.stopPropagation()} {...l}><Compass />Directions</a>
}

export function CalendarButton({ booking, courtLabel, venueAddress, onTicket = false, full = false, minHeight = 40, testId = 'add-to-calendar' }: {
  booking: { id: string; date: string; start_time: string; end_time: string }
  courtLabel: string
  venueAddress: string
  onTicket?: boolean; full?: boolean; minHeight?: number; testId?: string
}) {
  const href = buildBookingIcsDataUri({
    uid: booking.id, title: `${courtLabel} — PadelTech`, description: 'Padel court booking', location: venueAddress,
    date: booking.date, startTime: booking.start_time, endTime: booking.end_time,
  })
  const l = look(onTicket, full, minHeight, 'cal')
  return <a href={href} download={`padeltech-${booking.date}.ics`} aria-label="Add to calendar" data-testid={testId} onClick={e => e.stopPropagation()} {...l}><CalIcon />Calendar</a>
}
