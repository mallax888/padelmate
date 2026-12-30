'use client'

import { useEffect, useState } from 'react'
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
import { NumTile, SectionLabel, cardStyle } from '@/components/ui/BoardBits'
import PageHero, { HERO_BG, LIME } from '@/components/ui/PageHero'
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
}: {
  // The last day of the plan they're on ("12 Jan"), when there is one.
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

  const currentTier = profile?.membership_tier ?? 'casual'
  const currentMem = planOf(plans, currentTier)
  // The same derivation the two checkout routes use, so nothing on this page
  // can quote a price the card isn't then charged.
  const memberCurrency = currencyForVenueSlug((profile as any)?.home_venue_slug)

  // Paid upgrades finish with a redirect back from Stripe rather than
  // resolving synchronously, so the "welcome" prompt fires off the
  // ?payment=success param (and the freshly-reloaded profile) instead of
  // straight out of handleUpgrade.
  useEffect(() => {
    if (searchParams.get('payment') === 'success' && currentTier !== 'casual') {
      setShowBookingPrompt(currentMem.name)
      router.replace('/membership')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleUpgrade = async (tier: string) => {
    if (tier === currentTier) return
    if (tier === 'casual' && until && !(await ask({ label: 'Your plan', title: 'Switch to Casual now?', body: `Your ${currentMem.name} plan runs until ${until}. It ends by itself then and you won't be charged again. If you switch now you lose the time you have left, and it isn't refunded.`, action: 'Switch to Casual', keep: 'Keep my plan' }))) return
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

  return (
    <div style={{ userSelect: 'none' }}>
      {/* Current plan in the big blue header, with credits and booking window as two tiles */}
      <PageHero testId="plan-hero" kicker="Your plan" title={[currentMem.name]}
        lead={`${currentMem.discountPercent > 0 ? `${currentMem.discountPercent}% off courts${clubName ? ` at ${clubName}` : ''}` : 'Normal court prices'} · book ${BOOK_AHEAD_WEEKS} weeks ahead${until ? ` · until ${until}` : ''}`}>
        <span className="sr-only" data-testid="current-plan-name">{currentMem.name}</span>
        {showCredits && (
          <div className="grid grid-cols-2 gap-2.5">
            {([[String(profile?.credits ?? 0), 'session credits', 'credits'], [String(BOOK_AHEAD_WEEKS), 'weeks ahead', 'days-ahead']] as const).map(([big, small, id]) => (
              <div key={id} className="rounded-[16px] px-3.5 py-3" style={{ background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.18)' }}>
                <div className="text-[26px] font-black leading-none" data-testid={id}>{big}</div>
                <div className="text-[12px] font-semibold mt-1" style={{ color: '#d6e4ff' }}>{small}</div>
              </div>
            ))}
          </div>
        )}
      </PageHero>

      {giftLines.length > 0 && (
        <div className="mb-6">
          <GiftBalances lines={giftLines} />
          <a href="/wallet" className="inline-block text-[12.5px] font-bold mt-2" style={{ color: 'var(--brand-primary-text)' }}>Padel Wallet ›</a>
        </div>
      )}

      {savings && (
        <div className="rounded-[20px] px-4 py-3.5 mb-6" data-testid="plan-savings"
          style={savings.best ? { background: 'linear-gradient(180deg, rgba(31,154,95,.14), rgba(31,154,95,.04))', border: '1px solid rgba(31,154,95,.45)' } : cardStyle}>
          <div className="text-[13.5px]" style={{ color: 'var(--text-muted)' }}>
            You booked <b style={{ color: 'var(--text-primary)' }}>{savings.count} {savings.count === 1 ? 'court' : 'courts'}</b> in the last month ({formatPrice(savings.paid, memberCurrency)}).
          </div>
          {savings.best ? (
            <div className="text-[15px] font-black mt-0.5" style={{ color: 'var(--go-text)' }} data-testid="plan-savings-best">
              On {savings.best.name} you&apos;d have paid {formatPrice(savings.best.cost, memberCurrency)} ({formatPrice(savings.best.saving, memberCurrency)} less, fee included).
            </div>
          ) : (
            <div className="text-[14px] font-extrabold mt-0.5" style={{ color: 'var(--text-primary)' }}>{currentMem.name} was your cheapest plan for how you played.</div>
          )}
        </div>
      )}

      {/* Plan cards */}
      <SectionLabel>{clubName ? `Plans at ${clubName}` : 'Plans'}</SectionLabel>
      {clubName && (
        <p className="text-xs mb-3 -mt-1 ml-0.5" style={{ color: 'var(--text-muted)' }}>
          A plan&apos;s discount and booking window apply at {clubName}. At other clubs you pay their normal court price.
        </p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        {plans.filter(p => p.active || p.key === currentTier).map(mem => {
          const isCurrent = currentTier === mem.key
          const popular = mem.featured && !isCurrent
          return (
            <div key={mem.key} className="relative flex flex-col rounded-[20px] p-5" data-testid="plan-card" data-current={isCurrent ? 'yes' : undefined}
              style={{ ...cardStyle, ...(isCurrent ? { background: 'var(--bg-surface)', boxShadow: 'inset 0 0 0 999px rgba(212,245,60,.09), var(--shadow-float)', border: '1.5px solid var(--lime-text)' } : { border: `1px solid ${popular ? 'var(--brand-primary)' : 'var(--border)'}` }) }}>
              {popular && (
                <div className="absolute -top-3 left-4 text-[10.5px] px-2.5 py-1 rounded-full whitespace-nowrap font-black uppercase"
                  style={{ background: 'var(--brand-primary)', color: 'var(--brand-primary-on)', letterSpacing: '0.06em' }}>
                  Most popular
                </div>
              )}
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-[16px] font-black" style={{ color: 'var(--text-primary)' }}>{mem.name}</div>
                <div className="text-[24px] price-figure" style={{ color: mem.price === 0 ? 'var(--text-primary)' : 'var(--lime-text)' }} data-testid="plan-price">
                  {mem.price === 0 ? 'Free' : formatPrice(mem.price, memberCurrency)}
                  <span className="text-[12px] font-semibold" style={{ color: 'var(--text-muted)' }}>{mem.price !== 0 ? '/month' : ''}</span>
                </div>
              </div>
              <ul className="space-y-1 mt-2.5 flex-1">
                {planLines(mem).map(f => (
                  <li key={f} className="text-[13px] flex items-start gap-2" style={{ color: 'var(--text-muted)' }}>
                    <span className="shrink-0 font-black" style={{ color: 'var(--go-text)' }}>✓</span>{f}
                  </li>
                ))}
              </ul>
              {isCurrent ? (
                <button
                  className={isCurrent ? 'btn-main btn-main-quiet mt-4' : 'btn-main btn-main-lime mt-4'}
                  disabled={isCurrent || upgrading}
                  style={{
                    cursor: isCurrent ? 'default' : 'pointer',
                    // Your plan: a quiet lime-edged pill, matching the card's lime edge.
                    background: isCurrent ? 'transparent' : undefined,
                    color: isCurrent ? 'var(--lime-text)' : undefined,
                    borderColor: isCurrent ? 'var(--lime-text)' : undefined,
                    borderRadius: 999,
                    boxShadow: 'none',
                    opacity: 1,
                  }}
                  onClick={() => handleUpgrade(mem.key)}
              >
                  {isCurrent ? '✓ Your plan' : `Choose ${mem.name}`}
                </button>
              ) : (
                <PayButton className="mt-4" label={mem.price === 0 ? `Choose ${mem.name}` : 'Pay'} ariaLabel={`Choose ${mem.name}`} amount={mem.price === 0 ? null : formatPrice(mem.price, memberCurrency)} onClick={() => handleUpgrade(mem.key)} disabled={upgrading} testId="plan-pay" />
              )}
            </div>
          )
        })}
      </div>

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
