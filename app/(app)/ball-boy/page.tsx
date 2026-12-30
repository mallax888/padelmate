import Link from 'next/link'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { pickAdminClub } from '@/lib/admin-club-server'
import { covers } from '@/lib/team'
import { clubWaiting, myJobs } from '@/lib/ball-boy-server'
import { DOT, KINDS, STATUS_LABEL } from '@/lib/ball-boy'
import { VENUES } from '@/lib/venues'
import { Boy, Tile } from '@/components/ballboy/Art'

export const metadata = { title: 'Ball Boy' }
export const dynamic = 'force-dynamic'

const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const

// What's up? Six tiles, then what you've told the club already. Everyone's: players, managers and investors.
export default async function BallBoyPage() {
  const { data: { session } } = await createServerClient().auth.getSession()
  const admin = createAdminClient() as any, caller = await loadTeamCaller(), team = !!caller && ['staff', 'admin'].includes(caller.role)
  const slug = team ? await pickAdminClub(VENUES.filter(v => covers(caller!.reach, { kind: 'club', venueSlug: v.slug })).map(v => v.slug), { managed: caller!.reach.venueSlug, home: caller!.homeVenueSlug }) : null
  const [mine, waiting] = await Promise.all([myJobs(admin, session!.user.id), slug ? clubWaiting(admin, caller!.role, slug) : null])
  return (
    <div className="w-full">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>Ball Boy</div>
          <h1 className="text-[28px] font-black leading-tight mt-1" style={{ border: 'none', padding: 0, letterSpacing: '-0.02em' }} data-testid="bb-title">What’s up?</h1>
          <p className="text-[14px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>Tell us anything. We’ll get it to the right person.</p>
        </div>
        <Boy size={92} />
      </div>
      {slug && (
        <Link href={`/admin/ball-boy?venue=${slug}`} data-testid="bb-to-list" className="flex items-center gap-3 rounded-[18px] px-4 py-3 mt-4" style={{ background: 'rgba(212,245,60,.1)', border: '1.5px solid var(--lime-text)' }}>
          <span className="flex-1 min-w-0"><b className="block text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Your club’s list</b>
            <span className="block text-[13px]" style={{ color: 'var(--text-muted)' }}>{waiting ? `${waiting.open} to sort` : 'Nothing waiting'}</span></span>
          <span aria-hidden className="text-[20px]" style={{ color: 'var(--text-subtle)' }}>›</span>
        </Link>
      )}
      {/* A computer: the six tiles, with what you've told the club beside them. A phone: one under the other. */}
      <div className={mine.length ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6 lg:items-start' : ''}>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 lg:gap-3 mt-4">
        {KINDS.map(k => (
          <Link key={k.id} href={`/ball-boy/new?kind=${k.id}`} data-testid={`bb-tile-${k.id}`} className="rounded-[18px] px-3.5 pt-3 pb-3.5 min-h-[112px] lg:min-h-[150px] lg:p-5 transition-transform active:scale-[.97]" style={CARD}>
            <Tile kind={k.id} size={50} />
            <span className="block text-[14.5px] font-extrabold leading-tight mt-1.5" style={{ color: 'var(--text-primary)' }}>{k.label}</span>
          </Link>
        ))}
      </div>
      {mine.length > 0 && (
        <section className="mt-6 lg:mt-4" data-testid="bb-yours">
          <h2 className="text-[11.5px] font-black uppercase mb-2" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)', fontFamily: 'inherit' }}>Yours</h2>
          <div className="rounded-[18px] overflow-hidden" style={CARD}>
            {mine.map((j, i) => (
              <Link key={j.id} href={`/ball-boy/${j.id}`} className="flex items-center gap-3 px-4 min-h-[52px]" style={{ borderTop: i ? '1px solid var(--border)' : undefined }}>
                <span aria-hidden className="rounded-full shrink-0" style={{ width: 9, height: 9, background: DOT[j.status] }} />
                <span className="flex-1 min-w-0 truncate text-[14px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{j.title}</span>
                <span className="text-[13px] font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>{j.status === 'new' ? 'Sent' : STATUS_LABEL[j.status]}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      </div>
    </div>
  )
}
