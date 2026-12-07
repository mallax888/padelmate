// Server-only: scheduled fee changes (database 058). A change waits in club_fee_changes until its start day, then is
// switched on the first time anything reads the club's fee (every payment does), so it starts exactly on time with no
// scheduled job. Every change stays in the table as the club's fee history.
import { covers, reachOf } from '@/lib/team'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { getVenue } from '@/lib/venues'
import { resend, emailFrom } from '@/lib/resend'
import { renderEmailShell } from '@/lib/email-template'
import { dayText, feeText, noticeText, platformAdminEmails } from '@/lib/fee-changes'
import type { FeeSetting } from '@/lib/connect-rules'

export type FeeChange = {
  id: string; venueSlug: string; from: FeeSetting; to: FeeSetting; startsAt: string; startsOn: string
  announcedAt: string; appliedAt: string | null; cancelledAt: string | null; note: string | null
}

const missing = (e: any) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /relation .*club_fee_changes.* does not exist/.test(e.message ?? ''))
const toChange = (r: any, startsOn: string): FeeChange => ({
  id: r.id, venueSlug: r.venue_slug, from: { percent: Number(r.old_percent), fixed: Number(r.old_fixed) }, to: { percent: Number(r.new_percent), fixed: Number(r.new_fixed) },
  startsAt: r.starts_at, startsOn, announcedAt: r.announced_at, appliedAt: r.applied_at, cancelledAt: r.cancelled_at, note: r.note,
})
const localDay = (iso: string, slug: string) => new Intl.DateTimeFormat('en-CA', { timeZone: timezoneForVenueSlug(slug) }).format(new Date(iso))

// Switch on any change whose start has come. Quietly does nothing before database 058.
export async function applyDueFeeChanges(admin: any, venueSlug: string | null): Promise<number> {
  let q = admin.from('club_fee_changes').select('id, venue_slug, new_percent, new_fixed').is('applied_at', null).is('cancelled_at', null).lte('starts_at', new Date().toISOString())
  if (venueSlug) q = q.eq('venue_slug', venueSlug)
  const { data, error } = await q
  if (error) return 0
  let n = 0
  for (const r of (data ?? []) as any[]) {
    // Claim it first, so two payments at once can't both apply it.
    const { data: claimed } = await admin.from('club_fee_changes').update({ applied_at: new Date().toISOString() }).eq('id', r.id).is('applied_at', null).select('id').maybeSingle()
    if (!claimed) continue
    const { error: upErr } = await admin.from('club_stripe_accounts').update({ fee_percent: r.new_percent, fee_fixed: r.new_fixed, updated_at: new Date().toISOString() }).eq('venue_slug', r.venue_slug)
    if (upErr) { await admin.from('club_fee_changes').update({ applied_at: null }).eq('id', r.id); console.error('Could not apply fee change', r.id, upErr); continue }
    n++
  }
  return n
}

export async function loadFeeHistory(admin: any, venueSlug: string): Promise<FeeChange[] | null> {
  const { data, error } = await admin.from('club_fee_changes').select('*').eq('venue_slug', venueSlug).order('created_at', { ascending: false }).limit(50)
  if (error) return missing(error) ? null : []
  return ((data ?? []) as any[]).map(r => toChange(r, localDay(r.starts_at, venueSlug)))
}

// The club's owners (not the platform admins themselves).
async function clubOwners(admin: any, venueSlug: string): Promise<{ id: string; email: string | null; name: string | null }[]> {
  const { data } = await admin.from('profiles').select('id, email, full_name, nickname, managed_venue_slug, managed_country').eq('role', 'admin')
  const named = platformAdminEmails()
  return ((data ?? []) as any[])
    .filter(p => (p.managed_venue_slug || p.managed_country) && covers(reachOf(p), { kind: 'club', venueSlug }) && !named.includes(String(p.email ?? '').toLowerCase()))
    .map(p => ({ id: p.id, email: p.email ?? null, name: p.nickname ?? p.full_name?.split(' ')[0] ?? null }))
}

export async function scheduleFeeChange(admin: any, o: { venueSlug: string; from: FeeSetting; to: FeeSetting; startsOn: string; now: boolean; by: string; note: string | null; origin: string }):
  Promise<{ ok: true; change: FeeChange; told: number } | { ok: false; status: number; error: string }> {
  const startsAt = o.now ? new Date().toISOString() : venueInstant(o.startsOn, '00:00:00', timezoneForVenueSlug(o.venueSlug)).toISOString()
  const { data, error } = await admin.from('club_fee_changes').insert({
    venue_slug: o.venueSlug, old_percent: o.from.percent, old_fixed: o.from.fixed, new_percent: o.to.percent, new_fixed: o.to.fixed,
    starts_at: startsAt, changed_by: o.by, note: o.note,
  }).select('*').single()
  if (error) {
    if (missing(error)) return { ok: false, status: 503, error: 'Run database update 058 first.' }
    if (error.code === '23505') return { ok: false, status: 409, error: 'This club already has a fee change waiting. Cancel it first.' }
    console.error('Could not schedule a fee change', o.venueSlug, error)
    return { ok: false, status: 500, error: 'Could not save. Please try again.' }
  }
  if (o.now) await applyDueFeeChanges(admin, o.venueSlug)

  // Tell the club's owners straight away: in the app, and by email.
  const club = getVenue(o.venueSlug).name
  const notice = noticeText({ club, from: o.from, to: o.to, startsOn: o.startsOn })
  const owners = await clubOwners(admin, o.venueSlug)
  for (const p of owners) {
    await admin.from('notifications').insert({ user_id: p.id, type: 'fee_change', message: `${notice.title}. ${notice.body}` }).then(() => {}, () => {})
    if (p.email && process.env.RESEND_API_KEY) {
      try {
        await resend.emails.send({ from: emailFrom(), to: p.email, subject: notice.title,
          html: renderEmailShell({ heading: notice.title, intro: `${p.name ? `Hi ${p.name}, ` : ''}${notice.body}`,
            rows: [{ label: 'Now', value: feeText(o.from) }, { label: `From ${dayText(o.startsOn)}`, value: feeText(o.to) }],
            extraHtml: o.note ? `<p style="font-size:14px">${o.note.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' } as any)[c])}</p>` : '',
            ctaText: 'See it in Club settings', ctaUrl: `${o.origin}/admin/setup?venue=${encodeURIComponent(o.venueSlug)}#payouts`,
            footer: 'You get this because you own a club on PadelMate. Fee changes are always announced before they start.' }) } as any)
      } catch (err) { console.error('Fee change email failed', p.id, err) }
    }
  }
  return { ok: true, change: toChange(data, o.startsOn), told: owners.length }
}

export async function cancelFeeChange(admin: any, id: string): Promise<{ ok: true; venueSlug: string } | { ok: false; status: number; error: string }> {
  const { data, error } = await admin.from('club_fee_changes').update({ cancelled_at: new Date().toISOString() }).eq('id', id).is('applied_at', null).is('cancelled_at', null).select('venue_slug').maybeSingle()
  if (error) return { ok: false, status: missing(error) ? 503 : 500, error: missing(error) ? 'Run database update 058 first.' : 'Could not cancel. Please try again.' }
  if (!data) return { ok: false, status: 409, error: 'That change has already started or was cancelled.' }
  return { ok: true, venueSlug: data.venue_slug }
}
