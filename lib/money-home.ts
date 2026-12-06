// "Is my club making money?" -- the Owner mode home. Pure: the page loads the rows, this adds them up, so the
// sums are tested without a database.
//
// Money in  = what players actually paid this month so far: court bookings and lessons (less any part paid with a
//             gift card, which was already counted when the card was sold) plus gift cards sold.
// Money out = the club's monthly running costs (set in Club settings), counted up to today.
// Left over = in − out. Compared with the same point last month.

export type MoneyBooking = { date: string; status: string; price_nzd: number | string | null; gift_cents?: number | null; coach_id?: string | null }
export type MoneyGift = { paid_at: string | null; amount_cents: number | null }

export type MoneyHome = {
  monthKey: string
  dayOfMonth: number
  daysInMonth: number
  money: { courts: number; lessons: number; gifts: number; total: number }
  costsMonthly: number | null // null: the owner hasn't set running costs yet
  costsSoFar: number
  left: number | null
  prev: { label: string; total: number; left: number | null } | null
  diff: number | null // left now − left at the same point last month
  answer: 'yes' | 'not-yet' | 'set-costs'
  // Not yet in profit: what the rest of the month needs, per day, to cover the month's costs.
  perDayToCover: number | null
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const round = (n: number) => Math.round(n * 100) / 100
const EARNED = (s: string) => s === 'confirmed' || s === 'completed'
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate() // m is 1-12

export const monthName = (monthKey: string) =>
  new Intl.DateTimeFormat('en-NZ', { month: 'long', timeZone: 'UTC' }).format(new Date(`${monthKey}-15T12:00:00Z`))

function prevKey(monthKey: string) {
  const [y, m] = monthKey.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

function moneyIn(bookings: MoneyBooking[], gifts: MoneyGift[], from: string, to: string) {
  let courts = 0, lessons = 0, giftSales = 0
  for (const b of bookings) {
    if (b.date < from || b.date > to || !EARNED(b.status)) continue
    const paid = Math.max(0, num(b.price_nzd) - num(b.gift_cents) / 100)
    if (b.coach_id) lessons += paid; else courts += paid
  }
  for (const g of gifts) {
    const d = (g.paid_at ?? '').slice(0, 10)
    if (d && d >= from && d <= to) giftSales += num(g.amount_cents) / 100
  }
  return { courts: round(courts), lessons: round(lessons), gifts: round(giftSales), total: round(courts + lessons + giftSales) }
}

// `today` is the club's own date (YYYY-MM-DD). `monthlyCosts` null or 0 means not set.
export function computeMoneyHome(i: { today: string; bookings: MoneyBooking[]; gifts: MoneyGift[]; monthlyCosts: number | null }): MoneyHome {
  const monthKey = i.today.slice(0, 7)
  const [y, m] = monthKey.split('-').map(Number)
  const dayOfMonth = Number(i.today.slice(8, 10))
  const daysInMonth = daysIn(y, m)
  const money = moneyIn(i.bookings, i.gifts, `${monthKey}-01`, i.today)

  const costsMonthly = i.monthlyCosts && i.monthlyCosts > 0 ? i.monthlyCosts : null
  const costsSoFar = costsMonthly ? round(costsMonthly * dayOfMonth / daysInMonth) : 0
  const left = costsMonthly ? round(money.total - costsSoFar) : null

  // The same point last month: day 1 up to the same day (or that month's last day, if it is shorter).
  const pk = prevKey(monthKey)
  const [py, pm] = pk.split('-').map(Number)
  const pDays = daysIn(py, pm)
  const pDay = Math.min(dayOfMonth, pDays)
  const prevMoney = moneyIn(i.bookings, i.gifts, `${pk}-01`, `${pk}-${String(pDay).padStart(2, '0')}`)
  const prevLeft = costsMonthly ? round(prevMoney.total - costsMonthly * pDay / pDays) : null
  const prev = { label: monthName(pk), total: prevMoney.total, left: prevLeft }
  const diff = left !== null && prevLeft !== null ? round(left - prevLeft) : round(money.total - prevMoney.total)

  const answer: MoneyHome['answer'] = left === null ? 'set-costs' : left >= 0 ? 'yes' : 'not-yet'
  const daysLeft = daysInMonth - dayOfMonth
  const perDayToCover = answer === 'not-yet' && costsMonthly
    ? round(Math.max(0, costsMonthly - money.total) / Math.max(1, daysLeft))
    : null

  return { monthKey, dayOfMonth, daysInMonth, money, costsMonthly, costsSoFar, left, prev, diff, answer, perDayToCover }
}
