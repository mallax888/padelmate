'use client'
// Directions and Calendar for a game: one look everywhere a game shows (Home on a phone and a computer, an opened
// booking in My bookings, "You're booked!"). Plain outlined pills, no icons. `onTicket` is for the blue ticket,
// where they're white on blue; elsewhere they sit on a card.
import { buildBookingIcsDataUri } from '@/lib/ics'

const mapsHref = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
const look = (onTicket: boolean, full: boolean, minHeight: number) => ({
  className: `inline-flex items-center justify-center text-[13px] font-extrabold rounded-full whitespace-nowrap transition-colors ${full ? 'w-full px-3' : 'px-4'}`,
  style: onTicket
    ? { minHeight, background: 'transparent', color: '#ffffff', border: '1.5px solid rgba(255,255,255,.38)' }
    : { minHeight, background: 'transparent', color: 'var(--text-primary)', border: '1.5px solid var(--border-strong, var(--border))' },
})

export function DirectionsButton({ address, onTicket = false, full = false, minHeight = 40, testId = 'directions' }: { address: string; onTicket?: boolean; full?: boolean; minHeight?: number; testId?: string }) {
  const l = look(onTicket, full, minHeight)
  return <a href={mapsHref(address)} target="_blank" rel="noopener noreferrer" data-testid={testId} onClick={e => e.stopPropagation()} {...l}>Directions</a>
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
  return <a href={href} download={`padeltech-${booking.date}.ics`} aria-label="Add to calendar" data-testid={testId} onClick={e => e.stopPropagation()} {...l}>Calendar</a>
}
