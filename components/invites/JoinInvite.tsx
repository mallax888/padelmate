'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { formatPrice } from '@/lib/currency'
import { forgetInvite, rememberInvite } from '@/lib/return-to'
import type { InvitePreview } from '@/lib/invites'
import PayButton from '@/components/ui/PayButton'
import BackLink from '@/components/ui/BackLink'
import { BallIcon, StatusDot } from '@/components/ui/Icons'
import { HOLD_MINUTES, spotsLeftLine } from '@/lib/first-come'
import type { SpotView } from '@/lib/first-come-server'

const SPLIT_WORD: Record<number, string> = { 2: 'half', 3: 'a third', 4: 'a quarter' }

export type JoinState = 'open' | 'claimed' | 'expired' | 'cancelled' | 'invalid' | 'unavailable'

const display = { fontFamily: 'var(--font-display), Manrope, sans-serif' } as const

export default function JoinInvite({ token, state, preview, signedIn, isOwnBooking, alreadyJoined, unpaidSplitId = null, firstCome = false, spots = null }: {
  // First come, first serve (079): paying takes the spot. spots: who's in and how many are left.
  firstCome?: boolean
  spots?: SpotView | null
  token: string
  state: JoinState
  preview: InvitePreview | null
  signedIn: boolean
  isOwnBooking: boolean
  alreadyJoined: boolean
  // The seat is theirs but still unpaid.
  unpaidSplitId?: string | null
}) {
  const router = useRouter()
  const [joining, setJoining] = useState(false)
  const [paying, setPaying] = useState(false)

  // Someone who isn't signed in has to leave this page to make an account, and
  // the confirmation email brings them back to a page that has never heard of
  // this link. Remembering it in a cookie is what lets sign-up, email
  // confirmation and onboarding all end up back here. Anywhere that isn't an
  // open invite waiting on a sign-in, it is forgotten, so a stale link can't
  // pull someone off to a dead page every time they log in.
  useEffect(() => {
    if (state === 'open' && !signedIn && !isOwnBooking) rememberInvite(token)
    else forgetInvite()
  }, [state, signedIn, isOwnBooking, token])

  const next = encodeURIComponent(`/join/${token}`)

  // Opens the card payment for the seat. Used straight after joining and again
  // for someone who joined earlier and never paid.
  const startPayment = async (splitId: string): Promise<boolean> => {
    if (!preview) return false
    try {
      const res = await fetch('/api/pay-split', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          splitId,
          courtName: preview.courtName,
          date: preview.dateLabel,
          time: preview.timeLabel.split('–')[0],
          invitedByName: preview.organiserName,
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.url) {
        toast.error(body.error ?? 'Could not open the payment page.')
        return false
      }
      window.location.href = body.url
      return true
    } catch {
      toast.error('Could not open the payment page. Check your connection and try again.')
      return false
    }
  }

  const join = async () => {
    setJoining(true)
    try {
      const res = await fetch('/api/invites/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(body.error ?? 'Could not join the game.')
        setJoining(false)
        // The invite may have just been taken, cancelled or started: show the
        // page for what it is now rather than leave a button that can't work.
        router.refresh()
        return
      }
      forgetInvite()
      // A free seat: the court is already paid for, so they're simply in.
      if (preview?.free) {
        toast.success(`You're in! See you on court.`, { duration: 5000 })
        router.push('/mybookings')
        router.refresh()
        return
      }
      // The seat is theirs now. Go straight on to paying for it; if the payment
      // page can't be opened, My bookings has the same Pay button.
      if (body.splitId && await startPayment(body.splitId)) return
      toast("You're in! Pay your share from My bookings to lock in your spot.", { duration: 6000 })
      router.push('/mybookings')
      router.refresh()
    } catch {
      toast.error('Could not join the game. Check your connection and try again.')
      setJoining(false)
    }
  }

  // First come, first serve: hold a spot and go to Stripe's page. Paying is what takes it.
  const payAndJoin = async () => {
    setJoining(true)
    try {
      const res = await fetch('/api/invites/pay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      const body = await res.json().catch(() => ({}))
      if (res.ok && body.url) { forgetInvite(); window.location.href = body.url; return }
      if (res.ok && body.joined) { forgetInvite(); toast.success("You're in! See you on court.", { duration: 5000 }); router.push('/mybookings'); router.refresh(); return }
      toast.error(body.error ?? 'Could not open the payment page.')
      setJoining(false)
      router.refresh()
    } catch {
      toast.error('Could not open the payment page. Check your connection and try again.')
      setJoining(false)
    }
  }

  const pay = async () => {
    if (!unpaidSplitId) return
    setPaying(true)
    const started = await startPayment(unpaidSplitId)
    if (!started) setPaying(false)
  }

  const organiser = preview?.organiserName ?? 'Your friend'

  // Everything that isn't "here is a spot you can take" is a short message with
  // one way out.
  const message = (() => {
    if (state === 'invalid') {
      return { title: "This invite link isn't valid", text: "Check you've copied the whole link, or ask your friend to send it again." }
    }
    if (state === 'unavailable') {
      return { title: "Invites aren't ready yet", text: 'Please try this link again shortly.' }
    }
    if (state === 'cancelled') {
      return { title: 'This booking was cancelled', text: `${organiser} cancelled this court, so there's nothing to join.` }
    }
    if (state === 'expired') {
      return { title: 'This game has already started', text: `Ask ${organiser} about the next one.` }
    }
    if (isOwnBooking) {
      return { title: 'This is your own invite', text: 'Send this link to a friend and they can take the spot. Open it on their phone, not yours.' }
    }
    if (state === 'claimed') {
      return alreadyJoined
        ? { title: "You're in this game", text: `${organiser} has your spot at ${preview?.courtName}, ${preview?.venueName} on ${preview?.dateLabel}.` }
        : firstCome
          ? { title: 'Game full', text: `All the spots went. Ask ${organiser} about the next one.` }
          : { title: 'This spot has been taken', text: `Someone else got there first. Ask ${organiser} to send you another link.` }
    }
    return null
  })()

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10"
      style={{ background: 'radial-gradient(circle at 50% 0%, var(--brand-primary-muted), var(--bg-base) 60%)' }}>
      <div className="w-full max-w-sm">
        <div className="mb-4"><BackLink /></div>
        <div className="flex items-center justify-center gap-2.5 mb-7">
          <span className="inline-flex items-center justify-center rounded-full"
            style={{ width: 40, height: 40, background: 'var(--brand-primary)', boxShadow: 'var(--glow-primary)', color: '#ffffff' }}><BallIcon size={22} /></span>
          <span className="text-xl font-extrabold tracking-tight" style={{ ...display, color: 'var(--text-primary)' }}>PadelTech</span>
        </div>

        <div className="rounded-2xl p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
          {message ? (
            <div className="text-center py-3">
              {firstCome && spots && state === 'claimed' && !alreadyJoined && preview ? (
                <div className="text-left mb-4"><SpotTicket preview={preview} spots={spots} organiser={organiser} /></div>
              ) : (
                <div className="mx-auto mb-3 grid place-items-center rounded-full" style={{ width: 52, height: 52, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}><BallIcon size={24} /></div>
              )}
              {firstCome && state === 'claimed' && !alreadyJoined
                ? <div className="flex justify-center mb-1.5" data-testid="fc-full"><span className="text-xl" style={display}><StatusDot kind="paid" text={message.title} /></span></div>
                : <div className="text-xl font-extrabold mb-1.5" style={{ ...display, color: 'var(--text-primary)' }}>{message.title}</div>}
              <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>{message.text}</p>
              {unpaidSplitId && preview && (
                <PayButton className="mt-5" amount={formatPrice(preview.share, preview.currency)} onClick={pay} busy={paying} testId="invite-pay" />
              )}
              {firstCome && state === 'claimed' && !alreadyJoined && (
                <Link href="/find-a-game" className="mt-5 flex items-center justify-center rounded-full py-3.5 text-[15px] font-extrabold" style={{ background: '#d4f53c', color: '#17240a' }} data-testid="fc-find">Find another game</Link>
              )}
              <Link href={signedIn ? '/mybookings' : '/'}
                className={`${unpaidSplitId || (firstCome && state === 'claimed' && !alreadyJoined) ? 'mt-2' : 'mt-5'} flex items-center justify-center rounded-xl py-3 text-sm font-bold`}
                style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                {signedIn ? 'My bookings' : 'Go to PadelTech'}
              </Link>
            </div>
          ) : preview && firstCome && spots ? (
            <div data-testid="fc-open">
              <SpotTicket preview={preview} spots={spots} organiser={organiser} />
              {spots.open > 0 ? (
                <div className="mt-4" data-testid="fc-left"><StatusDot kind="owe" text={`${spotsLeftLine(spots.open)} · first come, first serve`} /></div>
              ) : (
                <div className="mt-4" data-testid="fc-busy">
                  <StatusDot kind="none" text="The last spots are being paid for" />
                  <p className="text-[12.5px] mt-1" style={{ color: 'var(--text-muted)' }}>If someone doesn&apos;t finish paying, a spot opens again within {HOLD_MINUTES} minutes.</p>
                  <button type="button" onClick={() => router.refresh()} className="mt-2 text-[13px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>Check again</button>
                </div>
              )}
              <div className="flex items-end justify-between mt-3" data-testid="invite-share">
                <span className="text-sm" style={{ color: 'var(--text-muted)' }}>Your spot</span>
                <span className="text-[30px] leading-none font-extrabold" style={{ ...display, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>{formatPrice(preview.share, preview.currency)}</span>
              </div>
              {signedIn ? (
                spots.open > 0 && <PayButton className="mt-4" label="Pay & join" amount={formatPrice(preview.share, preview.currency)} onClick={payAndJoin} busy={joining} testId="invite-join" />
              ) : (
                <div className="mt-4 space-y-2">
                  <Link href={`/auth/signup?next=${next}`} className="flex items-center justify-center w-full rounded-xl py-3.5 text-base font-extrabold" style={{ background: '#d4f53c', color: '#17240a' }}>Create an account to join</Link>
                  <Link href={`/auth/login?next=${next}`} className="flex items-center justify-center w-full rounded-xl py-3 text-sm font-bold" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>I already have an account</Link>
                </div>
              )}
              <p className="text-xs text-center mt-3" style={{ color: 'var(--text-subtle)' }}>
                {signedIn ? `Paying takes your spot. It's held for ${HOLD_MINUTES} minutes while you pay. If the game fills first, you won't be charged.` : 'Takes about a minute. Paying is what takes your spot.'}
              </p>
            </div>
          ) : preview && (
            <>
              <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--brand-primary-text)' }}>You&apos;re invited</div>
              <div className="text-[26px] leading-tight font-extrabold mt-1.5" style={{ ...display, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
                {organiser} saved you a spot
              </div>

              <div className="rounded-xl mt-4 px-4 py-3 space-y-2" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}>
                {[
                  ['Where', `${preview.venueName}${preview.region ? `, ${preview.region}` : ''}`],
                  ['Court', preview.courtName],
                  ['When', `${preview.dateLabel} · ${preview.timeLabel}`],
                  ...(preview.free ? [['Cost', `Nothing to pay · it's on ${organiser}`]] : preview.seatCount > 1 ? [['Split', `${preview.seatCount} ways · ${SPLIT_WORD[preview.seatCount] ?? `1/${preview.seatCount}`} of the ${formatPrice(preview.price, preview.currency)} court`]] : []),
                ].map(([label, value]) => (
                  // The split sits on its own line under the game's details: why the share is what it is. The amount
                  // itself is on the PAY button, once.
                  <div key={label} className={`flex items-start justify-between gap-4 text-sm${(label === 'Split' || label === 'Cost') ? ' pt-2' : ''}`} style={(label === 'Split' || label === 'Cost') ? { borderTop: '1px solid var(--border)' } : undefined} data-testid={label === 'Split' ? 'invite-split' : undefined}>
                    <span style={{ color: 'var(--text-subtle)' }}>{label}</span>
                    <span className="text-right font-semibold" style={{ color: 'var(--text-primary)' }}>{value}</span>
                  </div>
                ))}
              </div>

              {!signedIn && !preview.free && <div className="flex items-end justify-between mt-4" data-testid="invite-share">
                <span className="text-sm" style={{ color: 'var(--text-muted)' }}>Your share</span>
                <span className="text-[34px] leading-none font-extrabold" style={{ ...display, color: 'var(--text-primary)', letterSpacing: '-0.03em' }}>
                  {formatPrice(preview.share, preview.currency)}
                </span>
              </div>}

              {signedIn && preview.free ? (
                <button type="button" onClick={join} disabled={joining} className="btn-main btn-main-lime mt-5" style={{ borderRadius: 16 }} data-testid="invite-join">{joining ? 'Joining…' : 'Join the game'}</button>
              ) : signedIn ? (
                <PayButton className="mt-5" amount={formatPrice(preview.share, preview.currency)} onClick={join} busy={joining} busyText="Joining…" testId="invite-join" />
              ) : (
                <div className="mt-5 space-y-2">
                  <Link href={`/auth/signup?next=${next}`}
                    className="flex items-center justify-center w-full rounded-xl py-3.5 text-base font-extrabold"
                    style={{ background: '#d4f53c', color: '#17240a' }}>
                    Create an account to join
                  </Link>
                  <Link href={`/auth/login?next=${next}`}
                    className="flex items-center justify-center w-full rounded-xl py-3 text-sm font-bold"
                    style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                    I already have an account
                  </Link>
                </div>
              )}
              <p className="text-xs text-center mt-3" style={{ color: 'var(--text-subtle)' }}>
                {preview.free
                  ? `${organiser} has paid for the court, so there's nothing to pay.${signedIn ? '' : ' Takes about a minute.'}`
                  : signedIn
                  ? 'You join first, then pay by card on a secure page. Your spot is held once you pay.'
                  : 'Takes about a minute. Nothing is charged until you pay your share.'}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// The game as a ticket: when and where, and every spot as a name (or an open one).
function SpotTicket({ preview, spots, organiser }: { preview: InvitePreview; spots: SpotView; organiser: string }) {
  const empty = Math.max(0, spots.total + 1 - spots.names.length)
  return (
    <div className="rounded-[18px] p-4" style={{ background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', color: '#ffffff' }} data-testid="fc-ticket">
      <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: '#cfe0ff' }}>{preview.dateLabel} · {organiser}&apos;s game</div>
      <div className="font-black leading-none mt-1" style={{ fontSize: 34, letterSpacing: '-0.03em' }}>{preview.startLabel}</div>
      <div className="text-[12.5px] font-bold mt-1" style={{ color: '#cfe0ff' }}>{preview.timeLabel} · {preview.courtName} · {preview.venueName}</div>
      <div className="grid grid-cols-4 gap-1.5 mt-3">
        {spots.names.map((n, i) => (
          <span key={i} className="rounded-[10px] grid place-items-center text-[11.5px] font-extrabold truncate px-1" style={{ height: 34, background: 'rgba(255,255,255,.22)' }} data-testid="fc-taken">{n}</span>
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <span key={`o${i}`} className="rounded-[10px] grid place-items-center text-[11.5px] font-extrabold" style={{ height: 34, border: '1.5px dashed rgba(255,255,255,.5)', color: '#cfe0ff' }} data-testid="fc-open-spot">{i < spots.held ? 'Paying…' : 'Open'}</span>
        ))}
      </div>
    </div>
  )
}
