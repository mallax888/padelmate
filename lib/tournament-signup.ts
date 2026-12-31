// Tournament sign-ups (pure, client-safe): spots, the waiting list, refunds and what a player sees.

export const PAY_HOLD_MINUTES = 30      // a spot is held this long while someone pays
export const OFFER_HOURS = 2            // a waiting-list spot is held this long for the person offered it
export type EntryStatus = 'paying' | 'paid' | 'waiting' | 'offered' | 'left' | 'removed' | 'refunded' | 'lapsed'
export type Entry = { id: string; user_id: string; status: EntryStatus; created_at: string; offered_until?: string | null }
export type SignupSettings = {
  signupOpen: boolean; entryCents: number; maxPlayers: number | null; closesAt: string | null
  refundHours: number; membersOnly: boolean; waitlist: boolean; prizes: string | null
}

const ms = (iso: string) => Date.parse(iso)
// An entry that is holding a spot right now.
export function holdsSpot(e: Entry, nowMs: number): boolean {
  if (e.status === 'paid') return true
  if (e.status === 'paying') return nowMs - ms(e.created_at) < PAY_HOLD_MINUTES * 60000
  if (e.status === 'offered') return !!e.offered_until && ms(e.offered_until) > nowMs
  return false
}

// Spots taken: everyone on the roster (paid entries and anyone the desk added) plus spots held while paying/offered.
export function spotsTaken(rosterCount: number, entries: Entry[], nowMs: number): number {
  return rosterCount + entries.filter(e => (e.status === 'paying' || e.status === 'offered') && holdsSpot(e, nowMs)).length
}
// Many people joining in the same moment: spots go in the order they joined. Everyone counts the people ahead of them (on
// the list already, holding an offered spot, or joined before them), so the last spots are filled and never sold twice.
export function gotASpot(max: number | null, me: Entry, rosterIds: (string | null)[], entries: Entry[], nowMs: number): boolean {
  if (max == null || rosterIds.includes(me.user_id)) return true
  const before = (e: Entry) => ms(e.created_at) < ms(me.created_at) || (ms(e.created_at) === ms(me.created_at) && e.created_at + e.id < me.created_at + me.id)
  // 'paid' but not on the list yet: a free place being filled in right now.
  const joining = (e: Entry) => e.status === 'paid' ? nowMs - ms(e.created_at) < 60000 : holdsSpot(e, nowMs)
  const ahead = entries.filter(e => e.id !== me.id && !rosterIds.includes(e.user_id) && joining(e) && (e.status === 'offered' || before(e))).length
  return rosterIds.length + ahead < max
}
export const spotsLeft = (max: number | null, taken: number): number | null => (max == null ? null : Math.max(0, max - taken))

// The waiting list in order (oldest first).
export const waitingList = (entries: Entry[]): Entry[] => entries.filter(e => e.status === 'waiting').sort((a, b) => ms(a.created_at) - ms(b.created_at))
export function waitPosition(entries: Entry[], userId: string): number | null {
  const i = waitingList(entries).findIndex(e => e.user_id === userId)
  return i < 0 ? null : i + 1
}

// Can sign-ups be used right now?
export function signupState(s: SignupSettings, status: string, nowMs: number): 'open' | 'closed' | 'off' {
  if (!s.signupOpen) return 'off'
  if (status !== 'draft') return 'closed'
  if (s.closesAt && ms(s.closesAt) <= nowMs) return 'closed'
  return 'open'
}

// The moment play starts (club local date + time, given as a UTC instant by the caller), and the refund cut-off.
export const refundUntil = (startMs: number, refundHours: number): number => startMs - refundHours * 3600000
export const fullRefund = (startMs: number, refundHours: number, nowMs: number): boolean => nowMs < refundUntil(startMs, refundHours)

// When an offered spot runs out: two hours, but never after sign-ups close or play starts.
export function offerEnds(nowMs: number, closesMs: number | null, startMs: number | null): number {
  const caps = [nowMs + OFFER_HOURS * 3600000, closesMs ?? Infinity, startMs ?? Infinity]
  return Math.min(...caps)
}

// The settings a form sent, checked and tidied.
export function validSignup(raw: any): { value: SignupSettings } | { error: string } {
  const r = raw && typeof raw === 'object' ? raw : {}
  const entry = Math.round(Number(r.entryDollars ?? (r.entryCents != null ? r.entryCents / 100 : 0)) * 100)
  if (!Number.isFinite(entry) || entry < 0 || entry > 100000) return { error: 'Enter an entry fee between $0 and $1,000.' }
  const max = r.maxPlayers == null || r.maxPlayers === '' ? null : Math.round(Number(r.maxPlayers))
  if (max != null && (!Number.isFinite(max) || max < 4 || max > 200)) return { error: 'Spots must be between 4 and 200.' }
  const refund = Math.round(Number(r.refundHours ?? 24))
  if (!Number.isFinite(refund) || refund < 0 || refund > 336) return { error: 'Choose when full refunds stop.' }
  const closes = r.closesAt ? String(r.closesAt) : null
  if (closes && !Number.isFinite(Date.parse(closes))) return { error: 'Pick when sign-ups close.' }
  const prizes = r.prizes ? String(r.prizes).trim().slice(0, 120) : null
  return { value: { signupOpen: r.signupOpen !== false, entryCents: entry, maxPlayers: max, closesAt: closes, refundHours: refund, membersOnly: r.membersOnly === true, waitlist: r.waitlist !== false, prizes: prizes || null } }
}

export const REFUND_CHOICES = [0, 12, 24, 48, 72]
export const refundWord = (h: number): string => (h === 0 ? 'Until play starts' : h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'} before` : `${h} h before`)

// The sign-up form (New tournament and the tournament page). Plain data, so the server can build it too.
export type SignupForm = { signupOpen: boolean; entryDollars: string; maxPlayers: string; startTime: string; closesAt: string; refundHours: number; membersOnly: boolean; waitlist: boolean; prizes: string }
export const DEFAULT_SIGNUP: SignupForm = { signupOpen: false, entryDollars: '25', maxPlayers: '', startTime: '18:00', closesAt: '', refundHours: 24, membersOnly: false, waitlist: true, prizes: '' }
// What the server expects (closesAt as an instant).
export const signupPayload = (f: SignupForm) => ({ ...f, closesAt: f.closesAt ? new Date(f.closesAt).toISOString() : null, maxPlayers: f.maxPlayers || null })
