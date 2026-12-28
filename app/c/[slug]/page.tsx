import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { getVenue } from '@/lib/venues'
import { loadVenueSettings, isOpenForBooking, weekFor } from '@/lib/venue-settings'
import { dayHours } from '@/lib/venue-hours'
import { timezoneForVenueSlug } from '@/lib/timezone'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { bookAtPathFor, bookPathFor, loginPathFor, signupNextPath, signupPathFor } from '@/lib/club-link'
import { clubNow, courtsLabel, freeStartsToday, openState, priceFrom, shortClock, type PageBooking, type PageCourt } from '@/lib/club-page'
import { fmtClock } from '@/lib/clock'
import RememberClub from '@/components/club/RememberClub'
import { clubStates, type ClubState } from '@/lib/live-clubs'
import { VENUES, COUNTRIES } from '@/lib/venues'
import { myClubWaits } from '@/lib/club-waitlist'
import SoonSignup from '@/components/clubs/SoonSignup'
import BrandMark from '@/components/ui/BrandMark'
import NotFoundCard from '@/components/ui/NotFoundCard'
import BackLink from '@/components/ui/BackLink'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const st = (await clubStates())[params.slug]
  const v = st && st !== 'off' ? getVenue(params.slug) : null
  const known = VENUES.find(x => x.slug === params.slug)
  return { title: v ? `${v.name} | ${st === 'soon' ? 'Coming soon' : 'Book a court'}` : known ? `${known.name} | PadelTech` : 'Page not found | PadelTech' }
}

const byName = (a: PageCourt, b: PageCourt) => a.name.localeCompare(b.name, undefined, { numeric: true })
const card: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)' }
const LABEL = 'text-[11.5px] font-extrabold uppercase'

// A club's own booking page, the one behind its link and QR code. Open to anyone, no account needed to look.
export default async function ClubLinkPage({ params }: { params: { slug: string } }) {
  const states = await clubStates()
  if (states[params.slug] === 'soon') return <ComingSoonPage slug={params.slug} states={states} />
  // A club in the app's list that isn't on PadelTech right now says so by name, and points to the live clubs nearby.
  if (states[params.slug] !== 'live') {
    if (!VENUES.some(v => v.slug === params.slug)) notFound()
    return <ClubOffPage slug={params.slug} states={states} />
  }
  const venue = getVenue(params.slug)!
  const admin = createAdminClient() as any
  const [{ data: courtRows }, settings, { data: { session } }] = await Promise.all([
    admin.from('courts').select('id, name, is_active, price_per_hour').eq('venue_slug', venue.slug),
    loadVenueSettings(admin),
    createServerClient().auth.getSession(),
  ])
  const courts: PageCourt[] = ((courtRows ?? []) as any[]).filter(c => c.is_active !== false)
    .map(c => ({ id: c.id, name: c.name ?? 'Court', price_per_hour: c.price_per_hour })).sort(byName)
  const open = isOpenForBooking(settings, venue.slug) && courts.length > 0
  // Has courts but the owner has switched booking off: say so, rather than "coming soon" (which is for a club with no courts yet).
  const switchedOff = courts.length > 0 && !isOpenForBooking(settings, venue.slug)
  const now = clubNow(timezoneForVenueSlug(venue.slug))
  const hrs = dayHours(weekFor(settings, venue.slug), now.date)
  const state = openState(hrs, now.minutes)

  let bookings: PageBooking[] = []
  if (open && hrs) {
    const { data } = await admin.from('bookings').select('court_id, start_time, end_time, duration_minutes')
      .in('court_id', courts.map(c => c.id)).eq('date', now.date).in('status', ['confirmed', 'blocked'])
    bookings = (data ?? []) as PageBooking[]
  }
  const free = open && hrs ? freeStartsToday({ courts, bookings, open: hrs.open, close: hrs.close, nowMinutes: now.minutes }) : []
  const from = priceFrom(courts)
  const fromText = from == null ? null : formatPrice(from, currencyForVenueSlug(venue.slug))
  const go = session ? bookPathFor(venue.slug) : signupPathFor(venue.slug)
  const timeHref = (t: string) => { const p = bookAtPathFor(venue.slug, now.date, t); return session ? p : signupNextPath(p) }
  const place = venue.address.split(',').slice(0, 2).join(',').trim()

  const facts: [string, string, string][] = [
    ['Courts', String(courts.length), 'club-link-courts'],
    ...(fromText ? [['From', `${fromText}`, 'club-link-price'] as [string, string, string]] : []),
    // Tight ("6am–10pm") so it stays on one line in a third of a phone screen.
    ['Today', hrs ? `${shortClock(hrs.open)}–${shortClock(hrs.close)}`.replace(/ /g, '') : 'Closed', 'club-link-hours'],
  ]
  const how: [string, string, string][] = [
    ['1', 'Pick a time', 'Any free court, any day this week'],
    ['2', 'Pay, or split it', 'Each friend pays their own share'],
    ['3', 'Play', 'It goes straight into your calendar'],
  ]

  const hero = (
    <div className="rounded-[26px] p-6 md:p-8" style={{ background: 'radial-gradient(120% 120% at 100% 0%, rgba(127,176,255,.35), transparent 55%), linear-gradient(160deg, #2f6fd6, #1d3f8d)', color: '#fff', boxShadow: '0 14px 30px rgba(29,63,141,.30)' }}>
      <span className="inline-block rounded-full px-3 py-1 text-[11px] font-black uppercase" style={{ background: '#fff', color: '#0f151c', letterSpacing: '0.08em' }} data-testid="club-link-name">{venue.name}</span>
      {open && (
        <div className="flex items-center gap-2 mt-4 text-[11.5px] font-black uppercase" style={{ letterSpacing: '0.08em', color: state.open ? '#9ff5cb' : '#dbe7ff' }} data-testid="club-link-open">
          <span className="rounded-full" style={{ width: 8, height: 8, background: state.open ? '#22b06c' : '#9aa6b3', boxShadow: state.open ? '0 0 0 4px rgba(34,176,108,.28)' : 'none' }} />
          {state.line}
        </div>
      )}
      <h1 className="text-[30px] md:text-[44px] leading-[1.08] font-black mt-2" style={{ border: 0, padding: 0, letterSpacing: '-0.02em', color: '#fff' }}>Book a court<br />in 30 seconds.</h1>
      <p className="text-[14px] mt-2" style={{ color: '#dbe7ff' }}>{place}</p>
    </div>
  )

  const factTiles = (
    <div className="grid gap-2.5 mt-3" style={{ gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }}>
      {facts.map(([k, v, id]) => (
        <div key={k} className="rounded-2xl px-2.5 sm:px-3 py-3" style={card} data-testid={id}>
          <div className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>{k}</div>
          <div className="font-black leading-tight mt-0.5 whitespace-nowrap" style={{ color: 'var(--label-blue)', fontSize: v.length > 7 ? 'clamp(12px, 3.6vw, 16px)' : v.length > 5 ? 'clamp(16px, 5.2vw, 22px)' : 24 }}>{v}</div>
          {k === 'From' && <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>an hour</div>}
        </div>
      ))}
    </div>
  )

  const freeTimes = (
    <div data-testid="club-link-free">
      <div className={LABEL} style={{ letterSpacing: '0.14em', color: 'var(--label-blue)', margin: '0 0 10px 2px' }}>Free today</div>
      {free.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {free.map(f => {
            const [clock, ampm] = fmtClock(f.time).split(' ')
            return (
              <Link key={f.time} href={timeHref(f.time)} data-testid="club-link-time" data-time={f.time}
                className="rounded-2xl px-2 py-2.5 text-center transition-colors hover:border-[var(--brand-primary)]" style={card}>
                <div className="text-[17px] md:text-[19px] font-black">{clock}<span className="text-[11px] font-extrabold" style={{ color: 'var(--text-muted)' }}> {ampm}</span></div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{courtsLabel(f.courts, courts.length)}</div>
              </Link>
            )
          })}
          <Link href={go} className="rounded-2xl px-2 py-2.5 text-center text-[13px] font-extrabold flex items-center justify-center"
            style={{ border: '1px dashed var(--brand-primary-text)', color: 'var(--brand-primary-text)' }} data-testid="club-link-more">More times ›</Link>
        </div>
      ) : (
        <div className="rounded-2xl px-4 py-3 text-[13.5px]" style={{ ...card, color: 'var(--text-muted)' }} data-testid="club-link-none-today">
          {state.open ? 'No free courts left today. Pick another day below.' : 'No more times today. Pick a day below.'}
        </div>
      )}
    </div>
  )

  const button = (
    <Link href={go} data-testid="club-link-go" className="block text-center rounded-2xl py-4 text-[16px] font-black"
      style={{ background: '#d4f53c', color: '#17240a', boxShadow: '0 6px 18px rgba(212,245,60,.18)' }}>
      Pick a day and time →
    </Link>
  )

  const steps = (
    <div>
      <div className={LABEL} style={{ letterSpacing: '0.14em', color: 'var(--label-blue)', margin: '0 0 10px 2px' }}>How it works</div>
      <div className="rounded-[20px] px-4 py-1.5" style={card}>
        {how.map(([n, t, s], i) => (
          <div key={n} className="flex items-center gap-3 py-2.5" style={i < how.length - 1 ? { borderBottom: '1px solid var(--border)' } : undefined}>
            <span className="shrink-0 flex flex-col items-center justify-center text-white font-black" style={{ width: 38, height: 38, borderRadius: 12, background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)' }}>
              <span style={{ fontSize: 7, letterSpacing: '0.1em', color: '#cfe0ff' }}>STEP</span><span className="leading-none text-[16px]">{n}</span>
            </span>
            <span><b className="text-[14.5px] block">{t}</b><span className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{s}</span></span>
          </div>
        ))}
      </div>
    </div>
  )

  const signedOutLines = session ? null : (
    <div className="note-under text-center">
      <p>New here? You&apos;ll make a free account at the next step and join {venue.name}.</p>
      <p className="mt-1">Already have an account? <Link href={loginPathFor(venue.slug)} className="font-bold" style={{ color: 'var(--brand-primary-text)' }} data-testid="club-link-login">Log in</Link></p>
    </div>
  )

  const closed = (
    <div className="rounded-2xl mt-4 px-4 py-5 text-center" style={card} data-testid="club-link-closed">
      <div className="text-[16px] font-extrabold">{switchedOff ? 'Not taking bookings right now' : 'Courts coming soon'}</div>
      <p className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>{switchedOff ? `${venue.name} has paused online booking. Please check back soon.` : `${venue.name} isn't taking bookings through PadelTech yet.`}</p>
    </div>
  )

  return (
    <main className="min-h-screen px-4 pt-5 pb-10 md:px-10 md:pt-7" style={{ background: 'radial-gradient(90% 50% at 50% 0%, var(--brand-primary-muted), var(--bg-base) 65%)', color: 'var(--text-primary)' }}>
      <RememberClub slug={venue.slug} />
      <div className="mx-auto w-full max-w-[460px] md:max-w-[1180px]" data-testid="club-link-page">
        <div className="mb-3"><BackLink /></div>
        <div className="flex items-center justify-between mb-4 md:mb-6">
          <BrandMark size={13} />
          {!session && (
            <div className="flex items-center gap-2">
              <Link href={loginPathFor(venue.slug)} className="rounded-full px-3.5 py-1.5 text-[12.5px] font-extrabold" style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }} data-testid="club-link-login-top">Log in</Link>
              {open && <Link href={go} className="hidden md:inline-block rounded-full px-3.5 py-1.5 text-[12.5px] font-extrabold" style={{ background: '#d4f53c', color: '#17240a' }}>Sign up free</Link>}
            </div>
          )}
        </div>

        {open ? (
          <div className="md:grid md:gap-6 md:items-start" style={{ gridTemplateColumns: '1.15fr 1fr' }}>
            <div>
              {hero}
              {factTiles}
              <div className="hidden md:block mt-6">{steps}</div>
            </div>
            {/* On a computer the free times, the button and the sign-in lines sit together in one card on the right. */}
            <div className="mt-5 md:mt-0 md:rounded-[22px] md:p-6 md:border md:border-[var(--border)] md:bg-[var(--bg-surface)]">
              {freeTimes}
              <div className="mt-4">{button}</div>
              {signedOutLines}
              <div className="md:hidden mt-6">{steps}</div>
            </div>
          </div>
        ) : (
          <div className="md:max-w-[560px]">{hero}{closed}</div>
        )}
      </div>
    </main>
  )
}


// A coming-soon club's page: it can't be booked yet. "Be first to know", and the live clubs nearest it (same city,
// then same country) so a player can still book today.
async function ComingSoonPage({ slug, states }: { slug: string; states: Record<string, ClubState> }) {
  const venue = getVenue(slug)
  const { data: { session } } = await createServerClient().auth.getSession()
  const admin = createAdminClient() as any
  const waiting = session ? (await myClubWaits(admin, session.user.id)).includes(slug) : false
  const country = COUNTRIES.find(c => c.regions.includes(venue.region))
  const live = VENUES.filter(v => states[v.slug] === 'live')
  const nearby = [...live.filter(v => v.region === venue.region), ...live.filter(v => v.region !== venue.region && country?.regions.includes(v.region))].slice(0, 3)
  return (
    <main className="min-h-screen px-4 pt-5 pb-10 md:px-10 md:pt-7" style={{ background: 'radial-gradient(90% 50% at 50% 0%, var(--brand-primary-muted), var(--bg-base) 65%)', color: 'var(--text-primary)' }}>
      <div className="mx-auto w-full max-w-[460px]" data-testid="club-soon-page">
        <div className="mb-3"><BackLink /></div>
        <div className="flex items-center justify-between mb-4"><BrandMark size={13} /></div>
        <div className="rounded-[26px] p-6" style={{ background: 'radial-gradient(120% 120% at 100% 0%, rgba(127,176,255,.35), transparent 55%), linear-gradient(160deg, #2f6fd6, #1d3f8d)', color: '#fff', boxShadow: '0 14px 30px rgba(29,63,141,.30)' }}>
          <span className="inline-block rounded-full px-3 py-1 text-[11px] font-black uppercase" style={{ background: '#fff', color: '#0f151c', letterSpacing: '0.08em' }}>{venue.name}</span>
          <div className="flex items-center gap-2 mt-4 text-[11.5px] font-black uppercase" style={{ letterSpacing: '0.08em', color: '#fde68a' }}>
            <span className="rounded-full" style={{ width: 8, height: 8, background: '#f59e0b' }} />Coming soon to PadelTech
          </div>
          <h1 className="text-[30px] leading-[1.08] font-black mt-2" style={{ border: 0, padding: 0, letterSpacing: '-0.02em', color: '#fff' }}>Booking here<br />opens soon.</h1>
          <p className="text-[14px] mt-2" style={{ color: '#dbe7ff' }}>{venue.region}{country ? `, ${country.name}` : ''}</p>
        </div>
        <SoonSignup slug={slug} name={venue.name} signedIn={!!session} waiting={waiting} />
        {nearby.length > 0 && (
          <>
            <div className={`${LABEL} mt-6 mb-2.5 ml-0.5`} style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>Book now, nearby</div>
            <div className="flex flex-col gap-2.5">
              {nearby.map(v => (
                <Link key={v.slug} href={`/c/${v.slug}`} className="flex items-center gap-3.5 rounded-[20px] p-4" style={card} data-testid="soon-nearby">
                  <span className="flex-1 min-w-0"><span className="block text-[15px] font-black truncate">{v.name}</span><span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{v.region}</span></span>
                  <span className="text-[18px] font-black" style={{ color: 'var(--label-blue)' }}>›</span>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  )
}

// A club that is in the app's list but switched off: not a dead end. Its name, and where to book instead.
function ClubOffPage({ slug, states }: { slug: string; states: Record<string, ClubState> }) {
  const venue = getVenue(slug)
  const country = COUNTRIES.find(c => c.regions.includes(venue.region))
  const live = VENUES.filter(v => states[v.slug] === 'live')
  const sameCity = live.filter(v => v.region === venue.region)
  const nearby = (sameCity.length ? sameCity : live.filter(v => country?.regions.includes(v.region))).slice(0, 4)
  const where = sameCity.length ? venue.region : country?.name ?? ''
  const action = nearby.length === 1 ? { label: `Book ${nearby[0].name}`, href: `/c/${nearby[0].slug}` }
    : nearby.length > 1 ? { label: `Find a club in ${where}`, href: '#nearby' }
    : { label: 'Find a club', href: '/book' }
  return (
    <NotFoundCard testId="club-off-page" icon="racket" kicker="Not taking bookings here" title={`${venue.name} isn't on PadelTech right now`}
      text={nearby.length ? `You can still book other clubs near you${where ? ` in ${where}` : ''}.` : 'You can still book other clubs on PadelTech.'}
      action={action} nearby={nearby.map(v => ({ slug: v.slug, name: v.name, region: v.region }))} />
  )
}
