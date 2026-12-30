'use client'

import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import toast from 'react-hot-toast'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { BlueCard, FigureRow, Note, Rows, Section } from '@/components/ui/PageParts'
import { GreyButton, LimeButton, OpenRow, Panel } from '@/components/admin/PanelParts'
import { clubLinkUrl, deskSheetPath, posterPath, shortLink, type LinkSummary } from '@/lib/club-link'


// The club's own booking link and QR code: paste it in an Instagram bio, print it for the door. Anyone who signs up
// through it becomes this club's player, and the three numbers show what it has really brought in.
export default function BookingLinkCard({ venueSlug, venueName, origin, summary, currency }: {
  venueSlug: string; venueName: string; origin: string; summary: LinkSummary | null; currency: CurrencyCode
}) {
  const url = clubLinkUrl(origin, venueSlug)
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let live = true
    QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }).then(s => { if (live) setSvg(s.replace('<svg ', '<svg style="width:100%;height:100%;display:block" ')) }).catch(() => {})
    return () => { live = false }
  }, [url])

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success('Link copied') } catch { toast.error('Could not copy. Select the link and copy it by hand.') }
  }
  const share = async () => {
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> }
    if (nav.share) { try { await nav.share({ title: venueName, text: `Book a court at ${venueName}`, url }) } catch { /* cancelled */ } } else { void copy() }
  }
  const download = async () => {
    try {
      const data = await QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: 'M' })
      const a = document.createElement('a'); a.href = data; a.download = `${venueSlug}-booking-qr.png`; a.click()
    } catch { toast.error('Could not make the picture. Try again.') }
  }

  const [host, ...rest] = shortLink(origin, venueSlug).split('/')
  return (
    <Panel testId="booking-link-card">
      <BlueCard>
        <div className="flex items-center gap-4">
          <div className="shrink-0 rounded-[14px] bg-white p-2" style={{ width: 112, height: 112 }} data-testid="booking-qr" dangerouslySetInnerHTML={{ __html: svg }} aria-label={`QR code for ${venueName}`} role="img" />
          <div className="min-w-0"><p className="text-[13px] font-semibold" style={{ color: '#dbe7fb' }}>Your club’s page</p>
            <p className="text-[14.5px] font-extrabold leading-snug mt-0.5" style={{ overflowWrap: 'anywhere' }} data-testid="booking-link-url">{host}<wbr />/{rest.join('/')}</p></div>
        </div>
      </BlueCard>
      <div className="grid grid-cols-2 gap-2 mt-2.5"><LimeButton onClick={() => void copy()} testId="booking-link-copy">Copy link</LimeButton><GreyButton onClick={() => void share()} testId="booking-link-share">Share</GreyButton></div>
      <Note>Paste it in your Instagram or Facebook bio: one tap, straight to your courts.</Note>
      <Section title="Print it">
        <Rows>
          <OpenRow href={posterPath(venueSlug, 'dark')} testId="poster-dark" title="Door poster" sub="Scan, pick a time, done" />
          <OpenRow href={posterPath(venueSlug, 'lime')} testId="poster-lime" title="Door poster in lime" sub="The same, but brighter" />
          <OpenRow href={deskSheetPath(venueSlug)} testId="desk-sheet-link-card" title="Desk guide" sub="One page for your team" />
          <OpenRow onClick={() => void download()} testId="booking-qr-download" title="QR code on its own" sub="Saves a picture for your own design" />
        </Rows>
      </Section>
      {summary && (
        <Section title="Last 30 days" testId="booking-link-stats">
          <Rows>
            <FigureRow label="Joined through it" value={String(summary.joined30)} />
            <FigureRow label="Games they played" sub={summary.joinedTotal > 0 ? `By everyone who ever joined this way: ${summary.joinedTotal}` : undefined} value={String(summary.games)} />
            <FigureRow label="Worth" sub="The court price of those games" value={formatPrice(summary.booked, currency)} />
          </Rows>
          {summary.joinedTotal === 0 && <Note testId="booking-link-empty">Nobody has joined through it yet. These fill in as players sign up from your link.</Note>}
        </Section>
      )}
    </Panel>
  )
}
