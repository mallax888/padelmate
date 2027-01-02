'use client'
// "Invite a mate" from Home. Tapping a dashed seat asks the server for a link: a seat already waiting for a friend
// (they pay their share, as planned when booking) or, on a court you've paid for in full, a free one (they just join).
// Then the usual WhatsApp / Email / Copy link buttons, right here, with no trip to My bookings.
import { useState, type ReactNode } from 'react'
import Sheet from '@/components/ui/Sheet'
import InviteShare from '@/components/invites/InviteShare'
import { useSlowNote } from '@/lib/slow-note'

export type InviteInfo = { bookingId: string; court: string; venueName: string; when: string; currency: string }

type Seat = { token: string; free: boolean; share: number }

export function useInviteMate(info: InviteInfo | null) {
  const [open, setOpen] = useState(false)
  const [seat, setSeat] = useState<Seat | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const start = async () => {
    if (!info) return
    setOpen(true); setError(null)
    if (seat) return
    setBusy(true)
    const res = await fetch('/api/invites/seat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: info.bookingId }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (res?.ok && body.token) setSeat({ token: body.token, free: !!body.free, share: Number(body.share) || 0 })
    else setError(body.error ?? 'Could not make the invite. Check your connection and try again.')
  }
  const close = () => setOpen(false)
  useSlowNote(open && busy, 'Making your link…')
  const sheet = open && info && !busy ? (
    <Sheet title={seat?.free === false ? 'Send them their spot' : 'Bring a mate along'} onClose={close} action="Done" onAction={close} testId="invite-mate-sheet">
      <p className="text-[14px] mt-3" style={{ color: 'var(--text-muted)' }}>
        {error ? error
          : seat?.free ? `It's on you: you've paid for the court, so your mate joins free and shows up on it. ${info.court} · ${info.when}.`
          : seat ? `This spot was set up when you booked. They pay their share (${new Intl.NumberFormat('en-NZ', { style: 'currency', currency: info.currency.toUpperCase() }).format(seat.share)}) when they join.`
          : ''}
      </p>
      {seat && !error && (
        <div className="mt-4" data-testid="invite-mate-share">
          <InviteShare token={seat.token} court={info.court} venueName={info.venueName} when={info.when} free={seat.free}
            amount={seat.free ? undefined : new Intl.NumberFormat('en-NZ', { style: 'currency', currency: info.currency.toUpperCase() }).format(seat.share)} />
        </div>
      )}
    </Sheet>
  ) : null
  return { start, sheet }
}

// The phone ticket's faces: tapping them opens the same sheet.
export function InviteMateButton({ info, label, children }: { info: InviteInfo | null; label: string; children: ReactNode }) {
  const { start, sheet } = useInviteMate(info)
  return (
    <>
      <button type="button" onClick={start} aria-label={label} data-testid="invite-mate">{children}</button>
      {sheet}
    </>
  )
}
