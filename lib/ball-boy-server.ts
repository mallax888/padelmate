// Server-only: Ball Boy (084_ball_boy.sql, rules in lib/ball-boy.ts). Someone tells the club something; the same thing told
// twice is one job; the club sees one list, says who has it and when it's sorted, and everyone who told us hears.
import { isPlatformAdmin } from '@/lib/club-access'
import { platformAdminEmails } from '@/lib/fee-changes'
import { accessHolders } from '@/lib/multi-club-server'
import { firstName } from '@/lib/owner-notes-server'
import { withLink } from '@/lib/notify-links'
import { sendPushToUser } from '@/lib/push'
import { covers, reachOf } from '@/lib/team'
import type { TeamCaller } from '@/lib/team-server'
import { timezoneForVenueSlug } from '@/lib/timezone'
import { venueClock } from '@/lib/today'
import { fmtClock } from '@/lib/clock'
import { formatPrice, currencyForVenueSlug } from '@/lib/currency'
import { VENUES, getVenue } from '@/lib/venues'
import { liveClubSlugs } from '@/lib/live-clubs'
import { buzzes, isId, seesJob, sortLines, titleFor, whenText, type Kind, type Scope, type Status, type TellInput } from '@/lib/ball-boy'

type Fail = { error: string; status: number }
const fail = (status: number, error: string): Fail => ({ status, error })
const NOT_YET = 'Ball Boy needs the 084 database change. Run it, then try again.'
const HOURLY = 12 // things one person can send in an hour
const SORTED_DAYS = 14, PHOTO_DAYS = 30
const JOB = 'id, venue_slug, scope, kind, what, court_id, booking_id, title, urgent, status, taken_by, created_at, seen_at, taken_at, sorted_at'
type Job = { id: string; venue_slug: string; scope: Scope; kind: Kind; what: string | null; court_id: string | null; booking_id: string | null; title: string; urgent: boolean; status: Status; taken_by: string | null; created_at: string; seen_at: string | null; taken_at: string | null; sorted_at: string | null }
const missingTable = (e: any): boolean => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /ball_boy/.test(String(e.message)) && /find|exist/.test(String(e.message)))

// ── Who hears ──
async function people(admin: any, job: Pick<Job, 'venue_slug' | 'scope' | 'kind'>): Promise<string[]> {
  const { data } = await admin.from('profiles').select('id, role, email, managed_venue_slug, managed_country').in('role', ['staff', 'admin'])
  const all = (data ?? []) as any[], named = platformAdminEmails()
  const padel = all.filter(p => p.role === 'admin' && !p.managed_venue_slug && !p.managed_country && (!named.length || named.includes(String(p.email ?? '').toLowerCase()))).map(p => p.id as string)
  if (job.scope === 'padeltech') return padel
  const listed = await accessHolders(admin, job.venue_slug)
  const club = all.filter(p => seesJob(p.role, job.kind) && (listed.has(p.id) || ((p.managed_venue_slug || p.managed_country) && covers(reachOf(p), { kind: 'club', venueSlug: job.venue_slug })))).map(p => p.id as string)
  return club.length ? club : padel // a club with nobody on its team yet: nothing is dropped
}
// The bell, and the phone if it's worth buzzing (lib/ball-boy.ts buzzes). Never throws: telling the club must not fail because an alert did.
async function alert(admin: any, ids: string[], o: { title: string; body: string; url: string; buzz: boolean }) {
  if (!ids.length) return
  try { await admin.from('notifications').insert(ids.map(user_id => ({ user_id, type: withLink('ball_boy', o.url), message: `${o.title}. ${o.body}`.slice(0, 500) }))) } catch (e) { console.error('Ball Boy: could not save an alert', e) }
  if (o.buzz) await Promise.all(ids.map(id => sendPushToUser(admin, id, { title: o.title, body: o.body.slice(0, 140), url: o.url }).catch(() => null)))
}
const clubUrl = (j: Job) => (j.scope === 'padeltech' ? `/platform/ball-boy?job=${j.id}` : `/admin/ball-boy?venue=${j.venue_slug}&job=${j.id}`)
const hourAt = (slug: string) => venueClock(slug, Date.now()).hour
async function tellClub(admin: any, j: Job, byId: string, more = false) {
  const ids = (await people(admin, j)).filter(id => id !== byId)
  const title = j.urgent ? 'People can’t play' : more ? 'Ball Boy: more to add' : j.kind === 'player' ? 'Ball Boy: just for you' : 'Ball Boy'
  await alert(admin, ids, { title, body: `${j.title} · ${getVenue(j.venue_slug).name}`, url: clubUrl(j), buzz: buzzes(j.kind, j.urgent, hourAt(j.venue_slug)) })
}
async function tellPlayers(admin: any, j: Job, byId: string, title: string, body: string) {
  const { data } = await admin.from('ball_boy_tells').select('user_id').eq('job_id', j.id)
  const ids = ((data ?? []) as any[]).map(r => r.user_id as string).filter(id => id !== byId)
  await alert(admin, ids, { title, body, url: `/ball-boy/${j.id}`, buzz: buzzes('else', false, hourAt(j.venue_slug)) })
}

// ── Telling ──
async function tooMany(admin: any, me: string): Promise<boolean> {
  const { count } = await admin.from('ball_boy_notes').select('id', { count: 'exact', head: true }).eq('user_id', me).eq('from_club', false).gte('created_at', new Date(Date.now() - 3600000).toISOString())
  return (count ?? 0) >= HOURLY
}
async function addNoteRow(admin: any, jobId: string, me: string, fromClub: boolean, body: string, photo: string | null): Promise<boolean> {
  const { data, error } = await admin.from('ball_boy_notes').insert({ job_id: jobId, user_id: me, from_club: fromClub, body }).select('id').single()
  if (error) return false
  if (photo) await admin.from('ball_boy_photos').insert({ note_id: data.id, jpeg: photo })
  return true
}
const openFix = async (admin: any, courtId: string, what: string): Promise<Job | null> =>
  (await admin.from('ball_boy_jobs').select(JOB).eq('kind', 'fix').eq('court_id', courtId).eq('what', what).neq('status', 'sorted').limit(1)).data?.[0] ?? null

export async function tell(admin: any, me: string, slug: string, v: TellInput, photo: string | null): Promise<{ ok: true; id: string; joined: boolean } | Fail> {
  if (!VENUES.some(x => x.slug === slug)) return fail(400, 'Pick a club.')
  if (await tooMany(admin, me)) return fail(429, 'That’s a lot in one hour. Try again a bit later, or ask at the front desk.')
  let court: string | null = null
  if (v.courtId) {
    const { data } = await admin.from('courts').select('name').eq('id', v.courtId).eq('venue_slug', slug).maybeSingle()
    if (!data) return fail(400, 'That court isn’t at this club.')
    court = data.name
  }
  if (v.bookingId && !(await myGames(admin, me)).some(g => g.id === v.bookingId && g.slug === slug)) return fail(400, 'That game isn’t one of yours at this club.')
  // The same thing on the same court is one job, however many people see it.
  const merges = v.kind === 'fix' && !!v.courtId && v.what !== 'other'
  let job = merges ? await openFix(admin, v.courtId!, v.what!) : null, joined = !!job
  if (!job) {
    const { data, error } = await admin.from('ball_boy_jobs').insert({
      venue_slug: slug, scope: v.toPadelTech ? 'padeltech' : 'club', kind: v.kind, what: v.what, court_id: v.courtId, booking_id: v.bookingId, title: titleFor(v, court), urgent: v.urgent,
    }).select(JOB).single()
    if (error?.code === '23505') { job = await openFix(admin, v.courtId!, v.what!); joined = true } // two people, same second
    else if (error) return missingTable(error) ? fail(503, NOT_YET) : fail(500, 'Could not send that. Try again.')
    else job = data
  }
  if (!job) return fail(500, 'Could not send that. Try again.')
  const { error: tellError } = await admin.from('ball_boy_tells').upsert({ job_id: job.id, user_id: me }, { onConflict: 'job_id,user_id', ignoreDuplicates: true })
  if (tellError || !(await addNoteRow(admin, job.id, me, false, v.body, photo))) {
    if (!joined) await admin.from('ball_boy_jobs').delete().eq('id', job.id)
    return fail(500, 'Could not send that. Try again.')
  }
  const nowUrgent = joined && v.urgent && !job.urgent
  if (nowUrgent) { await admin.from('ball_boy_jobs').update({ urgent: true }).eq('id', job.id); job.urgent = true }
  // Told once is enough: the club hears again about the same thing only if people now can't play.
  if (!joined || nowUrgent) await tellClub(admin, job, me)
  return { ok: true, id: job.id, joined }
}

const tellerOf = async (admin: any, me: string, id: string): Promise<Job | null> => {
  if (!isId(id)) return null
  const { data: t } = await admin.from('ball_boy_tells').select('job_id').eq('job_id', id).eq('user_id', me).maybeSingle()
  return t ? (await admin.from('ball_boy_jobs').select(JOB).eq('id', id).maybeSingle()).data : null
}

// "Add something", and "It's not sorted" on one the club has closed (which opens it again).
export async function addMore(admin: any, me: string, id: string, body: string, photo: string | null): Promise<{ ok: true; id: string } | Fail> {
  const job = await tellerOf(admin, me, id)
  if (!job) return fail(404, 'That can’t be found.')
  if (body.length < 2 && !photo) return fail(400, 'Write a few words or add a photo.')
  if (await tooMany(admin, me)) return fail(429, 'That’s a lot in one hour. Try again a bit later, or ask at the front desk.')
  let to = job
  if (job.status === 'sorted') {
    const { error } = await admin.from('ball_boy_jobs').update({ status: 'new', sorted_at: null, taken_by: null, taken_at: null, seen_at: null }).eq('id', id)
    if (error?.code === '23505') { // someone has told the club about it again since: join that one
      const open = await openFix(admin, job.court_id!, job.what!)
      if (!open) return fail(500, 'Could not send that. Try again.')
      await admin.from('ball_boy_tells').upsert({ job_id: open.id, user_id: me }, { onConflict: 'job_id,user_id', ignoreDuplicates: true }); to = open
    } else if (error) return fail(500, 'Could not send that. Try again.')
    else to = { ...job, status: 'new' }
  }
  if (!(await addNoteRow(admin, to.id, me, false, body, photo))) return fail(500, 'Could not send that. Try again.')
  await tellClub(admin, to, me, true)
  return { ok: true, id: to.id }
}

// ── What a player sees ──
export type Mine = { id: string; title: string; kind: Kind; status: Status; when: string }
export async function myJobs(admin: any, me: string): Promise<Mine[]> {
  const { data } = await admin.from('ball_boy_tells').select(`created_at, ball_boy_jobs!inner(${JOB})`).eq('user_id', me).order('created_at', { ascending: false }).limit(20)
  const cut = Date.now() - 30 * 86400000
  return ((data ?? []) as any[]).map(r => r.ball_boy_jobs as Job).filter(j => j.status !== 'sorted' || Date.parse(j.sorted_at ?? j.created_at) > cut)
    .map(j => ({ id: j.id, title: j.title, kind: j.kind, status: j.status, when: whenText(j.created_at, timezoneForVenueSlug(j.venue_slug)) }))
}

export type Note = { id: string; who: string; fromClub: boolean; mine: boolean; body: string; photo: boolean; when: string }
export type JobView = {
  id: string; title: string; kind: Kind; scope: Scope; status: Status; urgent: boolean; club: string; venueSlug: string; takenBy: string | null; tellers: number; notes: Note[]
  told: string; seen: string | null; taken: string | null; sorted: string | null
}
async function view(admin: any, j: Job, me: string, club: boolean): Promise<JobView> {
  const tz = timezoneForVenueSlug(j.venue_slug), at = (iso: string | null) => (iso ? whenText(iso, tz) : null)
  const [{ count }, { data: rows }, { data: mine }] = await Promise.all([
    admin.from('ball_boy_tells').select('job_id', { count: 'exact', head: true }).eq('job_id', j.id),
    admin.from('ball_boy_notes').select('id, user_id, from_club, body, created_at, profiles(full_name, nickname), ball_boy_photos(note_id)').eq('job_id', j.id).order('created_at'),
    admin.from('ball_boy_tells').select('created_at').eq('job_id', j.id).eq('user_id', me).maybeSingle(),
  ])
  const { data: by } = j.taken_by ? await admin.from('profiles').select('full_name, nickname').eq('id', j.taken_by).maybeSingle() : { data: null }
  // A player sees what they wrote and what the club said. What the other people wrote is for the club only.
  const notes = ((rows ?? []) as any[]).filter(n => club || n.from_club || n.user_id === me).map(n => {
    const photo = Array.isArray(n.ball_boy_photos) ? n.ball_boy_photos.length > 0 : !!n.ball_boy_photos
    const name = n.profiles?.nickname ?? n.profiles?.full_name
    return { id: n.id, who: n.user_id === me ? 'You' : n.from_club && !club ? (j.scope === 'padeltech' ? 'PadelTech' : 'The club') : name ?? 'Player', fromClub: n.from_club, mine: n.user_id === me, body: n.body, photo, when: at(n.created_at)! }
  }).filter(n => n.body || n.photo)
  return {
    id: j.id, title: j.title, kind: j.kind, scope: j.scope, status: j.status, urgent: j.urgent, club: getVenue(j.venue_slug).name, venueSlug: j.venue_slug, tellers: count ?? 1, notes,
    takenBy: by ? firstName((by as any).nickname ?? (by as any).full_name) : null, told: at(club ? j.created_at : (mine as any)?.created_at ?? j.created_at)!, seen: at(j.seen_at), taken: at(j.taken_at), sorted: at(j.sorted_at),
  }
}
export async function myJob(admin: any, me: string, id: string): Promise<JobView | null> {
  const j = await tellerOf(admin, me, id)
  return j ? view(admin, j, me, false) : null
}

// Games to pick from for "My booking or money": the ones they booked or shared, two months back and a month ahead.
export type Game = { id: string; slug: string; label: string }
export async function myGames(admin: any, me: string): Promise<Game[]> {
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10), COLS = 'id, date, start_time, status, courts!inner(name, venue_slug)'
  const [{ data: own }, { data: shared }] = await Promise.all([
    admin.from('bookings').select(COLS).eq('user_id', me).neq('status', 'blocked').gte('date', day(-60)).lte('date', day(31)).order('date', { ascending: false }).limit(12),
    admin.from('booking_splits').select(`bookings!inner(${COLS})`).eq('user_id', me).gte('bookings.date', day(-60)).lte('bookings.date', day(31)).limit(20),
  ])
  const all = [...((own ?? []) as any[]), ...((shared ?? []) as any[]).map(s => s.bookings)].filter((b, i, a) => a.findIndex(x => x.id === b.id) === i)
  return all.sort((a, b) => (b.date + b.start_time).localeCompare(a.date + a.start_time)).slice(0, 8).map(b => ({
    id: b.id, slug: b.courts.venue_slug,
    label: `${new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(b.date + 'T12:00:00Z'))}, ${fmtClock(b.start_time)} · ${b.courts.name}${b.status === 'cancelled' ? ' (cancelled)' : ''}`,
  }))
}

// The clubs someone can tell, the likeliest first: where they last played (or play next), then their home club, then the rest.
export type Place = { slug: string; name: string; courts: { id: string; name: string }[] }
export async function placesFor(admin: any, home: string | null, games: Game[], teamClubs: string[]): Promise<Place[]> {
  const live = await liveClubSlugs().catch(() => [] as string[])
  const mine = Array.from(new Set([...teamClubs, ...games.slice(0, 1).map(g => g.slug), ...(home ? [home] : []), ...games.map(g => g.slug)])).filter(s => VENUES.some(v => v.slug === s))
  const slugs = mine.length ? mine : live.slice(0, 30)
  if (!slugs.length) return []
  const { data } = await admin.from('courts').select('id, name, venue_slug').eq('is_active', true).in('venue_slug', slugs)
  const byName = new Intl.Collator('en', { numeric: true })
  return slugs.map(s => ({ slug: s, name: getVenue(s).name, courts: ((data ?? []) as any[]).filter(c => c.venue_slug === s).map(c => ({ id: c.id as string, name: c.name as string })).sort((a, b) => byName.compare(a.name, b.name)) }))
}

// ── What the club sees ──
const mayRun = (c: TeamCaller, j: Pick<Job, 'venue_slug' | 'scope' | 'kind'>): boolean =>
  j.scope === 'padeltech' ? isPlatformAdmin(c) : seesJob(c.role, j.kind) && covers(c.reach, { kind: 'club', venueSlug: j.venue_slug })
const load = async (admin: any, c: TeamCaller, id: unknown): Promise<Job | null> => {
  if (!isId(id)) return null
  const { data } = await admin.from('ball_boy_jobs').select(JOB).eq('id', id).maybeSingle()
  return data && mayRun(c, data) ? data : null
}

export type ListLine = { id: string; title: string; kind: Kind; status: Status; urgent: boolean; createdAt: string; about: string }
// slug null: everything clubs have asked PadelTech.
export async function clubList(admin: any, c: TeamCaller, slug: string | null): Promise<{ lines: ListLine[] } | Fail> {
  if (slug === null ? !isPlatformAdmin(c) : !covers(c.reach, { kind: 'club', venueSlug: slug })) return fail(403, 'That club is outside your reach.')
  const base = () => { const q = admin.from('ball_boy_jobs').select(`${JOB}, ball_boy_tells(created_at, user_id, profiles(full_name, nickname))`).eq('scope', slug === null ? 'padeltech' : 'club'); return slug === null ? q : q.eq('venue_slug', slug) }
  const [open, done] = await Promise.all([
    base().neq('status', 'sorted').order('created_at', { ascending: false }).limit(200),
    base().eq('status', 'sorted').gte('sorted_at', new Date(Date.now() - SORTED_DAYS * 86400000).toISOString()).order('sorted_at', { ascending: false }).limit(20),
  ])
  if (open.error) return missingTable(open.error) ? fail(503, NOT_YET) : fail(500, 'Could not load the list.')
  const rows = ([...(open.data ?? []), ...(done.data ?? [])] as any[]).filter(j => seesJob(c.role, j.kind))
  const takers = Array.from(new Set(rows.map(j => j.taken_by).filter(Boolean)))
  const { data: ps } = takers.length ? await admin.from('profiles').select('id, full_name, nickname').in('id', takers) : { data: [] }
  const taker = new Map(((ps ?? []) as any[]).map(p => [p.id, firstName(p.nickname ?? p.full_name)]))
  return { lines: sortLines(rows.map(j => {
    const n = (j.ball_boy_tells ?? []).length, p = j.ball_boy_tells?.[0]?.profiles, who = n > 1 ? `${n} people told us` : p ? firstName(p.nickname ?? p.full_name) : 'Player'
    const by = j.taken_by ? taker.get(j.taken_by) : null
    return { id: j.id, title: j.title, kind: j.kind, status: j.status, urgent: j.urgent, createdAt: j.created_at, about: `${slug === null ? `${getVenue(j.venue_slug).name} · ` : ''}${who} · ${by && j.status === 'on_it' ? `${by} has it` : by && j.status === 'sorted' ? `${by} sorted it` : whenText(j.created_at, timezoneForVenueSlug(j.venue_slug))}` }
  })) }
}

// How many are waiting, for the card on Today. Never throws: before 084 there is simply no card.
export async function clubWaiting(admin: any, role: string, slug: string): Promise<{ open: number; now: number; top: string } | null> {
  const { data, error } = await admin.from('ball_boy_jobs').select('kind, urgent, status, title, created_at').eq('venue_slug', slug).eq('scope', 'club').neq('status', 'sorted').limit(200)
  if (error) return null
  const rows = sortLines(((data ?? []) as any[]).filter(j => seesJob(role, j.kind)).map(j => ({ ...j, createdAt: j.created_at })))
  return rows.length ? { open: rows.length, now: rows.filter(j => j.urgent).length, top: rows[0].title } : null
}

// What the app already knows about the game they mean, so nobody has to look it up. Amounts only for investors, as everywhere.
async function moneyFacts(admin: any, j: Job, showMoney: boolean): Promise<string[]> {
  if (!j.booking_id) return []
  const { data: b } = await admin.from('bookings').select('date, start_time, status, price_nzd, payment_method, stripe_payment_id, courts(name)').eq('id', j.booking_id).maybeSingle()
  if (!b) return []
  const [{ data: splits }, { data: changes }] = await Promise.all([
    admin.from('booking_splits').select('status').eq('booking_id', j.booking_id),
    admin.from('booking_changes').select('card_cents').eq('booking_id', j.booking_id).eq('status', 'done').gt('card_cents', 0),
  ])
  const shares = ((splits ?? []) as any[]).filter(s => s.status !== 'cancelled'), paid = shares.filter(s => s.status === 'paid').length, extra = (changes ?? []).length
  const day = new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(b.date + 'T12:00:00Z'))
  return [
    `${b.courts?.name}, ${day} at ${fmtClock(b.start_time)}${b.status === 'cancelled' ? ' (cancelled)' : b.status === 'pending' ? ' (not paid yet)' : ''}`,
    ...(showMoney ? [`Court price ${formatPrice(Number(b.price_nzd), currencyForVenueSlug(j.venue_slug))}`] : []),
    b.stripe_payment_id ? `The booker made ${extra ? `${1 + extra} card payments (${extra} for changing the time)` : 'one card payment'}` : 'No card payment from the booker in the app',
    ...(shares.length ? [`${paid} of ${shares.length} ${shares.length === 1 ? 'friend has' : 'friends have'} paid their share`] : []),
  ]
}

export type ClubJob = JobView & { facts: string[]; people: { id: string; name: string }[] }
// Opening a job is what "the club's seen it" means.
export async function openJob(admin: any, c: TeamCaller, id: unknown): Promise<ClubJob | Fail> {
  const j = await load(admin, c, id)
  if (!j) return fail(404, 'That can’t be found.')
  if (j.status === 'new') {
    const now = new Date().toISOString()
    const { data } = await admin.from('ball_boy_jobs').update({ status: 'seen', seen_at: now }).eq('id', j.id).eq('status', 'new').select('id')
    if ((data ?? []).length) { j.status = 'seen'; j.seen_at = now }
  }
  const [v, facts, { data: tellers }] = await Promise.all([
    view(admin, j, c.id, true), moneyFacts(admin, j, c.role === 'admin'),
    admin.from('ball_boy_tells').select('user_id, profiles(full_name, nickname)').eq('job_id', j.id).order('created_at').limit(20),
  ])
  return { ...v, facts, people: ((tellers ?? []) as any[]).map(t => ({ id: t.user_id, name: t.profiles?.full_name ?? t.profiles?.nickname ?? 'Player' })) }
}

export type Act = 'take' | 'sorted' | 'reply'
export async function act(admin: any, c: TeamCaller, id: unknown, what: Act, reply: string, photo: string | null = null): Promise<{ ok: true } | Fail> {
  const j = await load(admin, c, id)
  if (!j) return fail(404, 'That can’t be found.')
  if (what === 'reply' && reply.length < 2 && !photo) return fail(400, 'Write a few words or add a photo.')
  const now = new Date().toISOString(), who = j.scope === 'padeltech' ? 'PadelTech' : firstName(c.name), seen = j.seen_at ?? now
  if (what === 'take') {
    // Only one person gets it, even if two tap at once.
    const { data } = await admin.from('ball_boy_jobs').update({ status: 'on_it', taken_by: c.id, taken_at: now, seen_at: seen }).eq('id', j.id).in('status', ['new', 'seen']).select('id')
    if (!(data ?? []).length) return fail(409, j.status === 'sorted' ? 'That one’s already sorted.' : 'Someone already has that one.')
  } else if (what === 'sorted') {
    const { data } = await admin.from('ball_boy_jobs').update({ status: 'sorted', sorted_at: now, seen_at: seen, taken_by: j.taken_by ?? c.id, taken_at: j.taken_at ?? now }).eq('id', j.id).neq('status', 'sorted').select('id')
    if (!(data ?? []).length) return fail(409, 'That one’s already sorted.')
  } else if (j.status === 'new') await admin.from('ball_boy_jobs').update({ status: 'seen', seen_at: now }).eq('id', j.id)
  if ((reply || photo) && !(await addNoteRow(admin, j.id, c.id, true, reply, photo))) return fail(500, 'Could not send your message. Try again.')
  const title = what === 'take' ? `${who}’s on it` : what === 'sorted' ? 'Sorted' : `${j.scope === 'padeltech' ? 'PadelTech' : getVenue(j.venue_slug).name} replied`
  await tellPlayers(admin, j, c.id, title, reply ? `${j.title}: “${reply}”` : photo ? `${j.title}: they sent a photo` : j.title)
  return { ok: true }
}

// A player's photo is for them and the club. One the club sends (what they found, or that it's fixed) is for everyone who told us too.
export async function photoFor(admin: any, me: string, c: TeamCaller | null, noteId: string): Promise<Buffer | null> {
  if (!isId(noteId)) return null
  const { data: n } = await admin.from('ball_boy_notes').select('user_id, job_id, from_club').eq('id', noteId).maybeSingle()
  if (!n || (n.user_id !== me && !(c && (await load(admin, c, n.job_id))) && !(n.from_club && (await tellerOf(admin, me, n.job_id))))) return null
  const { data: p } = await admin.from('ball_boy_photos').select('jpeg').eq('note_id', noteId).maybeSingle()
  return p ? Buffer.from(p.jpeg, 'base64') : null
}

// Once a day: photos go 30 days after the job was sorted.
export async function clearOldPhotos(admin: any): Promise<void> {
  const { data } = await admin.from('ball_boy_photos').select('note_id, ball_boy_notes!inner(ball_boy_jobs!inner(sorted_at, status))').eq('ball_boy_notes.ball_boy_jobs.status', 'sorted').lt('ball_boy_notes.ball_boy_jobs.sorted_at', new Date(Date.now() - PHOTO_DAYS * 86400000).toISOString()).limit(500)
  const ids = ((data ?? []) as any[]).map(r => r.note_id)
  if (ids.length) await admin.from('ball_boy_photos').delete().in('note_id', ids)
}
