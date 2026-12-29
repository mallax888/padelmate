// The top of Play: the two things you can do (we find you a game, or you start one) and your level. While we're looking,
// or once there's a game for you, the words and the lime button say so.
import Link from 'next/link'
import type { MineView } from '@/lib/find-game-server'
import PageHero, { LIME } from '@/components/ui/PageHero'
import { levelNumber, reliabilityOf } from '@/lib/matchmaking'
import { skillLabelForRating } from '@/lib/skill-levels'

const pos = (r: number) => Math.min(Math.max(((r - 0.5) / 6.5) * 100, 4), 100) // the scale runs from about 0.5 to 7

export default function PlayHero({ mine, rating, matches }: { mine: MineView | null; rating: number | null; /** Recorded matches, null when unknown. */ matches: number | null }) {
  const state = mine?.state ?? 'none'
  const others = mine?.state === 'looking' ? mine.others : 0
  const say = state === 'offered' ? { kicker: 'Game found', title: ['Your game', 'is ready'], end: '.', lead: 'Say you\u2019re in to lock in the court.', cta: 'See your game' }
    : state === 'looking' ? { kicker: 'Looking for you', title: ['We\u2019re on it'], end: '.', lead: others > 0 ? `${others} ${others === 1 ? 'player at your level is' : 'players at your level are'} free at your times.` : 'We\u2019ll let you know the moment it\u2019s ready.', cta: 'See my times' }
    : { kicker: 'Play', title: ['Who\u2019s up for', 'a game'], end: '?', lead: 'Tell us when you\u2019re free. We\u2019ll find three players at your level and book the court.', cta: 'Find me a game' }
  const href = mine?.state === 'offered' ? `/find-a-game/match/${mine.matchId}` : '/find-a-game/me'
  const sure = reliabilityOf(matches)
  return (
    <PageHero kicker={say.kicker} title={say.title} end={say.end} lead={say.lead} className="mb-6" testId="play-hero" tight corner={rating !== null ? `Your level ${levelNumber(rating)}` : null} aside={rating !== null && (
      <div className="rounded-[18px] px-4 py-3" style={{ background: 'rgba(255,255,255,.13)' }} data-testid="your-level">
        <div className="flex items-center justify-between gap-3 text-[13px] font-extrabold"><span>Your level: {skillLabelForRating(rating)}</span><b className="text-[20px] font-black leading-none">{levelNumber(rating)}</b></div>
        <span className="block h-[6px] rounded-full overflow-hidden mt-2" style={{ background: 'rgba(255,255,255,.25)' }}><span className="block h-full rounded-full" style={{ width: `${pos(rating)}%`, background: LIME }} /></span>
        {sure === 'new' && <div className="text-[12px] mt-2" style={{ color: '#d6e4ff' }}>It settles as you record matches.</div>}
      </div>
    )}>
      <div className="flex gap-2.5 md:max-w-[420px]">
        <Link href={href} data-testid="fmg-card" data-state={state} className="flex-[1.2] rounded-[14px] inline-flex items-center justify-center text-[14px] sm:text-[14.5px] font-black px-2 text-center whitespace-nowrap" style={{ minHeight: 48, background: LIME, color: '#17240a' }}>{say.cta}</Link>
        <Link href="/book?open=1" data-testid="start-open-game" className="flex-1 rounded-[14px] inline-flex items-center justify-center text-[14px] sm:text-[14.5px] font-black px-2 text-center whitespace-nowrap" style={{ minHeight: 48, background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.35)', color: '#fff' }}>Start my own</Link>
      </div>
    </PageHero>
  )
}
