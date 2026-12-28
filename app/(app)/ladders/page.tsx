import Link from 'next/link'
import Glyph from '@/components/ui/Glyph'
import { NumTile } from '@/components/ui/BoardBits'
import { createServerClient } from '@/lib/supabase-server'

export const metadata = { title: 'Ladders' }

export default async function LaddersPage() {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', session!.user.id).single()
  const isStaff = profile?.role === 'staff' || profile?.role === 'admin'

  const { data: ladders } = await supabase
    .from('ladders')
    .select('*, ladder_entries(count)')
    .order('created_at', { ascending: false })

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Ladders</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Challenge players above you and climb the club ranking</p>
        </div>
        {isStaff && (
          <Link href="/ladders/new" className="btn-main btn-main-lime shrink-0 sm:w-auto sm:px-5" style={{ minHeight: 46 }} data-testid="new-ladder">+ New ladder</Link>
        )}
      </div>

      {(ladders ?? []).length === 0 ? (
        isStaff ? (
          <div className="rounded-[20px] text-center px-5 py-7" data-testid="empty-ladders-staff" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            <div className="text-[30px] leading-none" aria-hidden><Glyph name="ladder" /></div>
            <div className="text-[17px] font-extrabold mt-2.5" style={{ color: 'var(--text-primary)' }}>No ladders yet</div>
            <p className="text-[13.5px] mt-1.5 mx-auto max-w-[420px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>Players challenge the person above them and climb. Scores update the ladder on their own.</p>
          </div>
        ) : (
          // A player with nothing here yet: say what will appear, and give them something to do now.
          <div className="rounded-[20px] text-center px-5 py-7" data-testid="empty-ladders" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            <div className="text-[30px] leading-none" aria-hidden><Glyph name="ladder" /></div>
            <div className="text-[17px] font-extrabold mt-2.5" style={{ color: 'var(--text-primary)' }}>No ladders yet</div>
            <p className="text-[13.5px] mt-1.5 mb-4 mx-auto max-w-[280px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>When your club starts a ladder, it shows up here. Challenge the players above you to climb it.</p>
            <Link href="/book" className="btn-main btn-main-lime inline-flex w-auto px-6">Book a court →</Link>
          </div>
        )
      ) : (
        <div className="space-y-3">
          {(ladders ?? []).map((l: any) => {
            const playerCount = l.ladder_entries?.[0]?.count ?? 0
            const archived = l.status === 'archived'
            return (
              <Link key={l.id} href={`/ladders/${l.id}`} data-testid="ladder-list-row"
                className="flex items-center gap-3 rounded-[20px] p-4 transition-colors hover:border-[var(--brand-primary)]"
                style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)', opacity: archived ? 0.72 : 1 }}>
                <NumTile top="PLAYERS" big={playerCount} size={48} />
                <div className="min-w-0 flex-1">
                  <div className="text-[16px] font-black truncate" style={{ color: 'var(--text-primary)' }}>{l.name}</div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {playerCount} {playerCount === 1 ? 'player' : 'players'} · challenge up to {l.max_challenge_gap} spots above you
                  </div>
                </div>
                {archived && (
                  <span className="text-[10px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full shrink-0" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>Archived</span>
                )}
                <span aria-hidden style={{ color: 'var(--text-subtle)' }}>›</span>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
