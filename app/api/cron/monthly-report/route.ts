import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { sendPushToUser } from '@/lib/push'
import { getAppUrl } from '@/lib/env'
import { VENUES, getVenue } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { liveClubSlugs } from '@/lib/live-clubs'
import { monthLabel } from '@/lib/insights'
import { lastMonthFor, loadMonthlyReport, moneySign } from '@/lib/insights-server'
import { briefingRecipients, sendBriefingEmail } from '@/lib/briefing-server'
import { monthlyReportEmail, monthlyReportPush } from '@/lib/monthly-report-email'
import { loadNumbers } from '@/lib/numbers-server'

// The monthly owner report for every live club, on the 1st of the month from 8 am in the club's own time (or the
// next two days if a run was missed). An hourly job calls this; each club gets each month's report once
// (monthly_report_log). A club with no bookings last month is skipped.
//   ?venue=slug  run one club only      ?at=ISO-time  pretend it is that time (for checking by hand)
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: 'Server misconfigured: CRON_SECRET is not set' }, { status: 500 })
  if (request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const url = new URL(request.url)
  const only = url.searchParams.get('venue')
  const at = Date.parse(url.searchParams.get('at') ?? '')
  const nowMs = Number.isFinite(at) ? at : Date.now()
  const admin = createAdminClient() as any

  const probe = await admin.from('monthly_report_log').select('venue_slug').limit(1)
  if (probe.error) return NextResponse.json({ ok: true, skipped: 'The 050 database change has not been run.' })

  const live = new Set(await liveClubSlugs())
  const slugs = VENUES.map(v => v.slug).filter(s => live.has(s) && (!only || s === only))
  const base = getAppUrl(request)
  const sent: { venue: string; month: string; owners: number }[] = []

  for (const slug of slugs) {
    try {
      const clock = venueClock(slug, nowMs)
      if (Number(clock.date.slice(8, 10)) > 3 || (clock.date.endsWith('-01') && clock.hour < 8)) continue
      const month = lastMonthFor(slug, nowMs)
      const { data: already } = await admin.from('monthly_report_log').select('venue_slug').eq('venue_slug', slug).eq('month', `${month}-01`).maybeSingle()
      if (already) continue
      const owners = await briefingRecipients(admin, slug)
      if (owners.length === 0) continue
      const loaded = await loadMonthlyReport(admin, slug, month, nowMs)
      if (!loaded.hasCourts || (loaded.report.takings === 0 && loaded.report.players.played === 0)) continue
      // Claim the month first, so two overlapping runs cannot both send.
      const { data: claimed } = await admin.from('monthly_report_log').upsert({ venue_slug: slug, month: `${month}-01`, owners: owners.length }, { onConflict: 'venue_slug,month', ignoreDuplicates: true }).select()
      if (!claimed || claimed.length === 0) continue
      const q = encodeURIComponent(slug)
      const venueName = getVenue(slug).name, sign = moneySign(loaded.currency)
      const reportUrl = `${base}/admin/report?venue=${q}&month=${month}`, suggestionsUrl = `${base}/admin/suggestions?venue=${q}`
      const next = new Date(`${month}-01T00:00:00Z`); next.setUTCMonth(next.getUTCMonth() + 1)
      const push = monthlyReportPush(loaded.report, venueName, sign, reportUrl)
      const numbers = await loadNumbers(admin, slug, 'last', nowMs).then(x => x.numbers).catch(() => null)
      const numbersUrl = `${base}/admin/numbers?venue=${q}&p=last`
      for (const o of owners) {
        await sendPushToUser(admin, o.id, push)
        const { error } = await admin.from('notifications').insert({ user_id: o.id, type: 'monthly_report', message: `${push.title}. ${push.body}` })
        if (error) console.error('Could not write the monthly report to the bell for', o.id, error)
        if (o.email) {
          const mail = monthlyReportEmail(loaded.report, loaded.ideas, { name: o.name, venueName, sign, reportUrl, suggestionsUrl, nextMonthLabel: monthLabel(next.toISOString().slice(0, 7)), numbers, numbersUrl })
          await sendBriefingEmail(o.email, mail.subject, mail.html)
        }
      }
      sent.push({ venue: slug, month, owners: owners.length })
    } catch (err) {
      console.error('Monthly report failed for', slug, err)
    }
  }
  return NextResponse.json({ ok: true, sent })
}
