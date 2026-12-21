import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadShared } from '@/lib/share-server'
import BackLink from '@/components/ui/BackLink'
import ShareResultsButton from '@/components/tournaments/ShareResultsButton'

export const dynamic = 'force-dynamic'

// The public, read-only results behind a tournament's Share button (R1 podium). Anyone with the link can look; it
// shows names (first name and last initial) and scores, nothing else.
export async function generateMetadata({ params }: { params: { id: string } }) {
  const s = await loadShared(createAdminClient() as any, params.id)
  if (!s) return { title: 'Tournament | PadelTech' }
  const title = `${s.name} · ${s.club}`
  return { title: `${title} | PadelTech`, description: `${s.summary.heading}: ${s.summary.detail}`, openGraph: { title, description: `${s.summary.heading}. ${s.summary.detail}`, images: [`/t/${params.id}/card`] } }
}

const GOLD = '#f5c542', SILVER = '#c9d3e0', BRONZE = '#e0965a'
const initial = (n: string) => n.trim()[0]?.toUpperCase() ?? '?'

export default async function SharedTournament({ params }: { params: { id: string } }) {
  const s = await loadShared(createAdminClient() as any, params.id)
  if (!s) notFound()
  const top = s.summary.rows.slice(0, 3)
  const rest = s.rotation ? s.players.slice(3) : s.summary.rows.slice(3).map(r => ({ name: r.name, points: r.score ?? 0, played: 0, won: 0 }))
  // Podium order: 2nd, 1st, 3rd (only the places that exist).
  const podium = [top[1], top[0], top[2]].map((r, i) => r ? { r, place: [2, 1, 3][i], h: [92, 124, 74][i], color: [SILVER, GOLD, BRONZE][i] } : null).filter(Boolean) as { r: { rank: number; name: string; score: number | null }; place: number; h: number; color: string }[]
  return (
    <main className="min-h-screen px-4 py-6" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <div className="mx-auto w-full flex flex-col gap-4" style={{ maxWidth: 520 }}>
        <div><BackLink fallback="/tournaments" /></div>
        <section className="relative overflow-hidden rounded-[26px] p-5 text-white" data-testid="shared-board" style={{ background: 'radial-gradient(120% 120% at 50% 0%, #2c5ccf, #12234f 70%)' }}>
          <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', opacity: 0.75 }}>{s.club} · {s.date}</div>
          <h1 className="text-[26px] font-black leading-tight mt-1" data-testid="shared-title">{s.name}</h1>
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            <span className="text-[12px] font-extrabold rounded-full px-2.5 py-1" style={{ background: s.live ? '#e5484d' : 'rgba(255,255,255,.14)' }}>{s.live ? '● Live' : s.summary.finished ? '🏆 Final' : 'Coming up'}</span>
            {s.summary.detail.split(' · ').map(d => <span key={d} className="text-[12px] font-extrabold rounded-full px-2.5 py-1" style={{ background: 'rgba(255,255,255,.14)' }}>{d}</span>)}
          </div>
          {podium.length > 0 ? (
            <div className="flex items-end justify-center gap-2 mt-5" data-testid="shared-podium">
              {podium.map(({ r, place, h, color }) => (
                <div key={place} className="text-center" style={{ width: 104 }}>
                  <span className="mx-auto grid place-items-center rounded-full font-black" style={{ width: place === 1 ? 60 : 48, height: place === 1 ? 60 : 48, fontSize: place === 1 ? 22 : 17, background: color, color: '#0b1220' }}>{initial(r.name)}</span>
                  <div className="text-[14.5px] font-black mt-1.5 truncate">{r.name}</div>
                  {r.score != null && <div className="text-[12px]" style={{ opacity: 0.8 }}>{r.score} pts</div>}
                  <div className="mt-2 grid place-items-center text-[30px] font-black" style={{ height: h, borderRadius: '14px 14px 0 0', background: place === 1 ? 'linear-gradient(180deg, #d4f53c, #a3c21b)' : 'rgba(255,255,255,.16)', color: place === 1 ? '#0b1220' : '#fff' }}>{place}</div>
                </div>
              ))}
            </div>
          ) : <p className="text-[14px] mt-4" style={{ opacity: 0.85 }}>No scores yet. Check back soon.</p>}
        </section>

        {rest.length > 0 && (
          <section className="rounded-[20px] px-4 py-1" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="shared-rest">
            {rest.map((p, i) => (
              <div key={i} className="flex items-center gap-3 py-2.5 text-[15px]" style={{ borderBottom: i < rest.length - 1 ? '1px solid var(--border)' : undefined }}>
                <span className="w-5 font-black" style={{ color: 'var(--text-muted)' }}>{i + 4}</span>
                <span className="grid place-items-center rounded-full text-[12px] font-black shrink-0" style={{ width: 30, height: 30, background: 'var(--bg-raised)' }}>{initial(p.name)}</span>
                <span className="font-bold truncate">{p.name}</span>
                {p.played > 0 && <span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{p.won}W</span>}
                <span className="ml-auto text-[17px] font-black tabular-nums">{p.points}</span>
              </div>
            ))}
          </section>
        )}

        <div className="grid grid-cols-2 gap-2">
          <ShareResultsButton title={s.name} className="rounded-full py-3 font-extrabold text-[15px]" style={{ background: 'var(--lime)', color: '#0b1220' }} />
          <Link href="/tournaments" className="text-center rounded-full py-3 font-extrabold text-[15px]" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }} data-testid="shared-play">Play next week</Link>
        </div>
        <p className="text-[12px] text-center" style={{ color: 'var(--text-subtle)' }}>Made with PadelTech</p>
      </div>
    </main>
  )
}
