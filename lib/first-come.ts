// First come, first serve (pure, client-safe). An open spot is taken by paying, not by tapping the link. While someone
// pays, the spot is held for them for HOLD_MINUTES; after that it is free again for whoever pays next.
export const FIRST_COME_NAME = 'First come, first serve'
export const HOLD_MINUTES = 10

export type SeatRow = { id: string; user_id: string | null; status: string; invite_token?: string | null; held_by?: string | null; held_until?: string | null; amount_nzd?: number | string }

// An open spot: on the game, nobody on it yet, not cancelled, and (for a paid seat) not paid.
export const isOpenSeat = (s: SeatRow) => !s.user_id && !!s.invite_token && s.status === 'pending'
// Held right now by someone else (a hold that has run out doesn't count).
export const heldByOther = (s: SeatRow, userId: string | null, nowMs: number) =>
  !!s.held_by && s.held_by !== userId && !!s.held_until && Date.parse(s.held_until) > nowMs
// Free for this person to pay for now.
export const seatFreeFor = (s: SeatRow, userId: string | null, nowMs: number) => isOpenSeat(s) && !heldByOther(s, userId, nowMs)

export type SpotSummary = { total: number; filled: number; open: number; held: number }
// "2 of 3 filled": the game's link spots (open, held or taken), counting a free seat on a paid court as a spot too.
export function spotSummary(rows: SeatRow[], userId: string | null, nowMs: number): SpotSummary {
  const spots = rows.filter(r => r.status !== 'cancelled')
  const open = spots.filter(r => seatFreeFor(r, userId, nowMs)).length
  const held = spots.filter(r => isOpenSeat(r) && heldByOther(r, userId, nowMs)).length
  const filled = spots.filter(r => !!r.user_id).length
  return { total: spots.length, filled, open, held }
}

export const spotsLeftLine = (n: number) => (n === 1 ? '1 spot left' : `${n} spots left`)
export const holdUntil = (nowMs: number) => new Date(nowMs + HOLD_MINUTES * 60_000).toISOString()
