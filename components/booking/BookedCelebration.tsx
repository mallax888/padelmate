'use client'

import BookingTicket from '@/components/booking/BookingTicket'
import { useOrigin } from '@/lib/use-origin'
import { PadelBall } from '@/components/ui/BrandMark'

// "You're booked!": shown on My bookings when Stripe sends the player back after paying. The ball drops, squashes, bounces
// twice more, and then the tick draws itself. No confetti and no sound. With reduced motion the ball just sits there, ticked.
// One thing worth doing next, Tell your group on WhatsApp: on the ticket on a computer, full width under it on a phone. (Calendar,
// Directions and Chat are in the booking itself, in the list below.) A small ✕ puts the card away. There's no "Done" button: it did nothing a player needed.
export default function BookedCelebration({ firstName, ticket, onDone, shareText }: {
  firstName: string
  /** The WhatsApp message, given the site's address (https://…) so its link opens. */
  shareText?: ((origin: string) => string) | null
  ticket: { courtName: string; dateLabel: string; time: string; endTime: string; lengthLabel: string; venueName: string; you: string; price: string } | null
  onDone: () => void
}) {
  const origin = useOrigin()
  const tell = (className: string, minHeight: number) => shareText ? (
    <a href={`https://wa.me/?text=${encodeURIComponent(shareText(origin))}`} target="_blank" rel="noopener noreferrer" data-testid="booked-share"
      className={`btn-main btn-main-lime inline-flex items-center justify-center gap-2 whitespace-nowrap ${className}`} style={{ minHeight }}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
      Tell your group</a>
  ) : null
  return (
    <section data-testid="booked-celebration" aria-label="Booking confirmed" className="relative flex flex-col items-center text-center mb-5 max-sm:-mt-3">
      <button type="button" onClick={onDone} data-testid="booked-done" aria-label="Hide this" className="absolute right-0 top-0 grid place-items-center rounded-full"
        style={{ width: 36, height: 36, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
      <style>{`
        @keyframes pc-drop{0%{transform:translateY(-120px) scale(1,1);opacity:0;animation-timing-function:ease-in}6%{opacity:1}26%{transform:translateY(0) scale(1,1)}30%{transform:translateY(6px) scale(1.22,.74);animation-timing-function:ease-out}38%{transform:translateY(-46px) scale(.95,1.06);animation-timing-function:ease-in}48%{transform:translateY(0) scale(1.1,.88)}53%{transform:translateY(0) scale(1,1);animation-timing-function:ease-out}60%{transform:translateY(-16px) scale(.99,1.02);animation-timing-function:ease-in}68%,100%{transform:translateY(0) scale(1,1)}}
        @keyframes pc-shadow{0%{transform:scaleX(.3);opacity:.05}26%{transform:scaleX(1);opacity:.35}38%{transform:scaleX(.7);opacity:.2}48%{transform:scaleX(1);opacity:.35}60%{transform:scaleX(.88);opacity:.28}68%,100%{transform:scaleX(1);opacity:.32}}
        @keyframes pc-draw{0%,66%{stroke-dashoffset:60}82%,100%{stroke-dashoffset:0}}
        @keyframes pc-rise{0%{transform:translateY(12px);opacity:0}100%{transform:none;opacity:1}}
        .pc-ball{animation:pc-drop 2.4s both}.pc-shadow{animation:pc-shadow 2.4s both}.pc-tick{stroke-dasharray:60;stroke-dashoffset:60;animation:pc-draw 2.4s both}
        .pc-title{animation:pc-rise .5s 1.5s ease-out both}.pc-ticket{animation:pc-rise .5s 1.8s ease-out both}
        @media (prefers-reduced-motion:reduce){.pc-ball,.pc-shadow,.pc-title,.pc-ticket{animation:none}.pc-tick{animation:none;stroke-dashoffset:0}}
      `}</style>
      {/* Smaller on a phone, so Tell your group shows without scrolling. */}
      <div className="relative max-sm:[zoom:0.74]" style={{ width: 108, height: 124, marginTop: 6 }}>
        <div className="pc-ball" style={{ width: 96, height: 96, margin: '0 auto' }} aria-hidden>
          <PadelBall size={96} tick tickClassName="pc-tick" />
        </div>
        <div className="pc-shadow" style={{ position: 'absolute', left: 14, right: 14, top: 108, height: 10, borderRadius: '50%', background: '#000' }} aria-hidden />
      </div>
      <div className="pc-title">
        <h2 className="text-[30px] font-black leading-tight" style={{ letterSpacing: '-0.03em', color: 'var(--text-primary)' }}>You&apos;re booked!</h2>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>See you on court{firstName ? `, ${firstName}` : ''}</p>
      </div>
      {ticket && (
        <div className="pc-ticket w-full mt-3.5 sm:mt-5 text-left">
          <BookingTicket courtName={ticket.courtName} dateLabel={ticket.dateLabel} time={ticket.time} endTime={ticket.endTime} lengthLabel={ticket.lengthLabel}
            venueName={ticket.venueName} venueInside={!!ticket.venueName} you={ticket.you} friends={[]} priceLabel="You paid" price={ticket.price}
            action={shareText ? <div className="hidden sm:block shrink-0">{tell('px-5', 46)}</div> : undefined} />
        </div>
      )}
      {shareText && <div className={`pc-ticket w-full mt-3 ${ticket ? 'sm:hidden' : ''}`}>{tell('w-full', 48)}</div>}
    </section>
  )
}
