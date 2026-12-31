import { ImageResponse } from 'next/og'
import type { GameLink } from '@/lib/game-link-server'
import { INTER_700, INTER_900, INTER_EXT_700, LOGO } from '@/lib/ticket-assets'

const font = (b64: string) => { const b = Buffer.from(b64, 'base64'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer }

// The picture WhatsApp and others show for a game link or an invite: the ticket (court, day, time, club) with a small
// PadelTech logo. No names, no prices. No emoji: drawing one fetches an emoji font, and the picture fails if that's slow.
export function ticketPicture(g: GameLink): Response {
  const num = g.court.match(/\d+/)?.[0]
  // "2:00 pm" stays big; a long club name gets smaller rather than running off the edge.
  const club = num ? g.club : `${g.court}, ${g.club}`
  const img = new ImageResponse(
    (
      <div style={{ width: 1200, height: 630, display: 'flex', alignItems: 'center', padding: '0 80px', color: '#fff', background: 'linear-gradient(160deg,#2f6fdc,#1d3f8d)', position: 'relative', fontFamily: 'Inter, InterExt', fontWeight: 700 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO} alt="" width={240} height={95} style={{ position: 'absolute', right: 56, top: 42 }} />
        <div style={{ width: 260, height: 260, borderRadius: 52, background: '#fff', color: '#1d3f8d', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <div style={{ display: 'flex', fontSize: 42, color: '#4a5666' }}>Court</div>
          <div style={{ display: 'flex', fontSize: num ? 140 : 96, fontWeight: 900, lineHeight: 1 }}>{num ?? g.court.slice(0, 2)}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 60, width: 720 }}>
          <div style={{ display: 'flex', fontSize: 50, color: '#d6e4ff' }}>{g.date}</div>
          <div style={{ display: 'flex', fontSize: 132, fontWeight: 900, lineHeight: 1.1, letterSpacing: -4 }}>{g.time}</div>
          <div style={{ display: 'flex', fontSize: 42, color: '#d6e4ff', marginTop: 4 }}>until {g.until}</div>
          <div style={{ display: 'flex', fontSize: club.length > 30 ? 40 : 50, marginTop: 24 }}>{club}</div>
        </div>
      </div>
    ),
    {
      width: 1200, height: 630,
      fonts: [{ name: 'Inter', data: font(INTER_700), weight: 700, style: 'normal' }, { name: 'Inter', data: font(INTER_900), weight: 900, style: 'normal' }, { name: 'InterExt', data: font(INTER_EXT_700), weight: 700, style: 'normal' }],
    },
  )
  // ImageResponse says "keep this for a year"; the game can move tomorrow.
  return new Response(img.body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' } })
}
