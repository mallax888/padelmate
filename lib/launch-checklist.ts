// The launch checklist (pure, server-side). Sections of steps; some the app checks itself from its settings and
// database ("auto"), the rest someone ticks by hand. Never shows a key or a password, only on / off.
export type Facts = { liveClubs: string[]; stripeReady: string[]; teamClubs: string[]; pricedClubs: string[]; clock?: { state: 'on' | 'warn'; detail: string } }
export type Tick = { done: boolean; by: string | null; at: string | null }
export type Item = {
  key: string; title: string; detail: string; link?: { href: string; label: string }
  auto?: 'on' | 'warn' | 'off'; tick?: Tick
}
export type Section = { title: string; items: Item[] }

type Env = Record<string, string | undefined>
const onOff = (v: boolean): 'on' | 'off' => (v ? 'on' : 'off')

export const LAUNCH_DEFAULT = '2027-02-28'
export function launchDate(env: Env = process.env): string {
  const d = env.LAUNCH_DATE ?? ''
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : LAUNCH_DEFAULT
}
// Whole days from today (NZ date) to launch day; 0 on the day, negative after it.
export function daysToGo(today: string, launch: string): number {
  return Math.round((Date.parse(launch + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000)
}

// Every step, in order. Manual keys are stable: they are what the database stores.
export function buildChecklist(env: Env, facts: Facts, ticks: Record<string, Tick>): Section[] {
  const t = (key: string): Tick => ticks[key] ?? { done: false, by: null, at: null }
  const stripe = env.STRIPE_SECRET_KEY ?? ''
  const site = (env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/$/, '')
  const from = env.RESEND_FROM ?? ''
  const sms = (env.SMS_PROVIDER ?? '').toLowerCase()
  const live = facts.liveClubs
  const all = (list: string[]) => live.length > 0 && live.every(s => list.includes(s))
  const m = (key: string, title: string, detail: string, link?: Item['link']): Item => ({ key, title, detail, link, tick: t(key) })
  const a = (key: string, title: string, state: 'on' | 'warn' | 'off', detail: string, link?: Item['link']): Item => ({ key, title, detail, link, auto: state })
  return [
    { title: 'Company and money', items: [
      m('company', 'Register Forge Ripple Holdings Limited', 'Companies Office: company name, directors and shareholders.', { href: 'https://www.companiesoffice.govt.nz/', label: 'Companies Office' }),
      m('gst', 'Register for GST', 'With IRD once the company number arrives.', { href: 'https://www.ird.govt.nz/gst', label: 'IRD' }),
      m('bank', 'Open a business bank account', 'In the company’s name, for PadelTech’s fees.'),
      m('stripe-company', 'Stripe account in the company’s name', 'Business details and the new bank account in Stripe.', { href: 'https://dashboard.stripe.com/settings/account', label: 'Stripe' }),
      a('stripe-live', 'Live payments switched on', stripe.startsWith('sk_live_') ? 'on' : stripe ? 'warn' : 'off', stripe.startsWith('sk_live_') ? 'Real cards are charged.' : 'Still in test mode: swap in the live Stripe keys in Vercel.'),
      a('stripe-hook', 'Payment confirmations', onOff(!!env.STRIPE_WEBHOOK_SECRET), env.STRIPE_WEBHOOK_SECRET ? 'Stripe tells the app when a payment goes through.' : 'Add the live webhook secret in Vercel.'),
    ] },
    { title: 'Address and email', items: [
      m('domain', 'Buy padeltech.co.nz', 'Any .nz registrar.'),
      m('domain-vercel', 'Point padeltech.co.nz at the site', 'Vercel → Project → Domains, then the two records at the registrar.', { href: 'https://vercel.com/dashboard', label: 'Vercel' }),
      a('site', 'Site address in emails and texts', site && !/vercel\.app/.test(site) ? 'on' : 'warn', site && !/vercel\.app/.test(site) ? site : 'Still the vercel.app address: change NEXT_PUBLIC_APP_URL.'),
      a('emails', 'Emails send', onOff(!!env.RESEND_API_KEY), env.RESEND_API_KEY ? 'Booking and reminder emails go out.' : 'Add the Resend key in Vercel.'),
      a('email-from', 'Emails come from @padeltech.co.nz', /@padeltech\.co\.nz>?\s*$/i.test(from) ? 'on' : 'warn', /@padeltech\.co\.nz>?\s*$/i.test(from) ? from : 'Add the domain in Resend, then set RESEND_FROM.'),
      m('support', 'Support inbox working', 'support@padeltech.co.nz is on the Contact page: set up the mailbox and check mail arrives (store reviewers may write to it).'),
    ] },
    { title: 'Site', items: [
      a('jobs', 'Scheduled jobs', facts.clock?.state ?? 'off', facts.clock?.detail ?? 'Not checked yet.'),
      a('alerts', 'Phone alerts', onOff(!!(env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)), env.VAPID_PRIVATE_KEY ? 'Players who allow alerts get them.' : 'Add the VAPID keys.'),
      a('texts', 'Reminder texts (optional)', sms && sms !== 'log' ? 'on' : 'warn', sms && sms !== 'log' ? 'Texts are sent.' : 'Off: reminders go by app and email.'),
      a('sentry', 'Error reports', onOff(!!env.NEXT_PUBLIC_SENTRY_DSN), env.NEXT_PUBLIC_SENTRY_DSN ? 'You hear about errors before players do.' : 'Add NEXT_PUBLIC_SENTRY_DSN from Sentry.'),
      a('google', 'Continue with Google', env.NEXT_PUBLIC_GOOGLE_SIGNIN === 'on' ? 'on' : 'warn', env.NEXT_PUBLIC_GOOGLE_SIGNIN === 'on' ? 'One-tap sign-up is on.' : 'Off: players sign up by email.'),
    ] },
    { title: 'Plans and backups', items: [
      m('vercel-pro', 'Vercel Pro', 'Needed for a business site; more room for busy evenings.', { href: 'https://vercel.com/pricing', label: 'Vercel' }),
      m('supabase-pro', 'Supabase Pro with daily backups', 'So bookings can be restored if anything goes wrong.', { href: 'https://supabase.com/pricing', label: 'Supabase' }),
      m('repo-private', 'Make the code private on GitHub', 'GitHub → Settings → Danger zone → Change visibility.'),
    ] },
    { title: 'Legal pages', items: [
      m('terms', 'Terms and privacy name the company', 'Forge Ripple Holdings Limited and its address on both pages.', { href: '/terms', label: 'Terms' }),
      m('refunds', 'Refund policy read through', 'The cancel rules players see match what clubs agreed.'),
      m('club-terms', 'Pilot club has signed the club terms', 'Fees, payouts and who handles refunds.'),
    ] },
    { title: 'Pilot club', items: [
      a('club-live', 'Club is live', live.length ? 'on' : 'off', live.length ? `${live.length} ${live.length === 1 ? 'club is' : 'clubs are'} live.` : 'Switch the pilot club on in Clubs and fees.', { href: '/platform', label: 'Clubs and fees' }),
      a('club-stripe', 'Club can take card payments', all(facts.stripeReady) ? 'on' : 'warn', all(facts.stripeReady) ? 'Stripe is connected.' : 'The club finishes Stripe set-up in Club settings → Payouts.'),
      a('club-courts', 'Courts set up', all(facts.pricedClubs) ? 'on' : 'warn', all(facts.pricedClubs) ? 'Courts are listed and bookable.' : 'Add courts in Club settings.'),
      a('club-team', 'Club team invited', all(facts.teamClubs) ? 'on' : 'warn', all(facts.teamClubs) ? 'Someone at the club can log in.' : 'Invite the owner or a manager.'),
      m('posters', 'Posters printed and up', 'From the Starter pack.', { href: '/admin/starter', label: 'Starter pack' }),
      m('real-test', 'A real booking and refund, end to end', 'Pay with a real card on the live site, then cancel and check the refund lands.'),
    ] },
  ]
}

export const allItems = (s: Section[]) => s.flatMap(x => x.items)
export const isDone = (i: Item) => (i.auto ? i.auto === 'on' : !!i.tick?.done)
export const manualKeys = () => allItems(buildChecklist({}, { liveClubs: [], stripeReady: [], teamClubs: [], pricedClubs: [] }, {})).filter(i => !i.auto).map(i => i.key)
