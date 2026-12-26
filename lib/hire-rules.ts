// Racket and ball hire (pure, client-safe). A club sets a price for rackets and/or a tube of balls and how many rackets
// it has; after booking, a player adds gear up to an hour before the game and pays for it; the desk hands it out.

export type HireSettings = { enabled: boolean; racketPrice: number | null; racketStock: number; ballsPrice: number | null }
export const NO_HIRE: HireSettings = { enabled: false, racketPrice: null, racketStock: 0, ballsPrice: null }
export const HIRE_CUTOFF_MINUTES = 60
export const MAX_RACKETS = 4
export const MAX_BALLS = 3

export type HireOrder = { rackets: number; balls: number }

const r2 = (n: number) => Math.round(n * 100) / 100
const pos = (v: unknown): number | null => { const n = Number(v); return Number.isFinite(n) && n > 0 ? r2(n) : null }

export function settingsFromRow(row: any): HireSettings {
  if (!row) return NO_HIRE
  return { enabled: !!row.enabled, racketPrice: pos(row.racket_price), racketStock: Math.max(0, Math.floor(Number(row.racket_stock) || 0)), ballsPrice: pos(row.balls_price) }
}

// Something a player can actually add: switched on, and at least one thing with a price (rackets need some in stock).
export const rentsRackets = (s: HireSettings) => s.enabled && s.racketPrice != null && s.racketStock > 0
export const rentsBalls = (s: HireSettings) => s.enabled && s.ballsPrice != null
export const hireOffered = (s: HireSettings) => rentsRackets(s) || rentsBalls(s)

export const hireTotal = (s: HireSettings, o: HireOrder) => r2((s.racketPrice ?? 0) * o.rackets + (s.ballsPrice ?? 0) * o.balls)

// Gear can be added until an hour before the game starts.
export const canAddHire = (startMs: number, nowMs: number) => nowMs <= startMs - HIRE_CUTOFF_MINUTES * 60_000

// Rackets left for a game: the club's stock less rackets already taken by games that overlap it.
export const racketsLeft = (stock: number, takenAtThatTime: number) => Math.max(0, stock - takenAtThatTime)

export type HireCheck = { ok: true; order: HireOrder; amount: number } | { ok: false; error: string }
export function checkOrder(s: HireSettings, raw: { rackets?: unknown; balls?: unknown }, left: number): HireCheck {
  const rackets = Math.floor(Number(raw.rackets) || 0), balls = Math.floor(Number(raw.balls) || 0)
  if (rackets < 0 || balls < 0 || rackets > MAX_RACKETS || balls > MAX_BALLS) return { ok: false, error: `Up to ${MAX_RACKETS} rackets and ${MAX_BALLS} tubes of balls.` }
  if (rackets + balls === 0) return { ok: false, error: 'Add a racket or some balls first.' }
  if (!hireOffered(s)) return { ok: false, error: 'This club isn’t hiring out gear right now.' }
  if (rackets > 0 && !rentsRackets(s)) return { ok: false, error: 'This club doesn’t hire out rackets.' }
  if (balls > 0 && !rentsBalls(s)) return { ok: false, error: 'This club doesn’t sell balls through the app.' }
  if (rackets > left) return { ok: false, error: left === 0 ? 'All the hire rackets are taken for that time.' : `Only ${left} hire ${left === 1 ? 'racket is' : 'rackets are'} left for that time.` }
  const order = { rackets, balls }
  return { ok: true, order, amount: hireTotal(s, order) }
}

const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`
// "2 rackets, 1 tube of balls"
export function gearLine(o: HireOrder): string {
  return [o.rackets > 0 && n(o.rackets, 'racket', 'rackets'), o.balls > 0 && n(o.balls, 'tube of balls', 'tubes of balls')].filter(Boolean).join(', ')
}
export const addOrders = (list: HireOrder[]): HireOrder => list.reduce((t, o) => ({ rackets: t.rackets + o.rackets, balls: t.balls + o.balls }), { rackets: 0, balls: 0 })

// Club settings: what an owner or manager typed. Prices are dollars; empty means "not offered".
export type SettingsCheck = { ok: true; value: HireSettings } | { ok: false; error: string }
export function checkSettings(raw: any): SettingsCheck {
  const price = (v: unknown): number | null | 'bad' => {
    if (v === null || v === undefined || v === '') return null
    const x = Number(v)
    return Number.isFinite(x) && x > 0 && x <= 200 ? r2(x) : 'bad'
  }
  const racketPrice = price(raw?.racketPrice), ballsPrice = price(raw?.ballsPrice)
  if (racketPrice === 'bad' || ballsPrice === 'bad') return { ok: false, error: 'Prices are dollars, above 0 (up to $200).' }
  const stock = Math.floor(Number(raw?.racketStock ?? 0))
  if (!Number.isFinite(stock) || stock < 0 || stock > 200) return { ok: false, error: 'Rackets is a number from 0 to 200.' }
  const enabled = raw?.enabled === true
  if (enabled && racketPrice == null && ballsPrice == null) return { ok: false, error: 'Set a price for rackets or balls first.' }
  if (enabled && racketPrice != null && stock === 0 && ballsPrice == null) return { ok: false, error: 'Say how many rackets you have.' }
  return { ok: true, value: { enabled, racketPrice, racketStock: stock, ballsPrice } }
}

// What the club settings tile says.
export function settingsSummary(s: HireSettings, money: (n: number) => string): { value: string; sub: string } {
  if (!s.enabled) return { value: 'Off', sub: 'Rackets and balls to hire' }
  const bits = [rentsRackets(s) && `Rackets ${money(s.racketPrice!)}`, rentsBalls(s) && `Balls ${money(s.ballsPrice!)}`].filter(Boolean)
  return { value: 'On', sub: bits.join(' · ') || 'Set your prices' }
}

// The desk: a paid hire is "to hand out" until handed out, then "out" until the rackets are back (balls are kept).
export type DeskState = 'todo' | 'out' | 'done'
export function deskState(h: { rackets: number; handed_out_at?: string | null; returned_at?: string | null }): DeskState {
  if (!h.handed_out_at) return 'todo'
  if (h.rackets > 0 && !h.returned_at) return 'out'
  return 'done'
}

// What My bookings needs for one game: what can be added now (null: nothing, or too late), and what you've got.
export type HireView = {
  offer: { racketPrice: number | null; ballsPrice: number | null; racketsLeft: number; currency: string } | null
  got: HireOrder
}
