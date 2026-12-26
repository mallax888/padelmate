'use client'
// Directions and Calendar for a game: one look everywhere a game shows (Home on a phone and a computer, an opened
// booking in My bookings, "You're booked!"). Plain outlined pills with a small icon in the text colour (a compass, a calendar). `onTicket` is for the blue ticket,
// where they're white on blue; elsewhere they sit on a card.
import { buildBookingIcsDataUri } from '@/lib/ics'

const mapsHref = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
// Plain outlined pills; only the icon is coloured (Directions sky blue, Calendar violet; Edit, on Home, is amber).
// On the blue ticket they're all white (text and icon); on a card the icons follow light and dark mode.
const TICKET_ICON = { dir: '#ffffff', cal: '#ffffff' }
const look = (onTicket: boolean, full: boolean, minHeight: number) => ({
  className: `inline-flex items-center justify-center gap-[7px] text-[13px] font-extrabold rounded-full whitespace-nowrap transition-colors ${full ? 'w-full px-3' : 'px-4'}`,
  style: onTicket
    ? { minHeight, background: 'transparent', color: '#ffffff', border: '1.5px solid rgba(255,255,255,.38)' }
    : { minHeight, background: 'transparent', color: 'var(--text-primary)', border: '1.5px solid var(--border-strong, var(--border))' },
})
// One look for every game icon (Chat, Directions, Calendar, Edit, Hire): the same colour as the button's words.
const iconColour = (onTicket: boolean, kind: 'dir' | 'cal') => (onTicket ? TICKET_ICON[kind] : 'currentColor')
const ico = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
const Compass = ({ c }: { c: string }) => <svg {...ico} stroke={c}><circle cx="12" cy="12" r="10" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" /></svg>
const CalIcon = ({ c }: { c: string }) => <svg {...ico} stroke={c}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>

export function DirectionsButton({ address, onTicket = false, full = false, minHeight = 40, testId = 'directions' }: { address: string; onTicket?: boolean; full?: boolean; minHeight?: number; testId?: string }) {
  const l = look(onTicket, full, minHeight)
  return <a href={mapsHref(address)} target="_blank" rel="noopener noreferrer" data-testid={testId} onClick={e => e.stopPropagation()} {...l}><Compass c={iconColour(onTicket, 'dir')} />Directions</a>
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
  const l = look(onTicket, full, minHeight)
  return <a href={href} download={`padeltech-${booking.date}.ics`} aria-label="Add to calendar" data-testid={testId} onClick={e => e.stopPropagation()} {...l}><CalIcon c={iconColour(onTicket, 'cal')} />Calendar</a>
}
