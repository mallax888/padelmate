import { notFound } from 'next/navigation'
import Glyph from '@/components/ui/Glyph'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase-admin'
import { endedLine, loadShared } from '@/lib/share-server'
import BackLink from '@/components/ui/BackLink'
import ShareResultsButton from '@/components/tournaments/ShareResultsButton'

export const dynamic = 'force-dynamic'

// The public, read-only results behind a tournament's Share button (R2 champion). Anyone with the link can look; it
// shows names (first name and last initial) and scores, nothing else.
export async function generateMetadata({ params }: { params: { id: string } }) {
  const s = await loadShared(createAdminClient() as any, params.id)
  if (!s) return { title: 'Tournament | PadelTech' }
  const title = `${s.name} · ${s.club}`
  return { title: `${title} | PadelTech`, description: `${s.summary.heading}: ${s.summary.detail}`, openGraph: { title, description: `${s.summary.heading}. ${s.summary.detail}`, images: [`/t/${params.id}/card`] } }
}

const MEDAL = ['🥈', '🥉']
// Confetti dots over the lime card: a few small repeating dots in brand colours (plain CSS, no images).
const CONFETTI = [
  'radial-gradient(circle at 12% 18%, rgba(11,18,32,.16) 0 2px, transparent 3px)',
  'radial-gradient(circle at 72% 30%, rgba(36,87,197,.35) 0 2.5px, transparent 3.5px)',
  'radial-gradient(circle at 40% 76%, rgba(255,255,255,.55) 0 2px, transparent 3px)',
  'radial-gradient(circle at 88% 82%, rgba(229,72,77,.35) 0 2px, transparent 3px)',
].join(',')

export default async function SharedTournament({ params }: { params: { id: string } }) {
  const s = await loadShared(createAdminClient() as any, params.id)
  if (!s) notFound()
  // Everyone in order, with points (rotation formats keep wins and games too).
  const table = s.rotation
    ? s.players.map(p => ({ name: p.name, points: p.points, played: p.played, won: p.won }))
    : s.summary.rows.map(r => ({ name: r.name, points: r.score ?? 0, played: 0, won: 0 }))
  const scored = table.some(r => r.points > 0)
  const champ = scored ? table[0] : null
  const max = Math.max(1, ...table.map(r => r.points))
  const finished = s.summary.finished && !s.live
  return (
    <main className="min-h-screen px-4 py-6" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <div className="mx-auto w-full flex flex-col gap-4" style={{ maxWidth: 520 }}>
        <div><BackLink fallback="/tournaments" /></div>
        <section className="relative overflow-hidden rounded-[26px] px-5 py-6 text-center" data-testid="shared-board"
          style={{ background: `${CONFETTI}, linear-gradient(160deg, #e2fb5c, #c3e52a)`, backgroundSize: '64px 64px, 88px 88px, 52px 52px, 76px 76px, auto', color: '#0b1220' }}>
          <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', opacity: 0.7 }} data-testid="shared-title">
            {s.name} · {s.live ? 'Live' : s.ended?.early && s.ended.scored > 0 ? endedLine(s.ended) : s.ended ? 'Ended' : finished ? 'Champion' : 'Coming up'}
          </div>
          {champ ? (
            <div data-testid="shared-podium">
              <div className="text-[44px] leading-none mt-3" aria-hidden><Glyph name={finished ? 'trophy' : 'medal'} /></div>
              <div role="heading" aria-level={1} className="text-[38px] font-black leading-tight mt-1 break-words" style={{ color: '#0b1220' }}>{champ.name}</div>
              <div className="text-[15px] font-extrabold mt-0.5">
                {champ.points} points{champ.played > 0 ? ` · ${champ.won} ${champ.won === 1 ? 'win' : 'wins'} from ${champ.played}` : ''}{s.live ? ' · leading' : ''}
              </div>
              {table.length > 1 && (
                <div className="flex flex-wrap justify-center gap-1.5 mt-3">
                  {table.slice(1, 3).filter(r => r.points > 0).map((r, i) => (
                    <span key={i} className="text-[12.5px] font-extrabold rounded-full px-3 py-1" style={{ background: 'rgba(11,18,32,.1)' }}>{MEDAL[i]} {r.name} {r.points}</span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div role="heading" aria-level={1} className="text-[28px] font-black leading-tight mt-2" style={{ color: '#0b1220' }}>{s.name}</div>
              <p className="text-[14px] font-semibold mt-1" data-testid="shared-empty">{s.ended ? 'Ended with no results: no matches were scored.' : 'No scores yet. Check back soon.'}</p>
            </>
          )}
          <div className="text-[11.5px] font-bold mt-3" style={{ opacity: 0.65 }}>{s.club} · {s.date}</div>
        </section>

        {scored && (
          <section className="rounded-[20px] px-4 py-2" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="shared-rest">
            {table.map((p, i) => (
              <div key={i} className="py-2.5">
                <div className="flex items-center gap-3 text-[15px]">
                  <span className="w-5 font-black tabular-nums" style={{ color: i === 0 || i === 2 ? 'var(--busy-amber)' : 'var(--text-muted)' }}>{i + 1}</span>
                  <span className="font-bold truncate">{p.name}</span>
                  <span className="ml-auto text-[16px] font-black tabular-nums">{p.points}</span>
                </div>
                <div className="h-1.5 rounded-full mt-1.5 ml-8 overflow-hidden" style={{ background: 'var(--bg-raised)' }}>
                  <div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.round((p.points / max) * 100))}%`, background: i === 0 ? 'var(--lime)' : 'var(--brand-primary)' }} />
                </div>
              </div>
            ))}
          </section>
        )}

        <ShareResultsButton title={s.name} className="rounded-full py-3.5 font-extrabold text-[15px] w-full" style={{ background: 'var(--lime)', color: '#0b1220' }} />
        <Link href="/tournaments" className="text-center text-[13.5px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }} data-testid="shared-play">Play in the next one ›</Link>
        <p className="text-[12px] text-center" style={{ color: 'var(--text-subtle)' }}>Made with PadelTech</p>
      </div>
    </main>
  )
}
