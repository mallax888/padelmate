// The Find me a game card at the top of Open play: start looking, see that we're looking, or jump to a game found.
import Link from 'next/link'
import type { MineView } from '@/lib/find-game-server'

export default function FindMeCard({ mine }: { mine: MineView | null }) {
  const href = mine?.state === 'offered' ? `/find-a-game/match/${mine.matchId}` : '/find-a-game/me'
  const tag = mine?.state === 'offered' ? 'GAME FOUND' : mine?.state === 'looking' ? 'LOOKING FOR YOU' : 'NEW'
  const title = mine?.state === 'offered' ? 'Your game is ready' : mine?.state === 'looking' ? 'We\u2019re on it' : 'Find me a game'
  const line = mine?.state === 'offered' ? 'Say you\u2019re in to lock in the court.'
    : mine?.state === 'looking' ? (mine.others > 0 ? `${mine.others} ${mine.others === 1 ? 'player at your level is' : 'players at your level are'} free at your times.` : 'We\u2019ll let you know the moment it\u2019s ready.')
    : 'Tell us when you\u2019re free. We\u2019ll find three players at your level and book the court.'
  const cta = mine?.state === 'offered' ? 'See your game' : mine?.state === 'looking' ? 'See my times' : 'Let\u2019s go'
  return (
    <Link href={href} data-testid="fmg-card" data-state={mine?.state ?? 'none'} className="block rounded-[20px] p-4 mb-5" style={{ background: 'linear-gradient(150deg, #2c5fc4, #1d3f8d)', color: '#fff' }}>
      <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: '#cfe0ff' }}>{tag}</div>
      <div className="text-[22px] font-black mt-1" style={{ letterSpacing: '-0.02em' }}>{title}</div>
      <div className="text-[13.5px] mt-1 leading-snug" style={{ color: '#dbe6ff' }}>{line}</div>
      <div className="mt-3.5 rounded-full flex items-center justify-center text-[15px] font-black" style={{ minHeight: 48, background: 'var(--lime)', color: '#14181d' }}>{cta}</div>
    </Link>
  )
}
