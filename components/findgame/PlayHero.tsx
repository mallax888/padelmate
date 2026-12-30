// The top of Play: join a game below, or start your own. A game the app found for four players before matching was switched
// off still says it's ready, so nobody misses it.
import Link from 'next/link'
import PageHero, { LIME } from '@/components/ui/PageHero'
import { levelNumber } from '@/lib/matchmaking'

const BUTTON = 'rounded-[14px] w-full md:w-auto md:px-8 inline-flex items-center justify-center text-[15px] font-black whitespace-nowrap'

export default function PlayHero({ waiting, rating }: { /** A found game waiting for their answer. */ waiting: string | null; rating: number | null }) {
  const cta = (href: string, label: string, testId: string) => <Link href={href} data-testid={testId} className={BUTTON} style={{ minHeight: 50, background: LIME, color: '#17240a' }}>{label}</Link>
  return (
    <PageHero kicker={rating !== null ? <span data-testid="your-level">Play · Your level {levelNumber(rating)}</span> : 'Play'} title={['Who\u2019s up for a game']} end="?" lead="Join one below, or start your own." className="mb-5" testId="play-hero" tight
      aside={<div className="flex justify-end">{cta('/book?open=1', 'Start a game', 'start-open-game')}</div>}>
      <div className="md:hidden">{cta('/book?open=1', 'Start a game', 'start-open-game-phone')}</div>
      {waiting && <Link href={`/find-a-game/match/${waiting}`} data-testid="fmg-card" data-state="offered" className="mt-3 rounded-[14px] px-4 flex items-center justify-between gap-3 text-[14.5px] font-extrabold" style={{ minHeight: 50, background: 'rgba(255,255,255,.14)' }}><span>Your game is ready. Say you&apos;re in.</span><span aria-hidden>›</span></Link>}
    </PageHero>
  )
}
