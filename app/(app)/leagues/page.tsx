import Link from 'next/link'
import Glyph from '@/components/ui/Glyph'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { isManagerRole } from '@/lib/view-mode'
import { listLeagues } from '@/lib/leagues-server'
import { SectionLabel } from '@/components/ui/BoardBits'

export const metadata = { title: 'Leagues' }
export const dynamic = 'force-dynamic'

const STATUS: Record<string, { label: string; bg: string; fg: string }> = {
  signup: { label: 'Sign-ups open', bg: 'rgba(212,245,60,.18)', fg: 'var(--lime-tag)' },
  running: { label: 'On now', bg: 'var(--brand-green-muted)', fg: 'var(--go-text)' },
  finished: { label: 'Finished', bg: 'var(--bg-raised)', fg: 'var(--text-muted)' },
}

// Leagues at the clubs: sign up with a partner, then the fixtures, courts and table take care of themselves.
export default async function LeaguesPage() {
  const caller = await loadTeamCaller()
  const staff = isManagerRole(caller?.role)
  const r = await listLeagues(createAdminClient() as any, caller!.id)
  const all = r.ok ? r.leagues : []
  const groups = [
    { key: 'signup', label: 'Sign-ups open', rows: all.filter(l => l.status === 'signup') },
    { key: 'running', label: 'On now', rows: all.filter(l => l.status === 'running') },
    { key: 'finished', label: 'Finished', rows: all.filter(l => l.status === 'finished') },
  ]
  return (
    <div className="max-w-[760px]">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Leagues</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Enter with a partner. Your matches, courts and the table are sorted for you.</p>
        </div>
        {staff && <Link href="/leagues/new" className="btn-main btn-main-lime shrink-0 sm:w-auto sm:px-5" style={{ minHeight: 46 }} data-testid="new-league">+ New league</Link>}
      </div>
      {'error' in r && <p className="text-sm rounded-2xl px-4 py-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }} data-testid="leagues-off">{r.error}</p>}
      {r.ok && all.length === 0 && (
        <div className="rounded-[20px] text-center px-5 py-7" data-testid="leagues-empty" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <div className="text-[30px] leading-none" aria-hidden><Glyph name="medal" /></div>
          <div className="text-[17px] font-extrabold mt-2.5" style={{ color: 'var(--text-primary)' }}>No leagues yet</div>
          <p className="text-[13.5px] mt-1.5 mx-auto max-w-[420px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {staff ? 'Set one up once: pick the night and the courts. Pairs enter from their phones, and every match is fixed and booked for you.' : 'When your club runs a league, it shows here and you can enter with a partner.'}
          </p>
        </div>
      )}
      <div className="space-y-6">
        {groups.filter(g => g.rows.length).map(g => (
          <section key={g.key}>
            <SectionLabel>{g.label}</SectionLabel>
            <div className="space-y-2.5">
              {g.rows.map(l => {
                const s = STATUS[l.status] ?? STATUS.finished
                return (
                  <Link key={l.id} href={`/leagues/${l.id}`} data-testid="league-row" className="flex items-center gap-3 rounded-[20px] p-4"
                    style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
                    <span className="w-12 h-12 rounded-[14px] flex items-center justify-center shrink-0 text-[22px]" style={{ background: 'var(--brand-primary)' }} aria-hidden><Glyph name="medal" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[16px] font-black truncate" style={{ color: 'var(--text-primary)' }}>{l.name}{l.mine && <span className="text-[11px] font-extrabold ml-2" style={{ color: 'var(--label-blue)' }}>· You're in</span>}</div>
                      <div className="text-[12px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>{l.club} · {l.when}</div>
                      <div className="text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{l.pairs} {l.pairs === 1 ? 'pair' : 'pairs'}{l.entry ? ` · ${l.entry} a pair` : ' · Free'}</div>
                    </div>
                    <span className="text-[11px] font-black uppercase px-2.5 py-1 rounded-full shrink-0" style={{ background: s.bg, color: s.fg }}>{s.label}</span>
                  </Link>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
