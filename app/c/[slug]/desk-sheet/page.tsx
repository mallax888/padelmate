import { BOARD_DOT } from '@/lib/board-colours'
import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import QRCode from 'qrcode'
import { getVenue } from '@/lib/venues'
import { clubLinkUrl, shortLink } from '@/lib/club-link'
import { isClubLive } from '@/lib/live-clubs'
import { Logo } from '@/components/ui/BrandMark'
import PrintButton from '@/components/club/PrintButton'
import BackLink from '@/components/ui/BackLink'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Desk guide | PadelTech' }

const INK = '#0f151c', MUTED = '#4A5663', BLUE = '#2f5fb8', LINE = 'rgba(15,21,28,.12)'
const display = { fontFamily: 'var(--font-display), Manrope, sans-serif' } as const

type Line = { title: string; text: string; colours?: boolean }
const DAILY: Line[] = [
  { title: 'Someone walks in', text: 'They scan the code below, pick a time and pay on their phone.' },
  { title: 'Players arrive', text: 'Today: tap Arrived beside their game.' },
  { title: 'Move a game', text: 'Board: tap the game, then Move this game. The players are told.' },
  { title: 'Cancel and refund', text: 'Board: tap the game, then Cancel this booking. The refund goes out by itself.' },
  { title: 'Nobody came', text: 'Board: tap the game, then Didn’t turn up. The payment is kept.' },
]
const SOMETIMES: Line[] = [
  { title: 'A player drops out', text: 'Board: tap the game, then Swap beside their name.' },
  { title: 'Keep an hour free', text: 'Board: tap Block a court, then pick the court and the time.' },
  { title: 'Close a court', text: 'Courts & prices: tap the court and turn off Open for booking.' },
  { title: 'Something is broken', text: 'Ball Boy keeps the list. Tap It’s sorted when it’s fixed.' },
  { title: 'Colours on the Board', text: '', colours: true },
]

function Column({ label, lines }: { label: string; lines: Line[] }) {
  return (
    <div>
      <h2 style={{ ...display, fontSize: 17, fontWeight: 800, color: BLUE, border: 0, padding: '0 0 8px' }}>{label}</h2>
      {lines.map(s => (
        <div key={s.title} style={{ padding: '11px 0', borderTop: `1px solid ${LINE}` }}>
          <b style={{ ...display, display: 'block', fontSize: 15.5, fontWeight: 800 }}>{s.title}</b>
          {s.text && <p style={{ fontSize: 14, color: MUTED, lineHeight: 1.45, marginTop: 2 }}>{s.text}</p>}
          {s.colours && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px 14px', marginTop: 5, fontSize: 14, color: MUTED }}>
              {([['Booked', BOARD_DOT.booked], ['Open play', BOARD_DOT.open], ['Blocked', BOARD_DOT.blocked], ['Not paid', BOARD_DOT.owe]] as const).map(([t, c]) => (
                <span key={t} style={{ whiteSpace: 'nowrap' }}><i style={{ display: 'inline-block', width: 11, height: 11, borderRadius: 99, background: c, marginRight: 6, verticalAlign: -1 }} />{t}</span>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// One A4 page to keep by the till: what the desk does every day and now and then, and the club's QR code for walk-ins.
// (Every answer with pictures is in the app: How do I…?, lib/guide.ts.) Like the door poster it carries only public things, so anyone with the link can open it.
export default async function DeskSheet({ params }: { params: { slug: string } }) {
  if (!(await isClubLive(params.slug))) notFound()
  const venue = getVenue(params.slug)!
  const host = headers().get('host')
  const origin = process.env.NEXT_PUBLIC_APP_URL || (host ? `https://${host}` : '')
  const site = origin.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const svg = await QRCode.toString(clubLinkUrl(origin, venue.slug), { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })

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
        <h1 style={{ ...display, border: 0, padding: 0, color: INK, fontSize: 'clamp(30px,6vw,42px)', letterSpacing: '-0.02em', lineHeight: 1.1, fontWeight: 800, marginTop: 24 }}>Running the desk<span style={{ color: BLUE }}>.</span></h1>
        <p style={{ color: MUTED, fontSize: 15.5, marginTop: 6 }}>Keep this by the till.</p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '20px 34px', marginTop: 24 }}>
          <Column label="Every day" lines={DAILY} />
          <Column label="Now and then" lines={SOMETIMES} />
        </div>

        <div style={{ marginTop: 24, display: 'flex', flexWrap: 'wrap', gap: 24, background: '#EEF3FD', borderRadius: 18, padding: '20px 24px', alignItems: 'center' }}>
          <div style={{ width: 168, textAlign: 'center' }}>
            <div style={{ width: 168, height: 168, background: '#fff', borderRadius: 14, border: `1px solid ${LINE}`, padding: 12 }} data-testid="desk-sheet-qr" dangerouslySetInnerHTML={{ __html: svg.replace('<svg ', '<svg style="width:100%;height:100%;display:block" ') }} />
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <div style={{ ...display, fontSize: 23, fontWeight: 800, letterSpacing: '-0.01em' }}>Players book here</div>
            <p style={{ marginTop: 6, fontSize: 15, color: MUTED, lineHeight: 1.5 }}>Scan, pick a time, pay. They can split the cost with friends.</p>
            <div style={{ fontSize: 14, fontWeight: 700, marginTop: 8, overflowWrap: 'anywhere' }} data-testid="desk-sheet-link">{shortLink(origin, venue.slug)}</div>
          </div>
        </div>

        <p style={{ marginTop: 18, fontSize: 14.5, color: MUTED }}><b style={{ color: INK }}>Stuck?</b> In the app: More, then How do I…? Every answer is there with a picture.</p>

        <div style={{ marginTop: 'auto', paddingTop: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', borderTop: `1px solid ${LINE}`, paddingTop: 12, fontSize: 12.5, color: MUTED }}>
            <span>Need a person? <b style={{ color: INK }}>{site}/contact</b></span>
            <span>PadelTech</span>
          </div>
        </div>
      </div>
    </main>
  )
}
