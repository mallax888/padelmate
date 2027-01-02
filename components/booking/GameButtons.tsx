'use client'
// Directions and Calendar for a game: one look everywhere a game shows (Home on a phone and a computer, an opened
// booking in My bookings, "You're booked!"). Plain outlined pills with a small icon in the text colour (a compass, a calendar). `onTicket` is for the blue ticket,
// where they're white on blue; elsewhere they sit on a card.
import { buildBookingIcsDataUri } from '@/lib/ics'

const mapsHref = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
// Plain outlined pills; only the icon is coloured (Directions sky blue, Calendar violet; Edit, on Home, is amber).
// On the blue ticket they're all white (text and icon); on a card the icons follow light and dark mode.
const TICKET_ICON = { dir: '#ffffff', cal: '#ffffff' }
// `bar`: one part of GameBar below, the icon over the word and no outline of its own.
export const BAR_PART = { className: 'flex flex-col items-center justify-center gap-1 w-full px-1 text-[13px] font-extrabold whitespace-nowrap rounded-[16px]', style: { minHeight: 64, color: 'var(--text-primary)' } }
const look = (onTicket: boolean, full: boolean, minHeight: number, bar = false) => bar ? BAR_PART : ({
  className: `inline-flex items-center justify-center gap-[7px] text-[13px] font-extrabold rounded-full whitespace-nowrap transition-colors ${full ? 'w-full px-3' : 'px-4'}`,
  style: onTicket
    ? { minHeight, background: 'transparent', color: '#ffffff', border: '1.5px solid rgba(255,255,255,.38)' }
    : { minHeight, background: 'transparent', color: 'var(--text-primary)', border: '1.5px solid var(--border-strong, var(--border))' },
})
// One look for every game icon (Chat, Directions, Calendar, Edit, Hire): the same colour as the button's words.
const iconColour = (onTicket: boolean, kind: 'dir' | 'cal') => (onTicket ? TICKET_ICON[kind] : 'currentColor')
const ico = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
const Compass = ({ c, size = 16 }: { c: string; size?: number }) => <svg {...ico} width={size} height={size} stroke={c}><circle cx="12" cy="12" r="10" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" /></svg>
const CalIcon = ({ c, size = 16 }: { c: string; size?: number }) => <svg {...ico} width={size} height={size} stroke={c}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>

export function DirectionsButton({ address, onTicket = false, full = false, bar = false, minHeight = 40, testId = 'directions' }: { address: string; onTicket?: boolean; full?: boolean; bar?: boolean; minHeight?: number; testId?: string }) {
  const l = look(onTicket, full, minHeight, bar)
  return <a href={mapsHref(address)} target="_blank" rel="noopener noreferrer" data-testid={testId} onClick={e => e.stopPropagation()} {...l}><Compass c={iconColour(onTicket, 'dir')} size={bar ? 20 : 16} />Directions</a>
}

export function CalendarButton({ booking, courtLabel, venueAddress, onTicket = false, full = false, bar = false, minHeight = 40, testId = 'add-to-calendar' }: {
  booking: { id: string; date: string; start_time: string; end_time: string }
  courtLabel: string
  venueAddress: string
  onTicket?: boolean; full?: boolean; bar?: boolean; minHeight?: number; testId?: string
}) {
  const href = buildBookingIcsDataUri({
    uid: booking.id, title: `${courtLabel} — PadelTech`, description: 'Padel court booking', location: venueAddress,
    date: booking.date, startTime: booking.start_time, endTime: booking.end_time,
  })
  const l = look(onTicket, full, minHeight, bar)
  return <a href={href} download={`padeltech-${booking.date}.ics`} aria-label="Add to calendar" data-testid={testId} onClick={e => e.stopPropagation()} {...l}><CalIcon c={iconColour(onTicket, 'cal')} size={bar ? 20 : 16} />Calendar</a>
}

// An opened game's everyday buttons as one calm bar: Chat, Directions, Calendar. Used for your own games and the ones you joined.
export function GameBar({ chat, address, calendar, testId }: { chat?: React.ReactNode; address?: string; calendar?: Omit<Parameters<typeof CalendarButton>[0], 'bar' | 'full' | 'onTicket'>; testId?: string }) {
  const parts = [chat, address && <DirectionsButton address={address} bar />, calendar && <CalendarButton {...calendar} bar />].filter(Boolean)
  if (!parts.length) return null
  return (
    <div className="col-span-2 grid grid-flow-col auto-cols-fr rounded-[18px]" data-testid={testId} style={{ background: 'var(--bg-raised)' }}>
      {parts.map((part, i) => (
        <div key={i} className="relative min-w-0">
          {i > 0 && <span aria-hidden className="absolute left-0 top-3.5 bottom-3.5 w-px" style={{ background: 'var(--border-strong, var(--border))' }} />}
          {part}
        </div>
      ))}
    </div>
  )
}
