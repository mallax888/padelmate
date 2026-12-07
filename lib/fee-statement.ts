// A club's monthly fee statement: every card payment in the month, PadelTech's fee on it, Stripe's card fee, and what
// reached the club. Pure: the page and the CSV both use it, and it is tested on its own.

export type StatementRow = { payment_intent: string; created_at: string; paid_cents: number; app_fee_cents: number; stripe_fee_cents: number | null }
export type StatementLine = { day: string; ref: string; paid: number; fee: number; stripeFee: number | null; toClub: number }
export type Statement = { month: string; lines: StatementLine[]; totals: { paid: number; fee: number; stripeFee: number; toClub: number; payments: number }; feeShare: number | null }

const cents = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? Math.round(v) : 0 }

// `timeZone`: the club's, so a payment late on the 31st belongs to that month where the club is.
export function buildStatement(rows: StatementRow[], month: string, timeZone: string): Statement {
  const dayOf = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(iso))
  const lines = rows
    .map(r => ({ r, day: dayOf(r.created_at) }))
    .filter(x => x.day.slice(0, 7) === month)
    .sort((a, b) => a.r.created_at.localeCompare(b.r.created_at))
    .map(({ r, day }) => {
      const paid = cents(r.paid_cents), fee = cents(r.app_fee_cents), stripeFee = r.stripe_fee_cents == null ? null : cents(r.stripe_fee_cents)
      return { day, ref: r.payment_intent.slice(-8), paid, fee, stripeFee, toClub: paid - fee - (stripeFee ?? 0) }
    })
  const sum = (f: (l: StatementLine) => number) => lines.reduce((t, l) => t + f(l), 0)
  const totals = { paid: sum(l => l.paid), fee: sum(l => l.fee), stripeFee: sum(l => l.stripeFee ?? 0), toClub: sum(l => l.toClub), payments: lines.length }
  return { month, lines, totals, feeShare: totals.paid > 0 ? Math.round(totals.fee / totals.paid * 1000) / 10 : null }
}

const money = (c: number) => (c / 100).toFixed(2)
export function statementCsv(s: Statement, club: string): string {
  const esc = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
  const head = ['Date', 'Payment', 'Player paid', 'PadelTech fee', 'Stripe card fee', 'To your club']
  const body = s.lines.map(l => [l.day, l.ref, money(l.paid), money(l.fee), l.stripeFee == null ? '' : money(l.stripeFee), money(l.toClub)])
  const total = ['Total', `${s.totals.payments} payments`, money(s.totals.paid), money(s.totals.fee), money(s.totals.stripeFee), money(s.totals.toClub)]
  return [[`${club} fee statement`, s.month], head, ...body, total].map(r => r.map(v => esc(String(v))).join(',')).join('\n') + '\n'
}
