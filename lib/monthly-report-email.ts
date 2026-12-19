// The monthly owner report as an email and a phone message. Pure: the numbers come from lib/insights.ts.
import { logoImg } from '@/lib/email-template'
import { esc } from '@/lib/escape'
import type { MonthlyReport } from '@/lib/insights'

export function monthlyReportEmail(r: MonthlyReport, ideas: { title: string; sub: string }[], o: { name: string; venueName: string; sign: string; reportUrl: string; suggestionsUrl: string; nextMonthLabel: string }): { subject: string; html: string } {
  const money = (n: number) => `${n < 0 ? '−' : ''}${o.sign}${Math.abs(n).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const change = r.diff === 0 ? `The same as ${r.prevLabel}` : `${r.diff > 0 ? '▲' : '▼'} ${money(Math.abs(r.diff))}${r.diffPct != null ? ` (${Math.abs(r.diffPct)}%)` : ''} on ${r.prevLabel}`
  const subject = `${r.label} at ${o.venueName}: ${money(r.takings)}`
  const tile = (label: string, big: string, small: string, colour: string) =>
    `<td width="50%" style="background:#f1f4f8;border-radius:12px;padding:12px 14px;vertical-align:top"><div style="font-size:12px;color:#6a727c;font-weight:700">${esc(label)}</div><div style="font-size:24px;font-weight:800;color:${colour};margin-top:2px">${esc(big)}</div><div style="font-size:12px;color:#4a525c;margin-top:2px">${esc(small)}</div></td>`
  const parts = ([['Fill-it offers', r.wonBack.offers], ['waitlist', r.wonBack.waitlist], ['shares chased', r.wonBack.chased]] as const).filter(([, v]) => v > 0).map(([t, v]) => `${t} ${money(v)}`).join(' · ')
  const courts = r.courts.map(c => `<tr><td style="padding:4px 0;font-size:13px;font-weight:700;width:90px">${esc(c.name)}</td><td style="padding:4px 8px"><div style="background:#e3e7ec;border-radius:6px;height:8px"><div style="background:#22b06c;border-radius:6px;height:8px;width:${Math.min(100, c.pct)}%"></div></div></td><td style="padding:4px 0;font-size:13px;font-weight:800;text-align:right;width:40px">${c.pct}%</td></tr>`).join('')
  const ideaRows = ideas.map(x => `<tr><td style="border-top:1px solid #e3e7ec;padding:10px 0"><div style="font-size:14px;font-weight:700">${esc(x.title)}</div><div style="font-size:12px;color:#6a727c;margin-top:2px">${esc(x.sub)}</div></td></tr>`).join('')
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;background:#fff;color:#1b1f24;border-radius:14px;overflow:hidden;border:1px solid #e3e7ec">
<div style="background:#262B31;color:#fff;padding:12px 22px;font-size:11px;letter-spacing:.14em;font-weight:800"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td>${logoImg('dark', 30)}</td><td style="padding-left:12px;color:#c9d0d8">${esc(r.label.toUpperCase())} REPORT</td></tr></table></div>
<div style="background:#2457b5;color:#fff;padding:22px">
<div style="font-size:14px;color:#dbe7ff">Hi ${esc(o.name)}, ${esc(o.venueName)} took</div>
<div style="font-size:38px;font-weight:800;margin-top:2px">${esc(money(r.takings))}</div>
<div style="font-size:14px;font-weight:700;color:${r.diff >= 0 ? '#9ff0c4' : '#ffc2c2'};margin-top:4px">${esc(change)}</div>
</div>
<div style="padding:22px">
<table role="presentation" width="100%" cellspacing="8" style="margin:-8px -8px 8px"><tr>${tile('Won back by PadelTech', money(r.wonBack.total), parts || 'Offers, waitlist and reminders', '#178a52')}${tile('Still on the table', money(r.onTable.amount), `${r.onTable.emptyHours} empty court-hours in busy times`, '#b86e00')}</tr></table>
${courts ? `<div style="font-size:11px;letter-spacing:.14em;font-weight:800;color:#2F70CC;margin:14px 0 6px">COURTS</div><table role="presentation" width="100%" cellspacing="0">${courts}</table>${r.courtNote ? `<p style="font-size:12px;color:#4a525c;margin:6px 0 0">${esc(r.courtNote)}</p>` : ''}` : ''}
${r.heatNote ? `<div style="font-size:11px;letter-spacing:.14em;font-weight:800;color:#2F70CC;margin:16px 0 6px">WHEN PEOPLE PLAY</div><p style="font-size:13px;color:#1b1f24;margin:0">${esc(r.heatNote)}</p>` : ''}
<div style="font-size:11px;letter-spacing:.14em;font-weight:800;color:#2F70CC;margin:16px 0 6px">PLAYERS</div>
<p style="font-size:13px;margin:0"><b>${r.players.played}</b> played · <b>${r.players.fresh}</b> new · <b style="color:#b86e00">${r.players.drifting}</b> drifting away (no game in 30 days)</p>
${ideaRows ? `<div style="font-size:11px;letter-spacing:.14em;font-weight:800;color:#2F70CC;margin:16px 0 4px">IDEAS FOR ${esc(o.nextMonthLabel.toUpperCase())}</div><table role="presentation" width="100%" cellspacing="0">${ideaRows}</table>` : ''}
<div style="margin-top:18px"><a href="${esc(o.suggestionsUrl)}" style="display:block;text-align:center;background:#d4f53c;color:#11161b;font-weight:800;border-radius:12px;padding:12px;font-size:14px;text-decoration:none">See the suggestions →</a></div>
<p style="margin:12px 0 0;font-size:12px;text-align:center"><a href="${esc(o.reportUrl)}" style="color:#2F70CC;font-weight:700;text-decoration:none">Open the full report</a></p>
<p style="margin:14px 0 0;font-size:11.5px;color:#8a929c;text-align:center">Sent on the 1st of each month to the club's investors · PadelTech</p>
</div></div>`
  return { subject, html }
}

export const monthlyReportPush = (r: MonthlyReport, venueName: string, sign: string, url: string) => {
  const money = (n: number) => `${sign}${Math.abs(n).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const change = r.diff === 0 || r.diffPct == null ? '' : `, ${r.diff > 0 ? 'up' : 'down'} ${Math.abs(r.diffPct)}% on ${r.prevLabel}`
  return { title: `Your ${r.label} report`, body: `${venueName} took ${money(r.takings)}${change}. ${r.wonBack.total > 0 ? `PadelTech won back ${money(r.wonBack.total)}.` : 'See what to try next.'}`, url }
}
