import { BOARD_DOT } from '@/lib/board-colours'
import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import QRCode from 'qrcode'
import { getVenue } from '@/lib/venues'
import { clubLinkUrl, shortLink } from '@/lib/club-link'
import { isClubLive } from '@/lib/live-clubs'
import { createAdminClient } from '@/lib/supabase-admin'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { Logo } from '@/components/ui/BrandMark'
import PrintButton from '@/components/club/PrintButton'
import BackLink from '@/components/ui/BackLink'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Desk guide | PadelTech' }

const INK = '#0f151c', MUTED = '#4A5663', BLUE = '#2f5fb8', LINE = 'rgba(15,21,28,.12)', SOFT = '#F1F3F6'
const display = { fontFamily: 'var(--font-display), Manrope, sans-serif' } as const

type Step = { title: string; text: string; where?: string; colours?: boolean }

function Column({ label, steps }: { label: string; steps: Step[] }) {
  return (
    <div>
      <div style={{ ...display, fontSize: 11.5, fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase', color: BLUE, marginBottom: 8 }}>{label}</div>
      {steps.map((s, i) => (
        <div key={s.title} style={{ display: 'grid', gridTemplateColumns: '30px 1fr', gap: 10, padding: '10px 0', borderTop: `1px solid ${LINE}` }}>
          <span style={{ ...display, width: 26, height: 26, borderRadius: 99, background: INK, color: '#fff', fontSize: 13, fontWeight: 800, display: 'grid', placeItems: 'center' }}>{i + 1}</span>
          <div>
            <b style={{ ...display, display: 'block', fontSize: 15, fontWeight: 800 }}>{s.title}</b>
            <p style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.45, marginTop: 2 }}>{s.text}</p>
            {s.colours && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 6, fontSize: 12.5, fontWeight: 700, color: MUTED }}>
                {([['Booked', BOARD_DOT.booked], ['Open play', BOARD_DOT.open], ['Blocked', BOARD_DOT.blocked], ['Not paid', BOARD_DOT.owe]] as const).map(([t, c]) => (
                  <span key={t}><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 99, background: c, marginRight: 5, verticalAlign: -1 }} />{t}</span>
                ))}
              </div>
            )}
            {s.where && <span style={{ display: 'inline-block', marginTop: 5, background: SOFT, border: `1px solid ${LINE}`, borderRadius: 8, padding: '2px 8px', fontSize: 11.5, fontWeight: 600 }}>{s.where}</span>}
          </div>
        </div>
      ))}
    </div>
  )
}

// A4 desk guide for a club: what the owner sets up, what the front desk does each shift, and how players book, with
// the club's QR code. Like the door poster it carries only public things, so anyone with the link can open it.
export default async function DeskSheet({ params }: { params: { slug: string } }) {
  if (!(await isClubLive(params.slug))) notFound()
  const venue = getVenue(params.slug)!
  const host = headers().get('host')
  const origin = process.env.NEXT_PUBLIC_APP_URL || (host ? `https://${host}` : '')
  const site = origin.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const svg = await QRCode.toString(clubLinkUrl(origin, venue.slug), { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })
  // The PAY button example shows the club's own price for an hour on its cheapest court.
  const { data: courts } = await (createAdminClient() as any).from('courts').select('price_per_hour').eq('venue_slug', venue.slug).eq('is_active', true)
  const prices = ((courts ?? []) as any[]).map(c => Number(c.price_per_hour)).filter(n => n > 0)
  const example = prices.length ? formatPrice(Math.min(...prices), currencyForVenueSlug(venue.slug)) : null

  const owner: Step[] = [
    { title: 'Log in', text: 'Use the email you were set up with.', where: `${site}/club/login` },
    { title: 'Check courts, prices and hours', text: 'Peak and off-peak prices, opening times, cancellation rules.', where: 'Menu › Club settings' },
    { title: 'Invite your managers', text: 'They get their own log in. They run the club and see its takings.', where: 'Menu › Team' },
    { title: 'Each month', text: 'Your report arrives by email on the 1st. Ideas shows price ideas you can try for 4 weeks.', where: 'Menu › Monthly report' },
  ]
  const desk: Step[] = [
    { title: 'Start on Today', text: 'Needs attention shows anything to sort out. Next up shows who is arriving.', where: 'Menu › Today' },
    { title: 'Use the Board', text: 'Every court, every hour. Drag a booking to move it. Block time to close a court.', where: 'Menu › Board', colours: true },
    { title: 'Someone at the counter?', text: 'They book on their own phone: point them to the QR code below. It takes a minute.', where: 'QR code, below' },
    { title: 'Nobody came?', text: "Tap the booking and press Didn't turn up.", where: 'Board › tap the booking' },
  ]

  return (
    <main style={{ background: '#1c2025', minHeight: '100vh', padding: 16 }} className="sheet-wrap">
      <style>{`@page{size:A4;margin:0}@media print{.sheet-wrap{background:#fff!important;padding:0!important}.no-print{display:none!important}.sheet{width:210mm!important;min-height:297mm!important;border-radius:0!important;box-shadow:none!important}}`}</style>
      <div className="no-print" style={{ maxWidth: 760, margin: '0 auto 10px' }}><BackLink fallback="/admin/starter" /></div>
      <div className="no-print" style={{ textAlign: 'center', marginBottom: 14 }}><PrintButton label="Print the desk guide" testId="desk-sheet-print" /></div>
      <div className="sheet" data-testid="desk-sheet" style={{ width: 'min(100%, 794px)', margin: '0 auto', background: '#fff', color: INK, borderRadius: 12, padding: 'clamp(20px,5vw,44px) clamp(18px,5vw,48px)', display: 'flex', flexDirection: 'column', fontFamily: 'var(--font-body), sans-serif' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottom: `3px solid ${INK}`, paddingBottom: 14 }}>
          <Logo height={44} tone="light" />
          <div style={{ textAlign: 'right' }}>
            <div style={{ ...display, fontSize: 17, fontWeight: 800 }} data-testid="desk-sheet-club">{venue.name}</div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: MUTED }}>Desk guide</div>
          </div>
        </div>
        <h1 style={{ ...display, border: 0, padding: 0, color: INK, fontSize: 'clamp(26px,5vw,34px)', lineHeight: 1.1, fontWeight: 800, marginTop: 20 }}>Running your club on PadelTech</h1>
        <p style={{ color: MUTED, fontSize: 14.5, marginTop: 6 }}>Keep this by the desk. Everything below takes a minute or less.</p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 22, marginTop: 20 }}>
          <Column label="Investor · first day" steps={owner} />
          <Column label="Front desk · every shift" steps={desk} />
        </div>

        <div style={{ marginTop: 20, display: 'flex', flexWrap: 'wrap', gap: 20, background: SOFT, borderRadius: 18, padding: '18px 20px', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ flex: '1 1 260px' }}>
            <div style={{ ...display, fontSize: 11.5, fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase', color: BLUE }}>Players · how they book</div>
            <div style={{ ...display, fontSize: 19, fontWeight: 800, marginTop: 6 }}>Scan, pick a time, pay. Done.</div>
            <ol style={{ margin: '8px 0 0 18px', fontSize: 13, color: MUTED, lineHeight: 1.7, listStyle: 'decimal' }}>
              <li>Scan the code or open the club link.</li>
              <li>Pick a court and a time.</li>
              <li>Pay with the blue {example
                ? <span style={{ ...display, display: 'inline-block', background: '#2c5fc4', color: '#fff', borderRadius: 9, padding: '1px 9px', fontSize: 12, fontWeight: 800 }}>PAY {example} →</span>
                : 'PAY'} button, or split it with friends.</li>
              <li>They get a reminder before they play.</li>
            </ol>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ width: 148, height: 148, background: '#fff', borderRadius: 12, border: `1px solid ${LINE}`, padding: 11 }} data-testid="desk-sheet-qr" dangerouslySetInnerHTML={{ __html: svg.replace('<svg ', '<svg style="width:100%;height:100%;display:block" ') }} />
            <div style={{ fontSize: 12, fontWeight: 700, marginTop: 6 }} data-testid="desk-sheet-link">{shortLink(origin, venue.slug)}</div>
          </div>
        </div>

        <div style={{ marginTop: 'auto', paddingTop: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', borderTop: `1px solid ${LINE}`, paddingTop: 12, fontSize: 12.5, color: MUTED }}>
            <span>Stuck? <b style={{ color: INK }}>{site}/contact</b></span>
            <span>PadelTech</span>
          </div>
        </div>
      </div>
    </main>
  )
}
