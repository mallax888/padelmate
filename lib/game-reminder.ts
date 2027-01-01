// The 2-hour reminder's rules and words (pure).

// On time: 1h45 to 2h15 before the game. If the clock was late, a game that missed its slot is still reminded up to
// half an hour before it starts, but never one booked after that slot had passed: they have only just booked it.
export const ON_TIME = { from: 105, to: 135 }
export const LATEST_MIN = 30

export function reminderDue(o: { startMs: number; createdMs: number | null; nowMs: number }): 'on-time' | 'late' | null {
  const mins = (o.startMs - o.nowMs) / 60_000
  if (mins > ON_TIME.to || mins < LATEST_MIN) return null
  if (mins >= ON_TIME.from) return 'on-time'
  return o.createdMs !== null && o.createdMs < o.startMs - ON_TIME.from * 60_000 ? 'late' : null
}

const list = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

// "Court 1 at 7:00 pm with Ben and Cara. See you there!" Someone who still owes their share is told that instead.
export function reminderPush(o: { late: boolean; court: string; time: string; others: string[]; owes: string | null }): { title: string; body: string } {
  return {
    title: o.late ? `Court time at ${o.time}` : 'Court time in 2 hours',
    body: `${o.court} at ${o.time}${o.others.length ? ` with ${list(o.others)}` : ''}. ${o.owes ? `Your ${o.owes} share is still to pay.` : 'See you there!'}`,
  }
}

// "2 hours", "35 minutes": how long the clock was quiet.
export function gapWords(mins: number): string {
  const h = Math.round(mins / 60), d = Math.round(mins / 1440)
  return mins < 90 ? `${mins} minutes` : h < 48 ? `${h} hours` : `${d} days`
}

// The Launch checklist's line. lastMs null = the database clock isn't set up yet.
export function clockState(lastMs: number | null, nowMs: number): { state: 'on' | 'warn'; detail: string } {
  if (lastMs === null) return { state: 'warn', detail: 'Reminders can be hours late: run database update 088.' }
  const mins = Math.max(0, Math.floor((nowMs - lastMs) / 60_000))
  return mins <= 30 ? { state: 'on', detail: `On time. Last ran ${mins < 1 ? 'just now' : `${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`}.` }
    : { state: 'warn', detail: `Running late. Last ran ${gapWords(mins)} ago.` }
}
