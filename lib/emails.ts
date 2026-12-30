import { resend, emailFrom } from '@/lib/resend'
import type { Special } from '@/lib/specials'
import { renderEmailShell, EMAIL_BRAND } from '@/lib/email-template'

export async function sendBookingConfirmationEmail({
  to,
  name,
  court,
  date,
  time,
  duration,
  paid,
  whole,
  note,
  appUrl,
  bookingId,
  specials = [],
  venueLabel: _venueLabel = 'PadelTech',
  venueName,
  cancelLine = 'Need to cancel? Log in at least 24 hours before your booking.',
}: {
  to: string
  name: string
  court: string
  date: string
  time: string
  duration: string
  /** What the booker paid themselves: their share when the court is split. */
  paid: string
  /** The whole court, only when they paid a share of it. */
  whole?: string
  /** Where it came from, e.g. "From your Padel Wallet". */
  note?: string
  appUrl: string
  /** So "See your booking" opens that booking, not the whole list. */
  bookingId?: string
  specials?: Special[]
  venueLabel?: string
  venueName?: string
  // The club's own rule, e.g. "Free cancellation until 48 hours before. After that, the payment is kept."
  cancelLine?: string
}) {
  const specialsHtml = specials.length === 0 ? '' : `
          <div style="margin-top:16px;padding:14px 16px;background:${EMAIL_BRAND.bg};border-radius:12px">
            <div style="font-size:13.5px;font-weight:700;color:${EMAIL_BRAND.primary};margin-bottom:4px">While you're there</div>
            ${specials.map(s => `
            <div style="font-size:14px;color:${EMAIL_BRAND.text};font-weight:600">${s.title} at ${s.partnerName}</div>
            <div style="font-size:12px;color:${EMAIL_BRAND.textMuted};margin-top:2px">${s.blurb}${s.howToRedeem ? ' — ' + s.howToRedeem : ''}</div>
            `).join('')}
          </div>`
  await resend.emails.send({
    from: emailFrom(),
    to,
    subject: `You're booked: ${court.split(' — ')[0]}, ${date} 🎾`,
    html: renderEmailShell({
      preheader: `${court.split(' — ')[0]} at ${venueName ?? 'the club'} · ${date}, ${time}`,
      heading: `You're on court, ${name.trim().split(/\s+/)[0].replace(/[<>&]/g, '')}!`,
      intro: 'Your game is booked. See you on court.',
      ticket: {
        kicker: venueName ?? 'Your booking',
        title: `${date}, ${time}`,
        sub: `${court.replace(/ — $/, '').replace(/ — (.)/, (_, c: string) => `, ${c.toLowerCase()}`)}, ${duration}`,
        rowLabel: 'You paid',
        rowSub: [whole && `Your share of ${whole}`, note].filter(Boolean).join('. ') || undefined,
        rowValue: paid,
      },
      extraHtml: specialsHtml,
      ctaText: 'See your booking',
      ctaUrl: `${appUrl}/mybookings${bookingId ? `?open=${bookingId}` : ''}`,
      note: cancelLine.replace(/[<>&]/g, ''),
      footer: '',
    }),
  })
}
