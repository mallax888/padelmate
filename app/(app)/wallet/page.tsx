import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { syncClubs } from '@/lib/clubs-sync'
import { currencyForVenueSlug } from '@/lib/currency'
import { liveClubSlugs } from '@/lib/live-clubs'
import { loadPacks, walletClubs, walletHistory } from '@/lib/wallet-server'
import WalletView from '@/components/wallet/WalletView'

export const metadata = { title: 'Padel Wallet' }
export const dynamic = 'force-dynamic'

// The player's credit at each club (gift cards, packs, money back, from a mate), and everything that has happened to it.
export default async function WalletPage() {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/wallet')
  const { data: { session } } = await supabase.auth.getSession()
  const admin = createAdminClient() as any, me = session!.user.id
  const { data: profile } = await admin.from('profiles').select('home_venue_slug').eq('id', me).maybeSingle()
  const [clubs, history, live] = await Promise.all([walletClubs(admin, me, profile?.home_venue_slug ?? null), walletHistory(admin, me), liveClubSlugs()])
  const packs = await loadPacks(admin, clubs.map(c => c.slug).filter(s => live.includes(s)))

  // People you've shared a court with lately, for one-tap sending.
  const { data: with1 } = await admin.from('booking_splits').select('user_id, invited_by, created_at').or(`user_id.eq.${me},invited_by.eq.${me}`).order('created_at', { ascending: false }).limit(60)
  const ids = Array.from(new Set<string>(((with1 ?? []) as any[]).map(s => (s.user_id === me ? s.invited_by : s.user_id)).filter((x: string | null) => x && x !== me))).slice(0, 4)
  const { data: people } = ids.length ? await admin.from('profiles').select('id, full_name, nickname').in('id', ids) : { data: [] }
  const mates = ids.map(id => ((people ?? []) as any[]).find(p => p.id === id)).filter(Boolean).map((p: any) => ({ id: p.id as string, name: (p.full_name || p.nickname || 'Player') as string }))

  return <WalletView clubs={clubs.map(c => ({ ...c, currency: currencyForVenueSlug(c.slug), packs: packs[c.slug] ?? [] }))} history={history} mates={mates} />
}
