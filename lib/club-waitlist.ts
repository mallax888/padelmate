// "Tell me when it opens" for coming-soon clubs: who is waiting, adding someone, and telling everyone (email and an
// app alert) the day the club goes live. Server only; the table is closed to the browser.
import { VENUES, getVenue } from '@/lib/venues'
import { resend, emailFrom } from '@/lib/resend'
import { renderEmailShell } from '@/lib/email-template'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
export const validEmail = (e: unknown): e is string => typeof e === 'string' && e.length <= 200 && EMAIL.test(e.trim())

export async function joinClubWaitlist(admin: any, slug: string, email: string, userId: string | null): Promise<boolean> {
  const { error } = await admin.from('club_waitlist').insert({ venue_slug: slug, email: email.trim().toLowerCase(), user_id: userId })
  return !error || error.code === '23505' // already waiting is fine
}

// How many people are waiting for each club (not yet told).
export async function waitingCounts(admin: any): Promise<Record<string, number>> {
  const { data, error } = await admin.from('club_waitlist').select('venue_slug').is('notified_at', null)
  const out: Record<string, number> = {}
  if (error) return out
  for (const r of (data ?? []) as any[]) out[r.venue_slug] = (out[r.venue_slug] ?? 0) + 1
  return out
}

// The coming-soon clubs this player already asked about.
export async function myClubWaits(admin: any, userId: string): Promise<string[]> {
  const { data, error } = await admin.from('club_waitlist').select('venue_slug').eq('user_id', userId).is('notified_at', null)
  return error ? [] : ((data ?? []) as any[]).map(r => r.venue_slug as string)
}

// The club has gone live: tell everyone waiting, once.
export async function tellClubWaitlist(admin: any, slug: string, origin: string): Promise<number> {
  if (!VENUES.some(v => v.slug === slug)) return 0
  const { data, error } = await admin.from('club_waitlist').select('id, email, user_id').eq('venue_slug', slug).is('notified_at', null)
  if (error || !data?.length) return 0
  const venue = getVenue(slug)
  const url = `${origin.replace(/\/$/, '')}/c/${slug}`
  const message = `${venue.name} is now on PadelTech. Book your first court.`
  const users = Array.from(new Set((data as any[]).map(r => r.user_id).filter(Boolean)))
  if (users.length) await admin.from('notifications').insert(users.map(user_id => ({ user_id, type: 'club_open', message })))
  if (process.env.RESEND_API_KEY) {
    for (const r of data as any[]) {
      try {
        await resend.emails.send({
          from: emailFrom(), to: r.email, subject: `${venue.name} is now on PadelTech`,
          html: renderEmailShell({ heading: `${venue.name} is open`, intro: `You asked us to tell you when <b>${venue.name}</b> opened on PadelTech. It has: you can book a court now.`, ctaText: 'Book a court', ctaUrl: url, footer: `PadelTech · ${venue.name}, ${venue.region}` }),
        })
      } catch (e) { console.error('Could not email', r.id, e) }
    }
  }
  await admin.from('club_waitlist').update({ notified_at: new Date().toISOString() }).in('id', (data as any[]).map(r => r.id))
  return data.length
}
