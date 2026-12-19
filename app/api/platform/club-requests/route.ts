import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { clubStates, setClubState } from '@/lib/live-clubs'
import { isPlatformAdmin, newInviteToken, inviteExpiry } from '@/lib/club-access'
import { emailHasAccount, escapeHtml, joinLink, sendClubEmail } from '@/lib/club-server'
import { VENUES, COUNTRIES, addClubs, getVenue } from '@/lib/venues'
import { planNewClub } from '@/lib/new-club-rules'
import { syncClubs } from '@/lib/clubs-sync'
import { grantNewClub } from '@/lib/multi-club-server'

// The platform admin approves or declines a "Start a club" request. Approving creates a
// one-time invite for the first owner of that club, emailed as a set-password link.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (!isPlatformAdmin(caller)) return NextResponse.json({ error: 'Only the platform admin can decide club requests.' }, { status: 403 })

  const b = await request.json().catch(() => ({}))
  if (typeof b?.id !== 'string' || !['approve', 'decline'].includes(b?.action)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const admin = createAdminClient() as any
  const { data: req } = await admin.from('club_requests').select('*').eq('id', b.id).maybeSingle()
  if (!req) return NextResponse.json({ error: 'We could not find that request.' }, { status: 404 })
  if (req.status !== 'pending') return NextResponse.json({ error: `That request was already ${req.status}.` }, { status: 409 })

  if (b.action === 'decline') {
    const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 300) : ''
    const { error } = await admin.from('club_requests').update({ status: 'declined', decline_reason: reason || null, decided_by: caller.id, decided_at: new Date().toISOString() }).eq('id', req.id)
    if (error) return NextResponse.json({ error: 'Could not save that. Please try again.' }, { status: 500 })
    await sendClubEmail({
      to: req.email, subject: 'Your PadelTech request', heading: 'About your club request',
      intro: `Hi ${escapeHtml(req.contact_name)}, thanks for asking to start <b>${escapeHtml(req.club_name)}</b>. We are not able to set it up right now.${reason ? ` ${escapeHtml(reason)}` : ''}`,
      footer: 'You are welcome to reply to this email or try again later.',
    })
    return NextResponse.json({ ok: true })
  }

  // Approve: a club already on PadelTech's list, or ("new") a brand-new club made from the request itself.
  const makeNew = b.venueSlug === 'new'
  if (!makeNew && !VENUES.some(v => v.slug === b.venueSlug)) return NextResponse.json({ error: 'Choose which club this is, or "New club" to add it.' }, { status: 400 })
  const existing = !!req.requested_by // "Add another club" from an investor who already has an account (072)
  if (!existing && await emailHasAccount(admin, req.email)) {
    return NextResponse.json({ error: 'That email already has a PadelTech account (probably a player). Ask them for a different work email, then decline this and have them send it again.' }, { status: 409 })
  }
  let slug: string = b.venueSlug
  if (makeNew) {
    const plan = planNewClub({ name: req.club_name, country: req.country, city: req.city, address: req.address, courts: req.courts }, COUNTRIES, VENUES.map(v => v.slug))
    if ('error' in plan) return NextResponse.json({ error: plan.error }, { status: 400 })
    const { error: clubError } = await admin.from('new_clubs').insert({ ...plan.club, request_id: req.id })
    if (clubError) {
      console.error('Could not add the new club', clubError)
      const missing = /new_clubs/.test(String(clubError.message ?? '')) && /exist|schema cache/.test(String(clubError.message ?? ''))
      return NextResponse.json({ error: missing ? 'Adding new clubs needs the database update 063 first.' : 'Could not add the club. Please try again.' }, { status: missing ? 503 : 500 })
    }
    addClubs([plan.club])
    await syncClubs({ force: true })
    slug = plan.club.slug
    // A fresh copy of the app that knows the club everywhere, if a Vercel deploy hook is set (optional: until the next
    // update, pages top the list up from the database themselves).
    if (process.env.VERCEL_DEPLOY_HOOK_URL) await fetch(process.env.VERCEL_DEPLOY_HOOK_URL, { method: 'POST', signal: AbortSignal.timeout(5000) }).catch(() => null)
  }
  const venue = getVenue(slug)

  if (existing) {
    const { error } = await admin.from('club_requests').update({ status: 'approved', venue_slug: venue.slug, decided_by: caller.id, decided_at: new Date().toISOString() }).eq('id', req.id)
    if (error) return NextResponse.json({ error: 'Could not save that. Please try again.' }, { status: 500 })
    if ((await clubStates())[venue.slug] !== 'live') {
      const listed = await setClubState(admin, venue.slug, 'soon') || await setClubState(admin, venue.slug, 'off')
      if (listed) await admin.from('venue_settings').update({ is_open_for_booking: false, gift_cards_on: false }).eq('venue_slug', venue.slug)
    }
    const { copied } = await grantNewClub(admin, req, venue.slug)
    return NextResponse.json({ ok: true, added: true, copied })
  }

  const { token, hash } = newInviteToken()
  const { error: inviteError } = await admin.from('team_invites').insert({
    created_at: new Date().toISOString(), token_hash: hash, email: req.email, role: 'admin', managed_venue_slug: venue.slug, managed_country: null,
    invited_by: caller.id, request_id: req.id, expires_at: inviteExpiry(Date.now()),
  })
  if (inviteError) { console.error('Could not create the owner invite', inviteError); return NextResponse.json({ error: 'Could not save that. Please try again.' }, { status: 500 }) }
  const { error } = await admin.from('club_requests').update({ status: 'approved', venue_slug: venue.slug, decided_by: caller.id, decided_at: new Date().toISOString() }).eq('id', req.id)
  if (error) return NextResponse.json({ error: 'Could not save that. Please try again.' }, { status: 500 })
  // Approving lists the club as coming soon, not open: players can find it and ask to hear when it opens, and the
  // owner sets up hours, courts and prices, then opens it themselves (that tells everyone waiting). Gift cards start
  // off until then. A club that is already live (a new owner for a running club) is left exactly as it is.
  if ((await clubStates())[venue.slug] !== 'live') {
    const listed = await setClubState(admin, venue.slug, 'soon') || await setClubState(admin, venue.slug, 'off')
    if (listed) await admin.from('venue_settings').update({ is_open_for_booking: false, gift_cards_on: false }).eq('venue_slug', venue.slug)
  }

  const link = joinLink(request, token)
  const emailed = await sendClubEmail({
    to: req.email, subject: `${req.club_name} is approved on PadelTech`, heading: 'Your club is approved',
    intro: `Hi ${escapeHtml(req.contact_name)}, <b>${escapeHtml(req.club_name)}</b> is approved. Set a password to open your club dashboard.`,
    ctaText: 'Set my password', ctaUrl: link, footer: 'This link works once and expires in 7 days. If you did not ask for this, ignore this email.',
  })
  return NextResponse.json({ ok: true, emailed, link })
}
