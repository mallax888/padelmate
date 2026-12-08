import { notFound } from 'next/navigation'
import Slogan from '@/components/ui/Slogan'
import { headers } from 'next/headers'
import QRCode from 'qrcode'
import { getVenue } from '@/lib/venues'
import { clubLinkUrl, shortLink } from '@/lib/club-link'
import { isClubLive } from '@/lib/live-clubs'
import { loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { createAdminClient } from '@/lib/supabase-admin'
import { hoursLine } from '@/lib/starter-pack'
import PrintButton from '@/components/club/PrintButton'
import BackLink from '@/components/ui/BackLink'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Club poster | PadelTech' }

// The club's wall poster (A4) or desk card (A5): club name, "BOOK. PLAY. CONNECT.", a big QR code to the club's
// booking link, three steps and the opening hours. Looks: dark (default), lime, or light (white paper, saves ink).
// Only public things go on it, so anyone can open this page; the club prints it from its Starter pack.
const LOOKS = {
  dark: { bg: 'radial-gradient(120% 60% at 20% -10%, rgba(61,139,224,.28), transparent 60%), linear-gradient(180deg,#1b2230,#11161f)', ink: '#F7F8FA', soft: '#BBC3CC', accent: '#d4f53c', box: 'rgba(255,255,255,.07)', line: 'rgba(255,255,255,.14)', club: '#BBC3CC' },
  lime: { bg: '#d4f53c', ink: '#17240a', soft: '#3b4d1f', accent: '#1F5FB5', box: 'rgba(23,36,10,.06)', line: 'rgba(23,36,10,.2)', club: '#17240a' },
  light: { bg: '#ffffff', ink: '#0F151C', soft: '#4b5562', accent: '#1F5FB5', box: '#F1F3F6', line: '#d5dae1', club: '#4b5562' },
} as const

export default async function Poster({ params, searchParams }: { params: { slug: string }; searchParams?: { look?: string; size?: string } }) {
  if (!(await isClubLive(params.slug))) notFound()
  const venue = getVenue(params.slug)!
  const host = headers().get('host')
  const origin = process.env.NEXT_PUBLIC_APP_URL || (host ? `https://${host}` : '')
  const svg = await QRCode.toString(clubLinkUrl(origin, venue.slug), { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })
  const look = searchParams?.look === 'lime' ? 'lime' : searchParams?.look === 'light' ? 'light' : 'dark'
  const c = LOOKS[look]
  const a5 = searchParams?.size === 'a5'
  const hours = hoursLine(weekFor(await loadVenueSettings(createAdminClient()), venue.slug))
  const k = a5 ? 0.78 : 1 // the desk card is the same design, a little smaller
  return (
    <main style={{ background: '#1c2025', minHeight: '100vh', padding: 16 }} className="poster-wrap">
      <style>{`@page{size:${a5 ? 'A5' : 'A4'};margin:0}@media print{.poster-wrap{background:#fff!important;padding:0!important}.no-print{display:none!important}.poster{width:${a5 ? '148mm' : '210mm'}!important;height:${a5 ? '210mm' : '297mm'}!important;border-radius:0!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}}`}</style>
      <div className="no-print" style={{ maxWidth: 560, margin: '0 auto 10px' }}><BackLink fallback="/admin/starter" /></div>
      <div className="no-print" style={{ textAlign: 'center', marginBottom: 14 }}><PrintButton /></div>
      <div className="poster" data-testid="poster" data-look={look} data-size={a5 ? 'a5' : 'a4'}
        style={{ width: `min(100%, ${a5 ? 440 : 560}px)`, aspectRatio: '210 / 297', margin: '0 auto', background: c.bg, color: c.ink, borderRadius: 12, padding: '7% 7%', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', border: look === 'light' ? '1px solid #d5dae1' : 'none', containerType: 'inline-size' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={look === 'dark' ? '/brand/logo-dark.png' : look === 'light' ? '/brand/logo-light.png' : '/brand/logo-ink.png'} alt="PadelTech" data-testid="logo" style={{ width: '52%', height: 'auto' }} />
        <div style={{ marginTop: '5%', fontSize: 13 * k, fontWeight: 900, letterSpacing: '0.16em', textTransform: 'uppercase', color: c.club }}>{venue.name}</div>
        {/* One line, CONNECT. in the accent (as on the front page), sized to the poster's width (cqw), so it fits the same on screen, A4 and A5. */}
        <h1 data-testid="poster-slogan" style={{ border: 0, padding: 0, color: 'inherit', fontSize: '8.4cqw', lineHeight: 1.05, fontWeight: 900, marginTop: 12, whiteSpace: 'nowrap', letterSpacing: '-0.02em' }}><Slogan accent={c.accent} /></h1>
        <div style={{ width: '46%', aspectRatio: '1', background: '#fff', borderRadius: 22, padding: '3.5%', margin: '5% 0 2.5%', border: look === 'light' ? '2px solid #0F151C' : 'none' }} dangerouslySetInnerHTML={{ __html: svg.replace('<svg ', '<svg style="width:100%;height:100%;display:block" ') }} />
        <div data-testid="poster-link" style={{ fontSize: 17 * k, fontWeight: 800, color: look === 'dark' ? '#d4f53c' : c.ink }}>{shortLink(origin, venue.slug)}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 * k, width: '100%', marginTop: '6%' }}>
          {['Scan the code with your phone camera', 'Pick a time and invite your mates', 'Everyone pays their own share'].map((t, i) => (
            <div key={t} style={{ background: c.box, border: `1px solid ${c.line}`, borderRadius: 14, padding: `${10 * k}px 8px`, fontSize: 12.5 * k, lineHeight: 1.3 }}>
              <b style={{ display: 'block', fontSize: 22 * k, color: c.accent }}>{i + 1}</b>{t}
            </div>
          ))}
        </div>
        {/* At least the same gap under the last boxes as everywhere else in the app (22px) and the same size (15px), then pushed to the bottom. */}
        <div style={{ marginTop: 'auto', paddingTop: 22 * k, fontSize: 15 * k, lineHeight: 1.35, color: c.soft }} data-testid="poster-hours">{hours} · Questions? Ask us at the desk</div>
      </div>
    </main>
  )
}
