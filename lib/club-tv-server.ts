// The club TV address: works out what the club's screen shows right now and draws it (lib/club-tv.ts has the rules,
// lib/tv-html.ts the screens). Public, like the tournament TV: first names, initials and scores only. Every read is
// best effort: a fact that can't be read is left off the screen, never shown wrong.
import QRCode from 'qrcode'
import { getVenue, VENUES } from '@/lib/venues'
import { venueClock, addDaysStr } from '@/lib/today'
import { loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { dayHours } from '@/lib/venue-hours'
import { readBusyDays } from '@/lib/court-busy'
import { loadLive } from '@/lib/americano-live-server'
import { fmtClock } from '@/lib/clock'
import { cleanShow, freeHours, isNight, layoutFlip, screensNow, smartQr, spotsWords, turnIndex, type TvEvent, type TvTournament } from '@/lib/club-tv'
import { clubBoard, soonBoard, tvBoard, withTurn, type ClubScreen } from '@/lib/tv-html'
import { toMinutes } from '@/lib/venue-hours'

export const knownClub = (slug: string) => VENUES.some(v => v.slug === slug)

const qrSvg = (url: string, size: number) => QRCode.toString(url, { type: 'svg', margin: 0, width: size, color: { dark: '#0b1220', light: '#ffffff' } })

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const dateParts = (d: string) => { const [y, m, dd] = d.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, dd)); return { dow: dt.getUTCDay(), m: m - 1, d: dd } }
export const dateWords = (d: string) => { const p = dateParts(d); return `${DAYS[p.dow]} ${p.d} ${MONTHS[p.m]}` }
export function whenWords(date: string, start: string | null, today: string): string {
  const t = start ? ` · ${fmtClock(start)}` : ''
  if (date === today) return `Tonight${t}`.replace('Tonight', start && toMinutes(start) < 17 * 60 ? 'Today' : 'Tonight')
  if (date === addDaysStr(today, 1)) return `Tomorrow${t}`
  const p = dateParts(date)
  return `${DAYS[p.dow].slice(0, 3)} ${p.d} ${MONTHS[p.m].slice(0, 3)}${t}`
}

async function tournamentsAt(admin: any, slug: string, today: string) {
  const full = 'id, name, status, date, start_time, signup_open, max_players, members_only'
  const pick = async (cols: string) => Promise.all([
    admin.from('tournaments').select(cols).eq('venue_slug', slug).eq('status', 'in_progress').limit(6),
    admin.from('tournaments').select(cols).eq('venue_slug', slug).eq('status', 'draft').gte('date', today).lte('date', addDaysStr(today, 14)).order('date').limit(12),
    admin.from('tournaments').select(cols).eq('venue_slug', slug).eq('status', 'completed').gte('date', addDaysStr(today, -14)).order('date', { ascending: false }).limit(10),
  ])
  let res = await pick(full)
  if (res.some(r => r.error)) res = await pick('id, name, status, date') // before database change 075
  const [live, draft, done] = res.map(r => (r.data ?? []) as any[])
  return { live, draft, done }
}

export async function clubTvBoard(admin: any, slug: string, nowMs: number, origin: string): Promise<string> {
  const venue = getVenue(slug)
  const clock = venueClock(slug, nowMs)
  const { live, draft, done } = await tournamentsAt(admin, slug, clock.date)

  // When did each recent tournament finish (its last confirmed match)?
  const lastResult = new Map<string, number>()
  if (done.length) {
    const { data } = await admin.from('tournament_matches').select('tournament_id, completed_at').in('tournament_id', done.map(t => t.id)).not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(200)
    for (const m of (data ?? []) as any[]) if (!lastResult.has(m.tournament_id)) lastResult.set(m.tournament_id, Date.parse(m.completed_at))
  }
  const asTv = (t: any): TvTournament => ({ id: t.id, name: t.name, status: t.status, date: t.date, startTime: t.start_time ? String(t.start_time).slice(0, 5) : null, lastResultMs: lastResult.get(t.id) ?? null })
  const screens = screensNow([...live, ...done, ...draft].map(asTv), clock.date, clock.minutes, nowMs)

  // Spots left for the drafts (coming up, and starting soon)
  const counts = new Map<string, number>()
  if (draft.length) {
    const { data } = await admin.from('tournament_players').select('tournament_id').in('tournament_id', draft.map(t => t.id))
    for (const r of (data ?? []) as any[]) counts.set(r.tournament_id, (counts.get(r.tournament_id) ?? 0) + 1)
  }
  const events: TvEvent[] = draft.map(t => ({ id: t.id, name: t.name, date: t.date, startTime: t.start_time ? String(t.start_time).slice(0, 5) : null,
    spotsLeft: t.max_players ? Math.max(0, t.max_players - (counts.get(t.id) ?? 0)) : null, signupOpen: !!t.signup_open, membersOnly: !!t.members_only }))

  if (screens.length) {
    const i = turnIndex(screens.length, nowMs), sc = screens[i]
    const state = await loadLive(admin, sc.id, null)
    if (state) {
      if (sc.kind !== 'soon') return withTurn(tvBoard(state, nowMs), i, screens.length)
      const e = events.find(x => x.id === sc.id)
      const start = e?.startTime ?? '00:00'
      const open = e && e.signupOpen && !e.membersOnly && (e.spotsLeft === null || e.spotsLeft > 0)
      const spots = open ? (e!.spotsLeft === null ? 'Still taking entries' : `${e!.spotsLeft} ${e!.spotsLeft === 1 ? 'spot' : 'spots'} left`) : null
      const qr = open ? { svg: await qrSvg(`${origin}/tournaments/${sc.id}`, 90) } : null
      return withTurn(soonBoard(state, { startTime: start, minutesToGo: Math.max(0, toMinutes(start) - clock.minutes), spots, qr }), i, screens.length)
    }
  }

  // The club screen
  let show = cleanShow(null), settings: any = {}
  try {
    const [{ data: vs }, all] = await Promise.all([admin.from('venue_settings').select('tv_screen').eq('venue_slug', slug).maybeSingle(), loadVenueSettings(admin)])
    show = cleanShow(vs?.tv_screen); settings = all
  } catch { /* defaults */ }
  if (!Object.keys(settings).length) { try { settings = await loadVenueSettings(admin) } catch { /* default hours */ } }
  const day = dayHours(weekFor(settings, slug), clock.date)
  const base = { slug, name: venue.name, dateWords: dateWords(clock.date), minutes: clock.minutes }
  if (isNight(day, clock.minutes)) {
    const line = day && clock.minutes < toMinutes(day.open) ? `Opens at ${fmtClock(day.open)}` : 'See you tomorrow'
    return clubBoard({ ...base, show, events: [], free: [], champion: null, qr: null, flip: false, night: line })
  }

  let free: ClubScreen['free'] = []
  if (show.courts) {
    try {
      const { data: courts } = await admin.from('courts').select('id').eq('venue_slug', slug).eq('is_active', true)
      const ids = ((courts ?? []) as any[]).map(c => c.id)
      free = !day ? null : freeHours(ids, ids.length ? await readBusyDays(admin, ids, [clock.date]) : [], day, clock.minutes)
    } catch { free = [] }
  }

  let champion: ClubScreen['champion'] = null
  // The champion of whichever finished most recently (not the latest date: a tournament can be dated ahead)
  const last = [...done].filter(t => lastResult.has(t.id)).sort((x, y) => lastResult.get(y.id)! - lastResult.get(x.id)!)[0]
  if (last) {
    try {
      const st = await loadLive(admin, last.id, null)
      const top = st?.rows[0]
      if (top && top.points > 0) champion = { name: top.name, points: top.points, event: last.name, when: last.date === clock.date ? 'Today’s' : last.date >= addDaysStr(clock.date, -7) ? 'Last week’s' : 'Latest' }
    } catch { /* leave it off */ }
  }

  const q = smartQr(events, clock.date, slug)
  const qr = show.qr ? { svg: await qrSvg(`${origin}${q.path}`, 220), title: q.title, sub: q.sub, url: `${origin}${q.path}` } : null
  return clubBoard({
    ...base, show, free, champion, qr, flip: layoutFlip(nowMs), night: null,
    events: events.slice(0, 3).map(e => ({ id: e.id, name: e.name, when: whenWords(e.date, e.startTime, clock.date).toUpperCase(), spots: spotsWords(e) })),
  })
}
