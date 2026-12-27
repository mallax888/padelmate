// PadelTech's own numbers, for the platform admin and investors: what PadelTech earned (its fee on every card payment),
// how much money went through the app, clubs, players, games, whether players come back, and each club's share.
// Pure: the page, the CSV and the tests all use it. Money is in cents; months are in New Zealand time.

export type PlatformPeriod = 'month' | 'last' | '12m'
export type PPayment = { venueSlug: string; createdAt: string; paidCents: number; feeCents: number }
export type PGame = { venueSlug: string; date: string; players: string[] } // date YYYY-MM-DD at the club; players: user ids
export type PClubState = 'off' | 'soon' | 'live'
export type PClub = { slug: string; name: string; state: PClubState }

export type PlatformClubRow = { slug: string; name: string; state: PClubState; paidCents: number; feeCents: number; players: number; games: number }
export type PlatformNumbers = {
  period: PlatformPeriod
  label: string // "December 2026", "the last 12 months"
  compareLabel: string | null // "November", null for 12 months
  earnedCents: number; earnedPrev: number | null
  paidCents: number; paidPrev: number | null
  payments: number
  avgPaymentCents: number | null
  yearlyCents: number | null // on-track-for-a-year figure (null for 12 months: the number already is a year)
  clubs: { live: number; soon: number }
  players: number; playersPrev: number | null
  games: number; gamesPrev: number | null
  comeBackPct: number | null // of the players in the period before, the share who played again in this one
  series: { month: string; label: string; earnedCents: number }[] // last 6 months, oldest first
  byClub: PlatformClubRow[]
}

const TZ = 'Pacific/Auckland'
const todayNz = (nowMs: number) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(nowMs))
export function addMonths(month: string, n: number): string {
  const d = new Date(`${month}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7)
}
const monthName = (m: string, long = true) => new Intl.DateTimeFormat('en-NZ', { month: long ? 'long' : 'short', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`))
const daysIn = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate()
export const changePct = (now: number, before: number | null): number | null => before === null || before <= 0 ? null : Math.round(((now - before) / before) * 100)

// The months a period covers, and the months it is compared with.
export function monthsFor(period: PlatformPeriod, nowMs: number): { months: string[]; prev: string[] | null } {
  const cur = todayNz(nowMs).slice(0, 7)
  if (period === 'month') return { months: [cur], prev: [addMonths(cur, -1)] }
  if (period === 'last') return { months: [addMonths(cur, -1)], prev: [addMonths(cur, -2)] }
  return { months: Array.from({ length: 12 }, (_, i) => addMonths(cur, i - 11)), prev: null }
}

export function platformNumbers(input: { payments: PPayment[]; games: PGame[]; clubs: PClub[] }, period: PlatformPeriod, nowMs: number): PlatformNumbers {
  const { months, prev } = monthsFor(period, nowMs)
  const inSet = (set: string[] | null) => (m: string) => !!set && set.includes(m)
  // This month so far is compared with the same days of last month, not all of it.
  const cutDay = period === 'month' ? Number(todayNz(nowMs).slice(8, 10)) : 31
  const isNow = inSet(months), isPrev = (m: string, day = 1) => inSet(prev)(m) && day <= cutDay
  const dayOf = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso))
  const pays = input.payments.map(p => { const d = dayOf(p.createdAt); return { ...p, m: d.slice(0, 7), day: Number(d.slice(8, 10)) } })
  const sum = (ps: typeof pays, f: (p: PPayment) => number) => ps.reduce((t, p) => t + (Number(f(p)) || 0), 0)
  const nowPays = pays.filter(p => isNow(p.m)), prevPays = prev ? pays.filter(p => isPrev(p.m, p.day)) : null
  const earnedCents = sum(nowPays, p => p.feeCents), paidCents = sum(nowPays, p => p.paidCents)

  const gamesNow = input.games.filter(g => isNow(g.date.slice(0, 7))), gamesPrev = prev ? input.games.filter(g => isPrev(g.date.slice(0, 7), Number(g.date.slice(8, 10)))) : null
  const who = (gs: PGame[]) => new Set(gs.flatMap(g => g.players.filter(Boolean)))
  const playersNow = who(gamesNow)
  // Come back: for a month, last month's players who played again this month; for 12 months, players from the first
  // six months who played again in the last six.
  let comeBackPct: number | null = null
  const cohort = period === '12m' ? who(input.games.filter(g => months.slice(0, 6).includes(g.date.slice(0, 7)))) : prev ? who(input.games.filter(g => prev.includes(g.date.slice(0, 7)))) : null
  const later = period === '12m' ? who(input.games.filter(g => months.slice(6).includes(g.date.slice(0, 7)))) : playersNow
  if (cohort && cohort.size > 0) comeBackPct = Math.round((Array.from(cohort).filter(u => later.has(u)).length / cohort.size) * 100)

  // On track for a year: this month so far stretched to the whole month, or last month, times twelve.
  let yearlyCents: number | null = null
  if (period === 'last') yearlyCents = earnedCents * 12
  if (period === 'month') {
    const day = Number(todayNz(nowMs).slice(8, 10)), m = months[0]
    yearlyCents = day > 0 ? Math.round((earnedCents / day) * daysIn(m) * 12) : null
  }

  const cur = todayNz(nowMs).slice(0, 7)
  const series = Array.from({ length: 6 }, (_, i) => addMonths(cur, i - 5)).map(m => ({ month: m, label: monthName(m, false), earnedCents: sum(pays.filter(p => p.m === m), p => p.feeCents) }))

  const byClub: PlatformClubRow[] = input.clubs.map(c => {
    const ps = nowPays.filter(p => p.venueSlug === c.slug), gs = gamesNow.filter(g => g.venueSlug === c.slug)
    return { slug: c.slug, name: c.name, state: c.state, paidCents: sum(ps, p => p.paidCents), feeCents: sum(ps, p => p.feeCents), players: who(gs).size, games: gs.length }
  }).filter(r => r.state !== 'off' || r.paidCents > 0 || r.games > 0)
    .sort((a, b) => b.paidCents - a.paidCents || b.games - a.games || a.name.localeCompare(b.name))

  return {
    period,
    label: period === '12m' ? 'the last 12 months' : `${monthName(months[0])} ${months[0].slice(0, 4)}`,
    compareLabel: prev ? monthName(prev[0]) : null,
    earnedCents, earnedPrev: prevPays ? sum(prevPays, p => p.feeCents) : null,
    paidCents, paidPrev: prevPays ? sum(prevPays, p => p.paidCents) : null,
    payments: nowPays.length,
    avgPaymentCents: nowPays.length > 0 ? Math.round(paidCents / nowPays.length) : null,
    yearlyCents,
    clubs: { live: input.clubs.filter(c => c.state === 'live').length, soon: input.clubs.filter(c => c.state === 'soon').length },
    players: playersNow.size, playersPrev: gamesPrev ? who(gamesPrev).size : null,
    games: gamesNow.length, gamesPrev: gamesPrev ? gamesPrev.length : null,
    comeBackPct, series, byClub,
  }
}

const dollars = (c: number) => (c / 100).toFixed(2)
// For investors: the headline numbers, then one row per club.
export function platformCsv(n: PlatformNumbers): string {
  const esc = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
  const rows: string[][] = [
    ['PadelTech numbers', n.label],
    ['PadelTech earned', dollars(n.earnedCents)],
    ['Money through the app', dollars(n.paidCents)],
    ['Card payments', String(n.payments)],
    ['Average payment', n.avgPaymentCents === null ? '' : dollars(n.avgPaymentCents)],
    ['On track for a year', n.yearlyCents === null ? '' : dollars(n.yearlyCents)],
    ['Clubs live', String(n.clubs.live)], ['Clubs coming soon', String(n.clubs.soon)],
    ['Active players', String(n.players)], ['Games played', String(n.games)],
    ['Players who came back (%)', n.comeBackPct === null ? '' : String(n.comeBackPct)],
    [],
    ['Club', 'State', 'Money through the app', 'PadelTech earned', 'Players', 'Games'],
    ...n.byClub.map(r => [r.name, r.state, dollars(r.paidCents), dollars(r.feeCents), String(r.players), String(r.games)]),
    [],
    ['Month', 'PadelTech earned'],
    ...n.series.map(s => [s.month, dollars(s.earnedCents)]),
  ]
  return rows.map(r => r.map(esc).join(',')).join('\n') + '\n'
}
