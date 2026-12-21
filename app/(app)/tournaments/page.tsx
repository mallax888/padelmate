import Link from 'next/link'
import { createServerClient } from '@/lib/supabase-server'
import { VENUES } from '@/lib/venues'
import { formatDate } from '@/lib/utils'
import { formatName } from '@/lib/tournament-formats'
import { NumTile, SectionLabel } from '@/components/ui/BoardBits'
import SidePanelLayout, { PanelCard, PanelRow } from '@/components/ui/SidePanelLayout'
import { syncClubs } from '@/lib/clubs-sync'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { fmtClock } from '@/lib/clock'

export const metadata = { title: 'Tournaments' }

export default async function TournamentsPage() {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', session!.user.id).single()
  const isStaff = profile?.role === 'staff' || profile?.role === 'admin'

  const { data: tournaments } = await supabase
    .from('tournaments')
    .select('*')
    .order('date', { ascending: false })

  const statusStyle = (status: string) => {
    if (status === 'in_progress') return { background: 'var(--brand-green-muted)', color: 'var(--go-text)', label: 'Live' }
    if (status === 'completed') return { background: 'rgba(244,196,48,.18)', color: 'var(--busy-amber)', label: '🏆 Finished' }
    if (status === 'cancelled') return { background: 'var(--bg-raised)', color: 'var(--text-muted)', label: 'Cancelled' }
    return { background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)', label: 'Coming up' }
  }
  // On now, coming up (soonest first), finished (latest first).
  const all = (tournaments ?? []) as any[]
  // Open for sign-ups (database 075): players join from these cards. How full each one is.
  const open = all.filter(t => t.signup_open && t.status === 'draft').sort((a, b) => String(a.date).localeCompare(String(b.date)))
  const { data: rosterRows } = open.length ? await supabase.from('tournament_players').select('tournament_id').in('tournament_id', open.map(t => t.id)) : { data: [] as any[] }
  const inCount = (id: string) => ((rosterRows ?? []) as any[]).filter(r => r.tournament_id === id).length
  const openIds = new Set(open.map(t => t.id))
  const groups = [
    { key: 'live', label: 'On now', rows: all.filter(t => t.status === 'in_progress') },
    { key: 'soon', label: 'Coming up', rows: all.filter(t => t.status === 'draft' && !openIds.has(t.id)).sort((a, b) => String(a.date).localeCompare(String(b.date))) },
    { key: 'done', label: 'Finished', rows: all.filter(t => t.status === 'completed' || t.status === 'cancelled') },
  ]

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Tournaments</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Tournament days at your club: Americano, round robin, groups and knockouts</p>
        </div>
        {isStaff && (
          <Link href="/tournaments/new" className="btn-main btn-main-lime shrink-0 sm:w-auto sm:px-5" style={{ minHeight: 46 }} data-testid="new-tournament">+ New tournament</Link>
        )}
      </div>

      {(tournaments ?? []).length === 0 ? (
        isStaff ? (
          <div className="rounded-[20px] text-center px-5 py-7" data-testid="empty-tournaments-staff" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            <div className="text-[30px] leading-none" aria-hidden>🏆</div>
            <div className="text-[17px] font-extrabold mt-2.5" style={{ color: 'var(--text-primary)' }}>No tournaments yet</div>
            <p className="text-[13.5px] mt-1.5 mx-auto max-w-[420px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>Run an Americano, a round robin or a knockout. Players sign up from their phones and the draw is made for you.</p>
          </div>
        ) : (
          // A player with nothing here yet: say what will appear, and give them something to do now.
          <div className="rounded-[20px] text-center px-5 py-7" data-testid="empty-tournaments" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            <div className="text-[30px] leading-none" aria-hidden>🏆</div>
            <div className="text-[17px] font-extrabold mt-2.5" style={{ color: 'var(--text-primary)' }}>No tournaments yet</div>
            <p className="text-[13.5px] mt-1.5 mb-4 mx-auto max-w-[280px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>When your club runs an Americano or a knockout, it shows up here and you can sign up.</p>
            <Link href="/book" className="btn-main btn-main-lime inline-flex w-auto px-6">Book a court →</Link>
          </div>
        )
      ) : (
        <SidePanelLayout anchor="[data-testid=tournament-row]" panel={<>
          <PanelCard title="At a glance" testId="tournaments-glance">
            {groups.map(g => <PanelRow key={g.key} label={g.label} value={g.rows.length} strong={g.key === 'live' && g.rows.length ? 'var(--go-text)' : undefined} />)}
          </PanelCard>
          <PanelCard title={isStaff ? 'Run one yourself' : 'How it works'}>
            <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {isStaff ? 'Pick a format, add players, and PadelTech draws the rounds and keeps the scores.' : 'Sign up from your phone. The draw is made for you, and scores update live as each round is played.'}
            </p>
            {isStaff
              ? <Link href="/tournaments/new" className="btn-main btn-main-quiet mt-1" style={{ minHeight: 44 }}>Start a tournament</Link>
              : <Link href="/book" className="btn-main btn-main-quiet mt-1" style={{ minHeight: 44 }}>Book a court</Link>}
          </PanelCard>
        </>}>
        <div className="space-y-6" data-testid="tournament-groups" data-list>
          {open.length > 0 && (
            <section data-testid="group-signup">
              <SectionLabel>Open for sign-ups</SectionLabel>
              <div className="space-y-2.5">
                {open.map(t => {
                  const venue = VENUES.find(v => v.slug === t.venue_slug)
                  const count = inCount(t.id), max = t.max_players as number | null
                  const full = max != null && count >= max
                  const pct = max ? Math.min(100, Math.round((count / max) * 100)) : 0
                  const price = t.entry_cents > 0 ? formatPrice(t.entry_cents / 100, currencyForVenueSlug(t.venue_slug)) : 'Free'
                  return (
                    <Link key={t.id} href={`/tournaments/${t.id}`} data-testid="signup-card" className="block rounded-[20px] p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
                      <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>{formatDate(t.date)}{t.start_time ? ` · ${fmtClock(t.start_time)}` : ''}</div>
                      <div className="text-[18px] font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>{t.name}</div>
                      <div className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{formatName(t.format)} · {venue?.name ?? t.venue_slug}{t.prizes ? ` · 🏆 ${t.prizes}` : ''}</div>
                      {max != null && (
                        <>
                          <div className="h-2 rounded-full overflow-hidden mt-3" style={{ background: 'var(--bg-raised)' }}><div className="h-full" style={{ width: `${pct}%`, background: full ? 'var(--amber-fill)' : 'var(--lime)' }} /></div>
                          <div className="flex justify-between text-[12px] mt-1.5" style={{ color: 'var(--text-muted)' }}>
                            <span>{count} of {max} in</span>
                            {full ? <span className="text-[10.5px] font-black rounded-full px-2 py-0.5" style={{ background: 'var(--amber-fill)', color: '#0b1220' }}>FULL</span> : <b style={{ color: 'var(--text-primary)' }}>{max - count} {max - count === 1 ? 'spot' : 'spots'} left</b>}
                          </div>
                        </>
                      )}
                      <div className="flex items-center justify-between mt-3">
                        <span className="text-[24px] font-black" style={{ color: 'var(--text-primary)' }} data-testid="signup-price">{price}</span>
                        <span className="rounded-full px-5 py-2.5 text-[14px] font-extrabold" style={full ? { border: '1.5px solid var(--border)', color: 'var(--text-primary)' } : { background: 'var(--lime)', color: '#0b1220' }}>{full ? (t.waitlist === false ? 'Full' : 'Join waiting list') : 'Join'}</span>
                      </div>
                    </Link>
                  )
                })}
              </div>
            </section>
          )}
          {groups.filter(g => g.rows.length > 0).map(g => (
            <section key={g.key} data-testid={`group-${g.key}`}>
              <SectionLabel>{g.label}</SectionLabel>
              <div className="space-y-2.5">
                {g.rows.map(t => {
                  const venue = VENUES.find(v => v.slug === t.venue_slug)
                  const s = statusStyle(t.status)
                  const d = new Date(`${t.date}T12:00:00Z`)
                  return (
                    <Link key={t.id} href={`/tournaments/${t.id}`} data-testid="tournament-row"
                      className="flex items-center gap-3 rounded-[20px] p-4 transition-colors hover:border-[var(--brand-primary)]"
                      style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
                      <NumTile top={d.toLocaleString('en-NZ', { month: 'short', timeZone: 'UTC' }).toUpperCase()} big={d.getUTCDate()} size={48} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[16px] font-black truncate" style={{ color: 'var(--text-primary)' }}>{t.name}</div>
                        <div className="text-[12px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                          {formatName(t.format)} · {venue?.name ?? t.venue_slug} · {formatDate(t.date)}
                        </div>
                      </div>
                      <span className="text-[11px] font-black uppercase px-2.5 py-1 rounded-full shrink-0 inline-flex items-center gap-1.5" style={{ background: s.background, color: s.color }}>
                        {t.status === 'in_progress' && <span aria-hidden className="rounded-full" style={{ width: 6, height: 6, background: '#22b06c' }} />}{s.label}
                      </span>
                      <span aria-hidden style={{ color: 'var(--text-subtle)' }}>›</span>
                    </Link>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
        </SidePanelLayout>
      )}
    </div>
  )
}
