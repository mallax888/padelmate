// The club starter pack: a launch message for players, the wall poster, "Your first week" and (owners) how money
// works. Pure: the page, the poster and the tests use it.
import { DAY_KEYS, type WeekHours } from '@/lib/venue-hours'

// ------------------------------------------------------------------ your first week
export type StepKey = 'message' | 'poster' | 'open-play' | 'offer' | 'week'
export const STEP_KEYS: readonly StepKey[] = ['message', 'poster', 'open-play', 'offer', 'week']
export const isStepKey = (v: unknown): v is StepKey => typeof v === 'string' && (STEP_KEYS as readonly string[]).includes(v)

export type Step = { key: StepKey; day: number; title: string; sub: string; action: string; href: string; done: boolean; auto: boolean }

// `auto`: what the club's own data already shows (an open play game, an offer); `ticked`: what someone ticked.
export function firstWeek(o: { owner: boolean; auto: Partial<Record<StepKey, boolean>>; ticked: Partial<Record<StepKey, boolean>> }): Step[] {
  const s = (key: StepKey, day: number, title: string, sub: string, action: string, href: string): Step =>
    ({ key, day, title, sub, action, href, done: !!(o.auto[key] || o.ticked[key]), auto: !!o.auto[key] })
  return [
    s('message', 1, 'Invite your regulars', 'Send the launch message to your WhatsApp groups', 'Copy the message', '#launch-message'),
    s('poster', 2, 'Put the poster up', 'Desk, court gate, changing rooms', 'Print the poster', '#poster'),
    s('open-play', 3, 'Run an open play night', 'Players at every level join one game and get matched', 'Open play', '/find-a-game'),
    s('offer', 5, 'Fill a quiet hour', o.owner ? 'Send an offer for your quietest time' : 'Ask your owner to send an offer for your quietest time', o.owner ? 'See ideas' : 'Open Today', o.owner ? '/admin/suggestions' : '/admin/today'),
    s('week', 7, 'Check your first week', 'Bookings, new players, money in', o.owner ? 'Open Money' : 'Open Today', o.owner ? '/admin/money' : '/admin/today'),
  ]
}
export const progressLine = (done: number, total: number): string =>
  done === 0 ? 'Five small steps to a busy first week' : done >= total ? 'All done. Your club is up and running 🎉' : done === 1 ? '1 done, a good start' : `${done} of ${total} done, nice going`

// ------------------------------------------------------------------ launch message
export type Channel = 'whatsapp' | 'text' | 'email' | 'instagram'
export const CHANNELS: { key: Channel; label: string }[] = [
  { key: 'whatsapp', label: 'WhatsApp' }, { key: 'text', label: 'Text' }, { key: 'email', label: 'Email' }, { key: 'instagram', label: 'Instagram' },
]
export function launchMessage(channel: Channel, o: { club: string; link: string }): string {
  const { club, link } = o
  switch (channel) {
    case 'whatsapp':
      return `🎾 Big news: you can now book courts at ${club} on your phone!\n\nPick a time, invite your mates, and everyone pays their own share. No more chasing money.\n\n👉 ${link}`
    case 'text':
      return `${club}: book courts on your phone now. Invite mates, everyone pays their share. ${link}`
    case 'email':
      return `Subject: Book it. Split it. Play it. At ${club}\n\nHi there,\n\nYou can now book courts at ${club} on your phone, any time.\n\n• See every free court, live\n• Invite your mates, and everyone pays their own share\n• Get a reminder before you play\n\nBook your first game here: ${link}\n\nSee you on court!\n${club}`
    case 'instagram':
      return `Book it. Split it. Play it. 🎾 Grab a court at ${club}, invite your crew and everyone pays their own share. Link in bio 👆\n\n#padel #padelnz #${club.replace(/[^A-Za-z0-9]/g, '').toLowerCase()}`
  }
}

// ------------------------------------------------------------------ poster
// "7am", "10:30pm": short, for a poster.
const short = (t: string) => { const h = parseInt(t.slice(0, 2), 10) % 24, m = t.slice(3, 5); return `${h % 12 || 12}${m === '00' ? '' : `:${m}`}${h < 12 ? 'am' : 'pm'}` }
// "Open 7am – 10pm every day" when every day is the same; otherwise a gentle pointer to the app.
export function hoursLine(week: WeekHours): string {
  const days = DAY_KEYS.map(d => week[d])
  const first = days[0]
  if (first && days.every(h => h && h.open === first.open && h.close === first.close)) return `Open ${short(first.open)} – ${first.close === '24:00' ? 'midnight' : short(first.close)} every day`
  return 'Opening hours are in the app'
}

// ------------------------------------------------------------------ how money works
// Stripe's standard card price, roughly, for the example only ("about"): a percentage plus a fixed amount per payment.
const STRIPE_EST: Record<string, { percent: number; fixedCents: number }> = {
  nzd: { percent: 2.7, fixedCents: 30 }, aud: { percent: 1.75, fixedCents: 30 }, zar: { percent: 2.9, fixedCents: 200 },
}
export function moneyExample(o: { paidCents: number; fee: { percent: number; fixed: number }; currency: string }) {
  const fee = Math.round(o.paidCents * o.fee.percent / 100) + Math.round(o.fee.fixed * 100)
  const s = STRIPE_EST[o.currency] ?? STRIPE_EST.nzd
  const stripe = Math.round(o.paidCents * s.percent / 100) + s.fixedCents
  return { paid: o.paidCents, fee, stripe, toClub: o.paidCents - fee - stripe }
}
