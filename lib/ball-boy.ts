// Ball Boy: one place where players, staff and investors can tell the club anything, and see what happens to it.
// The rules only (pure, client-safe). The server half is lib/ball-boy-server.ts; the tables are 084_ball_boy.sql.
export type Kind = 'fix' | 'money' | 'lost' | 'idea' | 'player' | 'else'
export type Status = 'new' | 'seen' | 'on_it' | 'sorted'
export type Scope = 'club' | 'padeltech'
export type Option = { id: string; label: string }

export const KINDS: { id: Kind; label: string }[] = [
  { id: 'fix', label: 'Something’s broken' }, { id: 'money', label: 'My booking or money' }, { id: 'lost', label: 'Lost or found' },
  { id: 'idea', label: 'I’ve got an idea' }, { id: 'player', label: 'About another player' }, { id: 'else', label: 'Something else' },
]
export const kindLabel = (k: Kind): string => KINDS.find(x => x.id === k)!.label

// The taps for each kind. An idea, another player and something else are just words.
export const WHATS: Partial<Record<Kind, Option[]>> = {
  fix: [{ id: 'net', label: 'Net' }, { id: 'glass', label: 'Glass' }, { id: 'lights', label: 'Lights' }, { id: 'floor', label: 'Floor' }, { id: 'door', label: 'Door' }, { id: 'other', label: 'Something else' }],
  money: [{ id: 'charged', label: 'Charged wrong' }, { id: 'refund', label: 'Refund' }, { id: 'change', label: 'Change a game' }, { id: 'other', label: 'Something else' }],
  lost: [{ id: 'lost', label: 'I lost something' }, { id: 'found', label: 'I found something' }],
}
export const NOTE_MAX = 600
export const PHOTO_MAX = 700_000 // characters of base64, about 500 KB

// Players see what the club is doing in these words; the club's own list says the same.
export const STATUS_LABEL: Record<Status, string> = { new: 'New', seen: 'Seen', on_it: 'On it', sorted: 'Sorted' }
export const DOT: Record<Status, string> = { new: 'var(--text-subtle)', seen: '#5b9bff', on_it: '#a3c614', sorted: '#22b06c' }

export type TellInput = { kind: Kind; what: string | null; courtId: string | null; bookingId: string | null; body: string; urgent: boolean; toPadelTech: boolean }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
export const cleanNote = (v: unknown): string => String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, NOTE_MAX)

// What still has to be filled in, in the order it is asked. null = ready to send.
export function missing(i: TellInput): string | null {
  const whats = WHATS[i.kind]
  if (whats && !whats.some(w => w.id === i.what)) return i.kind === 'lost' ? 'Pick lost or found' : 'Pick what it is'
  const needsWords = i.kind === 'fix' ? i.what === 'other' || !i.courtId : true
  if (needsWords && i.body.length < 3) return i.kind === 'lost' ? 'Say what it is' : 'Write a few words'
  return null
}
export function checkTell(raw: any): { value: TellInput } | { error: string } {
  const kind = KINDS.find(k => k.id === raw?.kind)?.id
  if (!kind) return { error: 'Pick what it’s about.' }
  const v: TellInput = {
    kind, what: WHATS[kind]?.find(w => w.id === raw.what)?.id ?? null, body: cleanNote(raw.body), courtId: kind === 'fix' && isId(raw.courtId) ? raw.courtId : null,
    bookingId: kind === 'money' && isId(raw.bookingId) ? raw.bookingId : null, urgent: kind === 'fix' && raw.urgent === true, toPadelTech: kind === 'else' && raw.toPadelTech === true,
  }
  const m = missing(v)
  return m ? { error: `${m}.` } : { value: v }
}

// A JPEG made on the phone, as base64 without its "data:" start. Anything else is refused.
export function checkPhoto(raw: unknown): string | null {
  const s = String(raw ?? '').replace(/^data:image\/jpeg;base64,/, '')
  return s.startsWith('/9j/') && s.length <= PHOTO_MAX && /^[A-Za-z0-9+/]+={0,2}$/.test(s) ? s : null
}

const snip = (s: string, n: number) => { const one = s.replace(/\s+/g, ' ').trim(); return one.length <= n ? one : `${one.slice(0, n - 1).replace(/\s+\S*$/, '')}…` }
// The line on the club's list. Another player is never named or quoted in it, so it says nothing over someone's shoulder.
export function titleFor(v: TellInput, court: string | null): string {
  const what = WHATS[v.kind]?.find(w => w.id === v.what)?.label
  switch (v.kind) {
    case 'fix': return v.what === 'other' ? snip(court ? `${court}: ${v.body}` : v.body, 80) : `${what}, ${court ?? 'not on a court'}`
    case 'money': return v.what === 'other' ? 'A booking or money question' : what!
    case 'lost': return snip(`${v.what === 'found' ? 'Found' : 'Lost'}: ${v.body}`, 60)
    case 'player': return 'About another player'
    default: return snip(v.body, 60)
  }
}

// Who hears. Only the investors see "about another player" and get the ideas; the whole team gets the rest.
export const ownersOnly = (k: Kind): boolean => k === 'player' || k === 'idea'
export const seesJob = (role: string, k: Kind): boolean => role === 'admin' || (role === 'staff' && !ownersOnly(k))
// Phones only buzz when it's worth it: at any hour if people can't play, otherwise 7 am to 9 pm at the club, and never
// for an idea (it waits on the list). The bell in the app always has it.
export const buzzes = (k: Kind, urgent: boolean, hour: number): boolean => urgent || (k !== 'idea' && hour >= 7 && hour < 21)

// The club's list: people can't play first, then new, then the rest, the one waiting longest on top.
export type Line = { status: Status; urgent: boolean; createdAt: string }
const rank = (l: Line) => (l.status === 'sorted' ? 9 : l.urgent ? (l.status === 'on_it' ? 1 : 0) : l.status === 'on_it' ? 3 : 2)
export const sortLines = <T extends Line>(lines: T[]): T[] => [...lines].sort((a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt))
export const isNow = (l: Line): boolean => l.urgent && l.status !== 'sorted'

// "2 other people told us too." for the person who told us; "3 people told us" on the club's list.
export const othersText = (tellers: number): string | null => (tellers <= 1 ? null : tellers === 2 ? 'Someone else told us about this too.' : `${tellers - 1} others told us about this too.`)

// "Sat 6:12 pm", in the club's own time.
export const whenText = (iso: string, tz: string): string => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-NZ', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(iso)).map(x => [x.type, x.value]))
  const old = Date.now() - Date.parse(iso) > 6 * 86400000
  return `${old ? `${p.day} ${p.month}` : p.weekday} ${p.hour}:${p.minute} ${String(p.dayPeriod).toLowerCase().replace(/\./g, '')}`
}
