'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import { cn, formatDateWithYear } from '@/lib/utils'
// Memberships and credit packs are one price list held in NZD, sold in three
// countries. Every figure on this page therefore goes through
// localPriceFromNzd + the member's own currency, exactly as the two checkout
// routes compute the charge -- the price shown and the price billed have to
// be the same number.
import { formatPrice, currencyForVenueSlug, localPriceFromNzd } from '@/lib/currency'
import type { Profile, CreditTransaction } from '@/types/database'
import { BOOK_AHEAD_WEEKS, planLines, planOf, type Plan } from '@/lib/plan-rules'
import { CREDIT_PACKS, PACKS_ON_SALE } from '@/lib/creditPacks'
import type { SavingsLine } from '@/lib/plan-savings'
import { NumTile, SectionLabel } from '@/components/ui/BoardBits'
import { BlueCard, FigureRow, Rows, Section, SURFACE, blueWords } from '@/components/ui/PageParts'
import type { Renewal } from '@/lib/plan-renewal'
import { HERO_BG, LIME } from '@/components/ui/PageHero'
import Sheet from '@/components/ui/Sheet'
import { ask } from '@/components/ui/AskHost'
import { BallIcon } from '@/components/ui/Icons'
import PayButton from '@/components/ui/PayButton'
import { GiftBalances, type WalletLine } from '@/components/gift/GiftWallet'

export default function MembershipPanel({
  profile,
  transactions,
  plans,
  clubName = null,
  savings = null,
  giftLines = [],
  until = null,
  renewal = null,
  renewed = null,
}: {
  // The plan is in its last week, or ran out in the last week (lib/plan-renewal.ts).
  renewal?: Renewal | null
  // Just back from paying to renew: done, with the days that were kept, or still waiting for the payment to land.
  renewed?: { kept: number } | 'waiting' | null
  // The last day of the plan they're on ("12 January"), when there is one.
  until?: string | null
  // Gift credit, per club (gift cards added to this account).
  giftLines?: WalletLine[]
  profile: Profile
  transactions: CreditTransaction[]
  // The plans the member's home club offers, and that club's name.
  plans: Plan[]
  clubName?: string | null
  // What another plan would have cost over the last month, from the member's own bookings.
  savings?: SavingsLine | null
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [selectedPack, setSelectedPack] = useState<string | null>(null)
  const [upgrading, setUpgrading] = useState(false)
  const [purchasing, setPurchasing] = useState(false)
  const [showBookingPrompt, setShowBookingPrompt] = useState<string | null>(null)
  const [looking, setLooking] = useState<Plan | null>(null) // a plan tapped in the list, open in a pop-up
  const tries = useRef(0)

  const currentTier = profile?.membership_tier ?? 'casual'
  const currentMem = planOf(plans, currentTier)
  // The same derivation the two checkout routes use, so nothing on this page
  // can quote a price the card isn't then charged.
  const memberCurrency = currencyForVenueSlug((profile as any)?.home_venue_slug)

  // Paid plans finish with a redirect back from Stripe, and Stripe tells us about the payment separately, sometimes a few
  // seconds later. So the page looks again until the plan (or the new end date) is on record, then says so.
  const paidFor = searchParams.get('payment') === 'success', wanted = searchParams.get('plan')
  const landed = renewed ? renewed !== 'waiting' : currentTier !== 'casual' && (!wanted || wanted === currentTier)
  useEffect(() => {
    if (!paidFor) return
    if (landed) {
      if (!renewed) { setShowBookingPrompt(currentMem.name); router.replace('/membership') }
      return
    }
    const t = setInterval(() => { if (++tries.current > 15) { clearInterval(t); return } router.refresh() }, 2000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paidFor, landed])

  const handleUpgrade = async (tier: string) => {
    if (tier === currentTier && renewal?.key !== tier) return
    if (tier === 'casual' && until && !(await ask({ label: 'Your plan', title: 'Switch to Casual now?', body: `Your ${currentMem.name} plan runs until ${until}. It ends by itself then and you won't be charged again. If you switch now you lose the time you have left, and it isn't refunded.`, action: 'Switch to Casual', keep: 'Keep it' }))) return
    setUpgrading(true)
    if (tier === 'casual') {
      const res = await fetch('/api/membership/downgrade', { method: 'POST' }).catch(() => null)
      const data = await res?.json().catch(() => ({})) ?? {}
      if (!res?.ok) {
        toast.error(data.error ?? 'Could not switch your plan. Check your connection and try again.')
      } else {
        toast.success('Switched to Casual.')
        router.refresh()
      }
      setUpgrading(false)
      return
    }
    const res = await fetch('/api/checkout-membership', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planKey: tier }),
    }).catch(() => null)
    const data = await res?.json().catch(() => ({})) ?? {}
    if (!res?.ok || !data.url) {
      toast.error(data.error ?? 'Could not open the payment page. Check your connection and try again.')
      setUpgrading(false)
      return
    }
    window.location.href = data.url
  }

  const handlePurchase = async () => {
    if (!selectedPack) return
    setPurchasing(true)
    try {
      const res = await fetch('/api/checkout-credits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packId: selectedPack }),
      })
      const data = await res.json()
      if (data.url) {
        window.location.href = data.url
      } else {
        toast.error(data.error || 'Could not start checkout — please try again.')
        setPurchasing(false)
      }
    } catch (e) {
      toast.error('Could not start checkout — please try again.')
      setPurchasing(false)
    }
  }

  const showCredits = PACKS_ON_SALE || (profile?.credits ?? 0) > 0
  const money = (n: number) => formatPrice(n, memberCurrency)
  const ending = renewal?.state === 'ending' && !renewed ? renewal : null, ended = renewal?.state === 'ended' && !renewed ? renewal : null
  const shown = plans.filter(p => p.active || p.key === currentTier)
  const offer = ending ?? ended
  const main = { color: 'var(--text-primary)' } as const, quiet = { color: 'var(--text-muted)' } as const

  return (
    <div style={{ userSelect: 'none' }}>
      <BlueCard testId="plan-hero">
        <p className="text-[13.5px] font-bold" style={blueWords}>Your plan</p>
        <h1 className="page-title" style={{ color: '#fff', marginTop: 2 }}>{currentMem.name}</h1>
        <span className="sr-only" data-testid="current-plan-name">{currentMem.name}</span>
        <p className="text-[14.5px] font-semibold mt-1.5" style={blueWords}>{currentMem.discountPercent > 0 ? `${currentMem.discountPercent}% off courts${clubName ? ` at ${clubName}` : ''}` : 'Normal court prices'}, book {BOOK_AHEAD_WEEKS} weeks ahead</p>
        {ending ? <span className="inline-block rounded-full px-3 py-1 mt-3 text-[13px] font-black" style={{ background: LIME, color: '#17240a' }} data-testid="plan-left">{ending.days < 2 ? `Ends ${ending.day}` : `${ending.days} days left, ends ${ending.day}`}</span>
          : until && <p className="text-[15px] font-bold mt-3" style={{ color: '#fff' }} data-testid="plan-until">Runs until {until}</p>}
        {showCredits && (
          <div className="rounded-[16px] px-3.5 py-3 mt-3.5 inline-block" style={{ background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.18)' }}>
            <div className="text-[26px] font-black leading-none" data-testid="credits">{profile?.credits ?? 0}</div>
            <div className="text-[12px] font-semibold mt-1" style={blueWords}>session credits</div>
          </div>
        )}
      </BlueCard>

      {renewed && (
        <Rows className="mt-3.5" testId="plan-renewed">
          <div className="flex items-center gap-3.5 px-4 py-3.5" role="status">
            <span aria-hidden className="shrink-0 grid place-items-center rounded-full text-[14px] font-black text-white" style={{ width: 30, height: 30, background: renewed === 'waiting' ? 'var(--bg-raised)' : '#1f9a5f' }}>{renewed === 'waiting' ? '…' : '✓'}</span>
            <span className="min-w-0"><span className="block text-[15.5px] font-bold" style={main}>{renewed === 'waiting' ? 'Checking your payment' : 'You’re renewed'}</span>
              <span className="block text-[13px] mt-0.5" style={quiet}>{renewed === 'waiting' ? 'Your plan updates here in a moment. No need to pay again.' : renewed.kept > 0 ? `One more month, and your ${renewed.kept} ${renewed.kept === 1 ? 'day is' : 'days are'} kept.` : 'One more month.'}</span></span>
          </div>
        </Rows>
      )}

      {offer && (
        <Section title={ended ? `Your ${ended.plan} plan has ended` : offer.price === null ? `Your ${offer.plan} plan is ending` : 'Renew for another month'} testId="plan-renew">
          <div className="rounded-[18px] px-4 py-4" style={SURFACE}>
            {offer.price === null ? <p className="text-[14.5px] leading-relaxed" style={main}>{clubName ?? 'Your club'} no longer sells the {offer.plan} plan. Pick another below, or play at the normal price.</p> : <>
              <p className="text-[14.5px] leading-relaxed" style={main} data-testid="renew-line">{ended ? <>Courts are back to the normal price. Another month runs until <span className="whitespace-nowrap">{offer.until}</span>.</> : offer.days > 0 ? <><b>You keep your {offer.days} {offer.days === 1 ? 'day' : 'days'},</b> so it runs until <span className="whitespace-nowrap">{offer.until}</span>.</> : <>It runs until <span className="whitespace-nowrap">{offer.until}</span>.</>}</p>
              <PayButton className="mt-3.5" label={ended ? 'Get it back' : 'Renew'} amount={money(offer.price)} onClick={() => handleUpgrade(offer.key)} busy={upgrading} testId="plan-renew-pay" />
              <p className="text-[13px] text-center mt-2.5" style={quiet}>One payment. It never renews by itself.</p>
            </>}
          </div>
        </Section>
      )}

      {giftLines.length > 0 && (
        <div className="mt-5">
          <GiftBalances lines={giftLines} />
          <a href="/wallet" className="inline-block text-[13px] font-bold mt-2" style={{ color: 'var(--brand-primary-text)' }}>Padel Wallet ›</a>
        </div>
      )}

      {/* The last 30 days in plain sums, and an honest word when another plan would have cost less. */}
      {savings && (
        <Section title="Your last 30 days" testId="plan-savings">
          <Rows>
            <FigureRow label={`${savings.count} ${savings.count === 1 ? 'game' : 'games'}`} sub={clubName ? `At ${clubName}` : undefined} value={money(savings.paid)} />
            {savings.saved > 0 && <FigureRow testId="plan-saved" label="Your plan saved you" sub="Off the normal price" value={<span style={{ color: 'var(--go-text)' }}>{money(savings.saved)}</span>} />}
            {currentMem.price > 0 && <FigureRow label="A month of your plan" value={money(currentMem.price)} />}
            {savings.best ? <FigureRow testId="plan-savings-best" label={`${savings.best.name} would have cost`} sub={`${money(savings.best.cost)}${savings.best.key === 'casual' ? '' : ' with the plan'}, not ${money(savings.currentCost)}`} value={`${money(savings.best.saving)} less`} />
              : <div className="px-4 py-3 text-[13.5px]" style={quiet}>{currentMem.name} was the cheapest plan for how you played.</div>}
          </Rows>
        </Section>
      )}

      {/* The plans: a list to tap on a phone, side by side on a computer. */}
      <Section title={offer && !ended ? 'Or change plan' : clubName ? `Plans at ${clubName}` : 'Plans'}>
        {clubName && <p className="text-[13px] mb-3 px-1 -mt-1" style={quiet}>A plan&apos;s discount is for {clubName}. At other clubs you pay their normal price.</p>}
        <Rows className="sm:hidden" testId="plan-list">
          {shown.filter(m => !offer || ended || m.key !== currentTier).map(m => { const mine = m.key === currentTier; return (
            <button key={m.key} type="button" onClick={() => setLooking(m)} data-testid="plan-row" data-current={mine ? 'yes' : undefined} className="w-full text-left flex items-center gap-3 px-4 py-2.5" style={{ minHeight: 60 }}>
              <span className="flex-1 min-w-0"><span className="block text-[15px] font-bold" style={main}>{m.name}{mine && <span className="text-[12.5px] font-bold ml-2" style={{ color: 'var(--lime-text)' }}>Your plan</span>}</span><span className="block text-[12.5px] mt-0.5" style={quiet}>{planLines(m)[0]}</span></span>
              <span className="price-figure text-[15.5px]" style={main} data-testid="plan-price">{m.price === 0 ? 'Free' : money(m.price)}</span>
              <span aria-hidden className="text-[20px] leading-none" style={{ color: 'var(--text-subtle)' }}>›</span>
            </button>) })}
        </Rows>
        <div className="hidden sm:grid sm:grid-cols-3 gap-4">
          {shown.map(mem => {
            const isCurrent = currentTier === mem.key
            return (
              <div key={mem.key} className="flex flex-col rounded-[20px] p-5" data-testid="plan-card" data-current={isCurrent ? 'yes' : undefined}
                style={{ ...SURFACE, ...(isCurrent ? { boxShadow: 'inset 0 0 0 999px rgba(212,245,60,.09)', border: '1.5px solid var(--lime-text)' } : {}) }}>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-[16px] font-black" style={main}>{mem.name}</div>
                  <div className="text-[24px] price-figure" style={main} data-testid="plan-price">{mem.price === 0 ? 'Free' : money(mem.price)}<span className="text-[12px] font-semibold" style={quiet}>{mem.price !== 0 ? '/month' : ''}</span></div>
                </div>
                <PlanLines plan={mem} />
                {isCurrent
                  ? <div className="mt-4 rounded-[16px] grid place-items-center text-[14.5px] font-extrabold" style={{ minHeight: 60, border: '1.5px solid var(--lime-text)', color: 'var(--lime-text)' }}>✓ Your plan</div>
                  : <PayButton className="mt-4" label={mem.price === 0 ? `Choose ${mem.name}` : 'Pay'} ariaLabel={`Choose ${mem.name}`} amount={mem.price === 0 ? null : money(mem.price)} onClick={() => handleUpgrade(mem.key)} disabled={upgrading} testId="plan-pay" />}
              </div>
            )
          })}
        </div>
      </Section>
      {looking && (
        <Sheet label="Plan" title={looking.name} sub={looking.price === 0 ? 'Free' : `${money(looking.price)} a month, one payment at a time`} onClose={() => setLooking(null)} testId="plan-sheet" cancelText="Close">
          <PlanLines plan={looking} />
          {looking.key === currentTier
            ? <p className="text-[14.5px] font-bold mt-4" style={{ color: 'var(--lime-text)' }}>✓ This is your plan{until ? `, until ${until}` : ''}</p>
            : <PayButton className="mt-5" label={looking.price === 0 ? `Choose ${looking.name}` : 'Pay'} ariaLabel={`Choose ${looking.name}`} amount={looking.price === 0 ? null : money(looking.price)} onClick={() => { const k = looking.key; if (looking.price === 0) setLooking(null); void handleUpgrade(k) }} disabled={upgrading} testId="plan-pay" />}
        </Sheet>
      )}

      {/* Credit packs */}
      {PACKS_ON_SALE && (<>
      <SectionLabel>Session packs</SectionLabel>
      <p className="text-[13px] mb-3 -mt-1 ml-0.5" style={{ color: 'var(--text-muted)' }}>
        Pre-buy sessions at a discount — use any time, on any court
      </p>
      <div className="grid grid-cols-3 gap-4 mb-4">
        {CREDIT_PACKS.map(pack => {
          const isSelected = selectedPack === pack.id
          return (
            <div
              key={pack.id}
              onClick={() => setSelectedPack(isSelected ? null : pack.id)}
              className="cursor-pointer text-center transition-all rounded-[20px] p-4 flex flex-col items-center" data-testid="pack" data-picked={isSelected ? 'yes' : undefined}
              style={{
                background: 'var(--bg-surface)',
                border: isSelected ? '1.5px solid var(--lime-text)' : '1px solid var(--border)',
                boxShadow: isSelected ? 'inset 0 0 0 999px rgba(212,245,60,.12), var(--shadow-float)' : 'var(--shadow-float)',
              }}
            >
              <NumTile top="PACK" big={pack.sessions} size={44} />
              <div className="font-black text-[15px] mt-2" style={{ color: 'var(--text-primary)' }}>
                {formatPrice(localPriceFromNzd(pack.priceNzd, memberCurrency), memberCurrency)}
              </div>
              {pack.save && (
                <div className="text-xs mt-0.5 font-bold" style={{ color: 'var(--go-text)' }}>{pack.save}</div>
              )}
            </div>
          )
        })}
      </div>

      {selectedPack && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-6">
          <div className="flex-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            {CREDIT_PACKS.find(p => p.id === selectedPack)?.sessions} sessions for{' '}
            {formatPrice(localPriceFromNzd(CREDIT_PACKS.find(p => p.id === selectedPack)?.priceNzd ?? 0, memberCurrency), memberCurrency)}
          </div>
          <div className="w-full sm:w-[320px] shrink-0"><PayButton amount={formatPrice(localPriceFromNzd(CREDIT_PACKS.find(p => p.id === selectedPack)?.priceNzd ?? 0, memberCurrency), memberCurrency)} onClick={handlePurchase} busy={purchasing} testId="pack-pay" /></div>
        </div>
      )}

      </>)}

      {/* Transaction history */}
      {transactions.length > 0 && (
        <div>
          <SectionLabel>Credit history</SectionLabel>
          <div className="rounded-2xl overflow-hidden"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  <th className="text-left px-4 py-2.5 text-xs font-medium" style={{ color: 'var(--text-subtle)' }}>Date</th>
                  <th className="text-left px-4 py-2.5 text-xs font-medium" style={{ color: 'var(--text-subtle)' }}>Description</th>
                  <th className="text-right px-4 py-2.5 text-xs font-medium" style={{ color: 'var(--text-subtle)' }}>Credits</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map(tx => (
                  <tr key={tx.id}
                    className="last:border-0 transition-colors"
                    style={{ borderBottom: '1px solid var(--border)' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-raised)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                  >
                    <td className="px-4 py-2.5 text-xs" style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                      {formatDateWithYear(tx.created_at)}
                    </td>
                    <td className="px-4 py-2.5" style={{ color: 'var(--text-primary)', userSelect: 'text' }}>
                      {tx.description}
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium"
                      style={{ color: tx.amount > 0 ? 'var(--label-blue)' : 'var(--text-muted)' }}>
                      {tx.amount > 0 ? '+' : ''}{tx.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Booking prompt after upgrade */}
      {showBookingPrompt && (
        <Sheet label="Membership" title={`Welcome to ${showBookingPrompt}`} showTitle={false} onClose={() => setShowBookingPrompt(null)} cancelText="Later" action="Book a court" onAction={() => router.push('/book')} testId="plan-welcome">
          <div className="rounded-[22px] px-5 py-6 mt-3" style={{ background: HERO_BG, color: '#ffffff' }}>
            <BallIcon size={40} />
            <div className="text-[34px] font-black leading-[1.05] mt-3.5" style={{ letterSpacing: '-0.03em' }}>Welcome to<br />{showBookingPrompt}<span style={{ color: LIME }}>.</span></div>
            <p className="text-[14px] mt-2.5" style={{ color: '#d6e4ff' }}>Your new perks are on now.</p>
          </div>
        </Sheet>
      )}
    </div>
  )
}

const PlanLines = ({ plan }: { plan: Plan }) => (
  <ul className="space-y-1.5 mt-3 flex-1">
    {planLines(plan).map(f => <li key={f} className="text-[14px] flex items-start gap-2" style={{ color: 'var(--text-muted)' }}><span className="shrink-0 font-black" style={{ color: 'var(--go-text)' }}>✓</span>{f}</li>)}
  </ul>
)
