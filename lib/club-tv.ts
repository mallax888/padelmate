// The club TV address (/tv/<club>): one screen a club leaves on all day. It shows the club screen between tournaments,
// switches to a tournament by itself (30 minutes before it starts, live while it's played, the champion screen for
// 20 minutes after), takes turns when two run at once, and dims after closing. Pure rules; the server passes the facts.
import { toMinutes, type DayHours } from '@/lib/venue-hours'

export const SOON_MINUTES = 30
export const CHAMPION_MINUTES = 20
export const TURN_MS = 15000

// What the club screen shows between tournaments. Everything is on unless the club switched it off.
export type TvShow = { events: boolean; courts: boolean; qr: boolean }
export const DEFAULT_SHOW: TvShow = { events: true, courts: true, qr: true }
export function cleanShow(raw: unknown): TvShow {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return { events: r.events !== false, courts: r.courts !== false, qr: r.qr !== false }
}

export type TvTournament = {
  id: string; name: string; status: string; date: string; startTime: string | null // 'HH:MM'
  lastResultMs: number | null // when its last match was confirmed
}
export type Screen = { kind: 'live' | 'soon' | 'champion'; id: string }

// Which tournaments the TV should show right now, in turn order: live ones first, then a champion screen still up,
// then any starting soon. Empty: the club screen.
export function screensNow(ts: TvTournament[], today: string, nowMinutes: number, nowMs: number): Screen[] {
  const live = ts.filter(t => t.status === 'in_progress').map(t => ({ kind: 'live' as const, id: t.id }))
  const champ = ts.filter(t => t.status === 'completed' && t.lastResultMs != null && nowMs - t.lastResultMs >= 0 && nowMs - t.lastResultMs < CHAMPION_MINUTES * 60000)
    .map(t => ({ kind: 'champion' as const, id: t.id }))
  // Starting soon: a tournament set for today, from 30 minutes before its start time until it's started (or two hours
  // past the time, if nobody ever starts it).
  const soon = ts.filter(t => t.status === 'draft' && t.date === today && t.startTime && (() => {
    const start = toMinutes(t.startTime!)
    return nowMinutes >= start - SOON_MINUTES && nowMinutes <= start + 120
  })()).map(t => ({ kind: 'soon' as const, id: t.id }))
  return [...live, ...champ, ...soon]
}

// When more than one is on, each gets 15 seconds.
export const turnIndex = (n: number, nowMs: number) => (n <= 1 ? 0 : Math.floor(nowMs / TURN_MS) % n)

// Free courts for the next few whole hours today: [{ time: '19:00', free: 2 }]. Hours with nothing free are left out.
export type Busy = { court_id: string; start_time: string; duration_minutes: number }
export function freeHours(courtIds: string[], busy: Busy[], day: DayHours, nowMinutes: number, limit = 5): { time: string; free: number }[] {
  if (!day || !courtIds.length) return []
  const open = toMinutes(day.open), close = toMinutes(day.close)
  const out: { time: string; free: number }[] = []
  for (let s = Math.ceil(Math.max(open, nowMinutes) / 60) * 60; s + 60 <= close && out.length < limit; s += 60) {
    const free = courtIds.filter(id => !busy.some(b => {
      if (b.court_id !== id) return false
      const a = toMinutes(String(b.start_time).slice(0, 5)), z = a + (b.duration_minutes || 60)
      return s < z && s + 60 > a
    })).length
    if (free > 0) out.push({ time: `${String(Math.floor(s / 60)).padStart(2, '0')}:00`, free })
  }
  return out
}

// After closing (or a day the club is closed) the screen dims to the clock and logo.
export function isNight(day: DayHours, nowMinutes: number): boolean {
  if (!day) return true
  return nowMinutes < toMinutes(day.open) - 30 || nowMinutes >= toMinutes(day.close) + 15
}

// Coming-up events and the QR code. The QR opens tonight's event if it's taking entries and has room (and isn't
// members only); otherwise court booking.
export type TvEvent = { id: string; name: string; date: string; startTime: string | null; spotsLeft: number | null; signupOpen: boolean; membersOnly: boolean }
export function smartQr(events: TvEvent[], today: string, slug: string): { path: string; title: string; sub: string } {
  const tonight = events.find(e => e.date === today && e.signupOpen && !e.membersOnly && (e.spotsLeft === null || e.spotsLeft > 0))
  if (tonight) return { path: `/tournaments/${tonight.id}`, title: `Join ${tonight.name}`, sub: tonight.spotsLeft === null ? 'Taking entries now' : `${tonight.spotsLeft} ${tonight.spotsLeft === 1 ? 'spot' : 'spots'} left` }
  return { path: `/c/${slug}`, title: 'Book a court', sub: 'See free times and book in seconds' }
}
export const spotsWords = (e: TvEvent): { text: string; tone: 'hot' | 'open' | 'full' | 'members' } =>
  e.membersOnly && e.signupOpen ? { text: 'Members', tone: 'members' }
  : !e.signupOpen ? { text: 'Entries closed', tone: 'full' }
  : e.spotsLeft === null ? { text: 'Taking entries', tone: 'open' }
  : e.spotsLeft <= 0 ? { text: 'Full', tone: 'full' }
  : { text: `${e.spotsLeft} ${e.spotsLeft === 1 ? 'spot' : 'spots'} left`, tone: e.spotsLeft <= 4 ? 'hot' : 'open' }

// Every few minutes the club screen swaps its two sides, so nothing sits in one place all day.
export const layoutFlip = (nowMs: number) => Math.floor(nowMs / 240000) % 2 === 1
