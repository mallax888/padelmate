// A place a booking can sit: a day, a start time and a court. (On its own so screens can use it without the server code.)
export type Spot = { date: string; start: string; courtId: string }
export const sameSpot = (a: Spot, b: Spot) => a.date === b.date && a.start === b.start && a.courtId === b.courtId
// How long the club has to undo a move before the players are told. The server waits a good bit longer than the screen offers
// it, so an undo tapped at the last moment on a slow connection still gets there first.
export const UNDO_MS = 5500
export const TELL_AFTER_MS = 10000
