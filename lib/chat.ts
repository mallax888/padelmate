// Game chat rules (no database here, so they can be unit tested). The server side is lib/chat-server.ts.

export const ALERT_GAP_MS = 10 * 60 * 1000 // at most one alert per game every 10 minutes
export const OPEN_DAYS_AFTER = 7 // the chat stays open a week after the game, for a rematch
export const MAX_LENGTH = 1000
export const QUICK_REPLIES = ['Running 5 late', "I'll bring balls", 'On my way'] as const
export const REMATCH_QUESTION = 'Same time next week?'

// A moved game's line, the day first: "Moved to Court 1, Sun, 3 Jan at 2:00 pm" reads "Moved to Sun 3 Jan at 2:00 pm, Court 1".
export const updateText = (body: string) => body.replace(/^Moved to (.+?), ([A-Z][a-z]{2}), (\d{1,2} [A-Z][a-z]{2,3}) at (.+)$/, 'Moved to $2 $3 at $4, $1')

const DAY = 24 * 3600 * 1000

// Where a game is up to: before it starts, on now, finished (chat still open), or closed (a week after, or cancelled).
export type Phase = 'before' | 'playing' | 'after' | 'closed'
export function phaseOf(startMs: number, endMs: number, nowMs: number, cancelled: boolean): Phase {
  if (cancelled) return 'closed'
  if (nowMs < startMs) return 'before'
  if (nowMs < endMs) return 'playing'
  if (nowMs < endMs + OPEN_DAYS_AFTER * DAY) return 'after'
  return 'closed'
}

// A message as typed: trimmed, no more than two blank lines in a row, and not too long. Null when there's nothing left.
export function cleanBody(text: unknown): string | null {
  if (typeof text !== 'string') return null
  const t = text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!t) return null
  return t.slice(0, MAX_LENGTH)
}

// Should this player get an alert for a new message? Not if they muted the game, have read it since, or were alerted
// in the last 10 minutes (the bell still counts every message).
export function shouldAlert(s: { muted?: boolean | null; last_read_at?: string | null; alerted_at?: string | null } | null | undefined, messageAtMs: number): boolean {
  if (s?.muted) return false
  const alerted = s?.alerted_at ? Date.parse(s.alerted_at) : null
  if (alerted !== null && messageAtMs - alerted < ALERT_GAP_MS) return false
  return true
}

// Someone not in an Open play game can read its chat and ask a question while there's a spot to fill and it hasn't
// started. Private games and full games stay just for the players.
export function guestCanAsk(open: { visibility?: string | null; status?: string | null; spots_total?: number | null; accepted?: number } | null, phase: Phase): boolean {
  if (!open || phase !== 'before') return false
  if (open.visibility !== 'public' || open.status !== 'open') return false
  return (open.spots_total ?? 4) - (open.accepted ?? 0) > 0
}

// The same court, the same time, a week later: the date and the time as the booking screen takes them.
export function nextWeek(date: string, startTime: string): { date: string; at: string } {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + 7))
  const iso = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`
  return { date: iso, at: startTime.slice(0, 5) }
}

// How many of the others have read up to a message.
export function seenBy(messageAtMs: number, others: { last_read_at?: string | null }[]): number {
  return others.filter(o => o.last_read_at && Date.parse(o.last_read_at) >= messageAtMs).length
}

// Two different players reporting a message hides it.
export const HIDE_AFTER_REPORTS = 2

// A rematch question's answers: everyone in the game said yes (and there's more than one of them).
export function everyoneIn(memberIds: string[], votes: { user_id: string; yes: boolean }[]): boolean {
  if (memberIds.length < 2) return false
  const yes = new Set(votes.filter(v => v.yes).map(v => v.user_id))
  return memberIds.every(id => yes.has(id))
}

// The bell line for new messages in a game: "Sam: Running 5 late…", kept short.
export function previewLine(name: string, body: string, max = 80): string {
  const one = body.replace(/\s+/g, ' ').trim()
  const line = `${name}: ${one}`
  return line.length > max ? line.slice(0, max - 1).trimEnd() + '…' : line
}

// A notification's type carries its game, so tapping it in the bell opens that chat.
export const chatType = (bookingId: string) => `chat:${bookingId}`
export const chatIdFromType = (type: string): string | null => (type.startsWith('chat:') ? type.slice(5) : null)

// Edit and delete (071): your own text messages, for 15 minutes after sending. A delete can be undone for 2 minutes.
export const EDIT_MINUTES = 15
export const UNDO_DELETE_MINUTES = 2
export const canChangeMessage = (m: { kind: string; mine: boolean; hidden: boolean; deleted: boolean; atMs: number }, phase: string, nowMs: number) =>
  m.kind === 'text' && m.mine && !m.hidden && !m.deleted && phase !== 'closed' && nowMs - m.atMs < EDIT_MINUTES * 60000

// When the last message came in, as short as it can be said: "Now", "5 min", "3 hrs", "Yesterday", "Fri", "3 Jan".
export function agoWord(atMs: number, nowMs: number, tz: string): string {
  const mins = Math.max(0, Math.floor((nowMs - atMs) / 60000))
  const day = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(ms)
  const apart = Math.round((Date.parse(day(nowMs)) - Date.parse(day(atMs))) / 86400000)
  if (apart <= 0) return mins < 1 ? 'Now' : mins < 60 ? `${mins} min` : mins < 120 ? '1 hr' : `${Math.floor(mins / 60)} hrs`
  if (apart === 1) return 'Yesterday'
  const [wd, d, m] = [{ weekday: 'short' }, { day: 'numeric' }, { month: 'short' }].map(o => new Intl.DateTimeFormat('en-NZ', { timeZone: tz, ...(o as Intl.DateTimeFormatOptions) }).format(atMs))
  return apart < 7 ? wd : `${d} ${m}`
}
// "Ben", "Ben and Cara", "Ben, Cara and Dan".
export const namesInLine = (names: string[]): string => names.length < 2 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
