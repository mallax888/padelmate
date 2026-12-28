// The monthly owner report as an email and a phone message. Pure: the numbers come from lib/insights.ts.
import { logoImg } from '@/lib/email-template'
import { esc } from '@/lib/escape'
import type { MonthlyReport } from '@/lib/insights'
import type { Numbers } from '@/lib/numbers'

// The monthly investor update (the 1st of each month): the same six numbers every month, the best and worst of the
// month, and one thing to try. The numbers are the ones on Numbers (lib/numbers.ts), so the email and the page agree.
export function monthlyReportEmail(r: MonthlyReport, ideas: { title: string; sub: string }[], o: { name: string; venueName: string; sign: string; reportUrl: string; suggestionsUrl: string; nextMonthLabel: string; numbers?: Numbers | null; numbersUrl?: string }): { subject: string; html: string } {
  const n = o.numbers ?? null
  const money = (v: number) => `${v < 0 ? '−' : ''}${o.sign}${Math.abs(v) >= 10000 ? `${(Math.abs(v) / 1000).toFixed(1)}k` : Math.abs(v).toLocaleString('en-NZ', { maximumFractionDigits: 0 })}`
  const total = n ? n.revenue.total : r.takings
  const subject = `${r.label} at ${o.venueName}: ${money(total)}`
  const best = n ? n.series.slice(0, -1).every(s => s.actual < n.series[n.series.length - 1].actual) && n.series.slice(0, -1).some(s => s.actual > 0) : false
  const headline = best ? `${o.venueName} had its best month yet` : `${o.venueName}: ${r.label} in numbers`
  const intro = n
    ? [`Revenue ${money(total)}${n.revenue.vsBudget != null ? `, ${Math.abs(n.revenue.vsBudget)}% ${n.revenue.vsBudget >= 0 ? 'over' : 'under'} budget` : ''}.`, n.occupancy.pct != null ? `Courts were ${n.occupancy.pct}% full${n.occupancy.peak != null ? `, and ${n.occupancy.peak}% at peak times` : ''}.` : ''].filter(Boolean).join(' ')
    : `${o.venueName} took ${money(total)}.`
  const up = (c: number | null, unit: string) => (c == null || c === 0 ? '&nbsp;' : `<span style="color:${c > 0 ? '#1a8f55' : '#b45309'}">${c > 0 ? '▲' : '▼'} ${esc(unit === '$' ? `${o.sign}${Math.abs(c).toFixed(2)}` : `${Math.abs(c)}${unit}`)}</span>`)
  const tile = (label: string, big: string, small: string) =>
    `<td width="33%" style="background:#f2f5fa;border-radius:12px;padding:12px 14px;vertical-align:top"><div style="font-size:10.5px;font-weight:900;letter-spacing:.12em;color:#6b768a;text-transform:uppercase">${esc(label)}</div><div style="font-size:23px;font-weight:900;margin-top:4px;color:#0b1220">${esc(big)}</div><div style="font-size:12px;font-weight:800">${small}</div></td>`
  const tiles = n ? `<table role="presentation" width="100%" cellspacing="8" style="margin:10px -8px 0"><tr>${tile('Revenue', money(total), up(n.revenue.change, '%'))}${tile('Courts full', n.occupancy.pct == null ? '–' : `${n.occupancy.pct}%`, up(n.occupancy.change, ' pts'))}${tile('Per court hour', n.perHour.value == null ? '–' : `${o.sign}${n.perHour.value.toFixed(2)}`, up(n.perHour.change, '$'))}</tr>`
    + `<tr>${tile('Active players', String(n.players.active), up(n.players.change, '%'))}${tile('Come back', n.comeBack.pct == null ? '–' : `${n.comeBack.pct}%`, up(n.comeBack.change, ' pts'))}${tile('Profit', n.profit.value == null ? '–' : money(n.profit.value), n.profit.margin != null ? `<span style="color:${n.profit.margin >= 0 ? '#1a8f55' : '#b45309'}">${n.profit.margin}% margin</span>` : '&nbsp;')}</tr></table>` : ''
  const lines = n ? `<div style="margin-top:14px;font-size:14px;line-height:1.6">
<div><b style="color:#1a8f55">Best:</b> ${esc(n.highlight.best)}.</div>
<div><b style="color:#c2410c">Worst:</b> ${esc(n.highlight.worst)}.</div>
${ideas[0] ? `<div><b>Try next:</b> ${esc(ideas[0].title)}. <span style="color:#5b6576">${esc(ideas[0].sub)}</span></div>` : ''}</div>` : ''
  // Paying back the club, when the owner has set what it cost to set up (and running costs)
  const pb = n?.payback?.ready ? n.payback : null
  const payback = pb ? `<div style="margin-top:14px;background:#f2f5fa;border-radius:12px;padding:12px 14px;font-size:14px;line-height:1.5"><div style="font-size:10.5px;font-weight:900;letter-spacing:.12em;color:#6b768a;text-transform:uppercase">Paying back the club</div><div style="margin-top:4px"><b style="font-size:18px">${pb.pct}%</b> back · ${esc(money(Math.max(0, pb.back)))} of ${esc(money(pb.cost))}${pb.monthsLeft === 0 ? ' · <b style="color:#1a8f55">all paid back</b>' : pb.by ? ` · all back by <b>${esc(pb.by)}</b>` : ''}${pb.yearly != null ? ` · <b>${pb.yearly}%</b> return a year` : ''}</div></div>` : ''
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;color:#0b1220;border-radius:16px;overflow:hidden;border:1px solid #e3e7ec">
<div style="background:#0b1220;padding:20px 26px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td>${logoImg('dark', 34)}</td><td style="text-align:right;color:#cfe0ff;font-size:13px">Monthly update<br><b style="color:#fff">${esc(r.label)}</b></td></tr></table></div>
<div style="padding:24px 26px">
<div style="font-size:14px;color:#5b6576">Hi ${esc(o.name)},</div>
<div style="font-size:22px;font-weight:900;margin-top:6px">${esc(headline)}</div>
<div style="color:#5b6576;font-size:14px;margin-top:6px">${esc(intro)}</div>
${tiles}${payback}${lines}
<div style="margin-top:20px"><a href="${esc(o.numbersUrl ?? o.reportUrl)}" style="display:inline-block;background:#2c5fc4;color:#fff;font-weight:800;border-radius:999px;padding:12px 22px;font-size:14px;text-decoration:none">See all the numbers</a></div>
<p style="margin:14px 0 0;font-size:12.5px"><a href="${esc(o.reportUrl)}" style="color:#2F70CC;font-weight:700;text-decoration:none">Monthly report</a> &nbsp;·&nbsp; <a href="${esc(o.suggestionsUrl)}" style="color:#2F70CC;font-weight:700;text-decoration:none">Ideas for ${esc(o.nextMonthLabel)}</a></p>
<p style="margin:16px 0 0;font-size:11.5px;color:#8a929c">Sent on the 1st of each month to the club's investors · PadelTech</p>
</div></div>`
  return { subject, html }
}

export const monthlyReportPush = (r: MonthlyReport, venueName: string, sign: string, url: string) => {
  const money = (n: number) => `${sign}${Math.abs(n).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const change = r.diff === 0 || r.diffPct == null ? '' : `, ${r.diff > 0 ? 'up' : 'down'} ${Math.abs(r.diffPct)}% on ${r.prevLabel}`
  return { title: `Your ${r.label} report`, body: `${venueName} took ${money(r.takings)}${change}. ${r.wonBack.total > 0 ? `PadelTech won back ${money(r.wonBack.total)}.` : 'See what to try next.'}`, url }
}
