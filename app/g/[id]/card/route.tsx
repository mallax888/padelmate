import { ImageResponse } from 'next/og'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadGameLink } from '@/lib/game-link-server'

export const dynamic = 'force-dynamic'

// The preview picture for a shared game link: the ticket (court, day, time, club). No names, no prices.
// No emoji: drawing one fetches an emoji font from the internet, and the picture fails if that's slow or blocked.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const g = await loadGameLink(createAdminClient() as any, params.id)
  if (!g) return new Response('Not found', { status: 404 })
  const num = g.court.match(/\d+/)?.[0] ?? g.court.slice(0, 2).toUpperCase()
  return new ImageResponse(
    (
      <div style={{ width: 1200, height: 630, display: 'flex', alignItems: 'center', padding: '0 90px', color: '#fff', background: 'linear-gradient(160deg,#2c5fc4,#1d3f8d)', position: 'relative' }}>
        <div style={{ position: 'absolute', right: -120, top: -160, width: 520, height: 520, borderRadius: 520, background: 'rgba(212,245,60,0.16)', display: 'flex' }} />
        <div style={{ width: 230, height: 230, borderRadius: 44, background: '#fff', color: '#1d3f8d', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ display: 'flex', fontSize: 30, letterSpacing: 4, fontWeight: 700, color: '#5a6573' }}>COURT</div>
          <div style={{ display: 'flex', fontSize: 120, fontWeight: 800, lineHeight: 1 }}>{num}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 60 }}>
          <div style={{ display: 'flex', fontSize: 34, letterSpacing: 4, fontWeight: 700, opacity: 0.85 }}>{g.date.toUpperCase()}</div>
          <div style={{ display: 'flex', fontSize: 120, fontWeight: 800, lineHeight: 1.05 }}>{g.time}</div>
          <div style={{ display: 'flex', fontSize: 36, opacity: 0.85, marginTop: 6 }}>until {g.until}</div>
          <div style={{ display: 'flex', fontSize: 40, fontWeight: 700, marginTop: 22 }}>{g.club}</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { 'Cache-Control': 'public, max-age=300' } },
  )
}
