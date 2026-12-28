'use client'
// Money is coming back: into the Padel Wallet (picked) or back to the card. Used when a game is cancelled in time, or moves
// to a cheaper one.
import PickRow from '@/components/wallet/PickRow'
import { CardIcon, WalletIcon } from '@/components/ui/Icons'

export type MoneyTo = 'wallet' | 'card'
export default function MoneyBack({ to, onPick, club, partCard }: { to: MoneyTo; onPick: (to: MoneyTo) => void; club: string; /** Only this much was paid by card; the rest was credit. */ partCard?: string | null }) {
  return (
    <div role="radiogroup" aria-label="Where should the money go?" className="mt-3" data-testid="money-back">
      <PickRow on={to === 'wallet'} onClick={() => onPick('wallet')} icon={<WalletIcon size={21} />} title="Padel Wallet" sub={`Ready now. Comes off your next booking at ${club}. Lasts a year.`} testId="money-wallet" />
      <PickRow on={to === 'card'} onClick={() => onPick('card')} icon={<CardIcon size={21} />} title="Back to my card" sub={partCard ? `${partCard} to your card in 5 to 10 working days. The rest was wallet credit and goes back there.` : 'Takes 5 to 10 working days.'} testId="money-card" />
    </div>
  )
}
