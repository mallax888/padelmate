'use client'

import { initialsOf } from '@/lib/club-map'

// The booking summary on the last screens of Book a court: a ticket for the game. The court is a white tile, the time is the
// hero, and under the tear line sit who is playing and what you pay. One colour for every amount: white.
const FACE = 'linear-gradient(160deg, #2c5fc4, #1d3f8d)'
const INK = '#ffffff'
const SOFT = '#cfe0ff'
// The white square court tile used on every ticket. `size` is the tile's width in pixels.
export function CourtTile({ name, size = 78 }: { name: string; size?: number }) {
  const bare = name.replace(/^court\s*/i, '').trim()
  const short = bare.length > 0 && bare.length <= 3 ? bare : bare.slice(0, 1).toUpperCase()
  const k = size / 78
  return (
    <div className="shrink-0 flex flex-col items-center justify-center" aria-hidden
      style={{ width: size, height: size, borderRadius: size >= 60 ? 20 : 16, background: '#ffffff', color: '#1d3f8d', boxShadow: '0 2px 0 rgba(0,0,0,0.2)' }}>
      <span className="font-black" style={{ fontSize: Math.max(9, 12 * k), color: '#5b6675' }}>Court</span>
      <span className="font-black leading-[0.95]" style={{ fontSize: (short.length > 2 ? 26 : 36) * k }} data-testid="ticket-court">{short}</span>
    </div>
  )
}
const Ball = CourtTile

export function Avatars({ names, plus = false, size = 38 }: { names: string[]; plus?: boolean; size?: number }) {
  const shown = names.slice(0, 3)
  return (
    <span className="flex shrink-0">
      {shown.map((n, i) => (
        <span key={i} className="flex items-center justify-center rounded-full font-black"
          style={{ width: size, height: size, fontSize: size < 32 ? 9 : 11, marginLeft: i ? -5 : 0, border: '2px solid #2352b3', background: i === 0 ? '#ffffff' : '#d4f53c', color: i === 0 ? '#1d3f8d' : '#17240a' }}>{initialsOf(n)}</span>
      ))}
      {plus && (
        <span aria-hidden className="flex items-center justify-center rounded-full font-black"
          style={{ width: size, height: size, fontSize: size < 32 ? 12 : 14, marginLeft: shown.length ? -5 : 0, border: '2px dashed #ffffff88', color: '#ffffff' }}>+</span>
      )}
    </span>
  )
}

export default function BookingTicket({ courtName, dateLabel, time, endTime, lengthLabel, venueName, venueInside, you, friends, who, weekly, priceLabel, price, onEdit, onChangeVenue, onChangePlayers, onChangeWeekly, courtPicked, onChangeCourt, openPlay, action }: {
  courtName: string; dateLabel: string; time: string; endTime: string; lengthLabel: string; venueName: string
  // venueInside: the club sits on the ticket under the tear line (used on "You're booked!", where nothing else goes there)
  venueInside?: boolean
  you: string; friends: string[]
  // who: undefined while the question is still open, otherwise the words for the line ("You + Jonesy", "Just you")
  who?: string; weekly?: string
  priceLabel: string; price: string
  onEdit?: () => void; onChangeVenue?: () => void; onChangePlayers?: () => void; onChangeWeekly?: () => void
  // courtPicked: the player chose this court (rather than it being assigned). onChangeCourt: offered where there is a choice.
  courtPicked?: boolean; onChangeCourt?: () => void
  // openPlay: other members can take a spare spot in this game.
  openPlay?: boolean
  // action: a button at the right of the top row ("Tell your group" on "You're booked!", on a computer)
  action?: React.ReactNode
}) {
  const bare = courtName.replace(/^court\s*/i, '').trim()
  const named = !(bare.length > 0 && bare.length <= 3)
  return (
    <div data-testid="answered-booking">
      <div className="relative" style={{ color: INK, background: FACE, borderRadius: 24 }}>
        <div className="flex items-center gap-4 px-5 pt-5 pb-5">
          <Ball name={courtName} />
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-bold truncate" style={{ color: SOFT }}>{named ? `${courtName}, ` : ''}{dateLabel}</div>
            <div className="font-black leading-none" style={{ fontSize: 40, letterSpacing: '-0.03em' }} data-testid="ticket-time">{time}</div>
            <div className="text-[15px] font-bold mt-1.5" style={{ color: SOFT }}>until {endTime}, {lengthLabel}</div>
          </div>
          {action}
        </div>
        <div className="relative" style={{ height: 0 }} aria-hidden>
          <div style={{ position: 'absolute', left: 20, right: 20, top: -1, borderTop: '2px dashed #ffffff55' }} />
          <span style={{ position: 'absolute', left: -13, top: -13, width: 26, height: 26, borderRadius: 13, background: 'var(--bg-base)' }} />
          <span style={{ position: 'absolute', right: -13, top: -13, width: 26, height: 26, borderRadius: 13, background: 'var(--bg-base)' }} />
        </div>
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-4" style={{ minHeight: 94 }}>
          <div className="min-w-0 flex flex-col gap-1.5 items-start">
            {who !== undefined && (
              <button type="button" onClick={onChangePlayers} aria-label="Change Playing with" data-testid="answered-players" className="flex items-center gap-2.5 text-left min-w-0">
                <Avatars names={[you, ...friends]} />
                <span className="text-[15px] font-extrabold truncate">{who}</span>
              </button>
            )}
            {venueInside && (
              <span data-testid="ticket-venue" className="flex items-center gap-2 text-[15px] font-extrabold min-w-0 max-w-full">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flexShrink: 0, color: SOFT }}><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
                <span className="min-w-0 leading-tight">{venueName}</span>
              </span>
            )}
            {openPlay && <span data-testid="ticket-open-play" className="text-[12.5px] font-semibold" style={{ color: SOFT }}>Open play is on</span>}
            {weekly !== undefined && (
              <button type="button" onClick={onChangeWeekly} aria-label="Change Every week" data-testid="answered-regular" className="text-[12.5px] font-semibold text-left" style={{ color: SOFT }}>{weekly}</button>
            )}
          </div>
          <div className="text-right shrink-0">
            <div className="text-[13px] font-bold" style={{ color: SOFT }}>{priceLabel}</div>
            <div className="price-figure leading-[1.05]" style={{ fontSize: 30 }} data-testid="ticket-price">{price}</div>
          </div>
        </div>
      </div>
      {!venueInside && <div className="flex items-center justify-between gap-3 px-1.5 pt-2.5">
        <span className="text-[13px] min-w-0 leading-snug" style={{ color: 'var(--text-muted)' }}>
          {onChangeVenue
            ? <button type="button" onClick={onChangeVenue} aria-label="Change Where" data-testid="answered-where" className="font-semibold text-left">{venueName}</button>
            : venueName}
          {courtPicked ? <span data-testid="court-picked" style={{ color: 'var(--go-text)', fontWeight: 800 }}>{' · your pick'}</span> : null}
        </span>
        {onChangeCourt && (
          <button type="button" onClick={onChangeCourt} aria-label="Change court" data-testid="change-court" className="text-[13px] font-extrabold rounded-full px-3.5 py-1.5 shrink-0 ml-auto"
            style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>Change court</button>
        )}
        {onEdit && (
          <button type="button" onClick={onEdit} aria-label="Change Your booking" className="text-[13px] font-extrabold rounded-full px-3.5 py-1.5 shrink-0"
            style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>Change</button>
        )}
      </div>}
    </div>
  )
}
