// The Find me a game card at the top of Play: start looking, see that we're looking, or jump to a game found.
// On a phone it stacks (words, then the button); on a computer the words sit left and the button right, with faint
// court lines and a ball in the background so it reads as the main thing on the page.
import Link from 'next/link'
import type { MineView } from '@/lib/find-game-server'

export default function FindMeCard({ mine }: { mine: MineView | null }) {
  const href = mine?.state === 'offered' ? `/find-a-game/match/${mine.matchId}` : '/find-a-game/me'
  const tag = mine?.state === 'offered' ? 'GAME FOUND' : mine?.state === 'looking' ? 'LOOKING FOR YOU' : 'NEW'
  const title = mine?.state === 'offered' ? 'Your game is ready' : mine?.state === 'looking' ? 'We\u2019re on it' : 'When are you free?'
  const line = mine?.state === 'offered' ? 'Say you\u2019re in to lock in the court.'
    : mine?.state === 'looking' ? (mine.others > 0 ? `${mine.others} ${mine.others === 1 ? 'player at your level is' : 'players at your level are'} free at your times.` : 'We\u2019ll let you know the moment it\u2019s ready.')
    : 'Tap your free times. We\u2019ll find three players at your level and book the court.'
  const cta = mine?.state === 'offered' ? 'See your game' : mine?.state === 'looking' ? 'See my times' : 'Let\u2019s go'
  return (
    <Link href={href} data-testid="fmg-card" data-state={mine?.state ?? 'none'}
      className="relative overflow-hidden flex flex-col md:flex-row md:items-center gap-4 md:gap-8 rounded-[22px] p-5 md:px-7 md:py-6"
      style={{ background: 'linear-gradient(135deg, #2c5fc4 0%, #1d3f8d 70%)', color: '#fff', boxShadow: '0 14px 34px rgba(29,63,141,.28)' }}>
      {/* Court lines and a ball, faint, on the right. */}
      <svg aria-hidden className="absolute pointer-events-none" style={{ right: -30, top: -20, opacity: 0.16 }} width="300" height="200" viewBox="0 0 300 200" fill="none" stroke="#fff" strokeWidth="2">
        <rect x="20" y="20" width="260" height="160" rx="6" />
        <line x1="150" y1="20" x2="150" y2="180" />
        <line x1="20" y1="100" x2="280" y2="100" />
        <line x1="85" y1="20" x2="85" y2="180" />
        <line x1="215" y1="20" x2="215" y2="180" />
      </svg>
      <span aria-hidden className="absolute pointer-events-none rounded-full hidden md:block"
        style={{ width: 40, height: 40, right: 262, top: 22, background: 'radial-gradient(circle at 35% 30%, #e9ff7a, #c5e82a 60%, #9fc010)', opacity: 0.9, boxShadow: '0 8px 20px rgba(0,0,0,.25)' }} />
      <div className="relative min-w-0 flex-1">
        <div className="inline-flex items-center gap-1.5 text-[10.5px] font-black uppercase rounded-full px-2.5 py-1"
          style={{ letterSpacing: '0.12em', background: mine?.state === 'offered' ? '#d4f53c' : 'rgba(255,255,255,.14)', color: mine?.state === 'offered' ? '#14181d' : '#dbe6ff' }}>
          {mine?.state === 'looking' && <span className="rounded-full" style={{ width: 7, height: 7, background: '#d4f53c', boxShadow: '0 0 0 3px rgba(212,245,60,.25)' }} />}
          {tag}
        </div>
        <div className="text-[24px] md:text-[26px] font-black mt-2 leading-tight" style={{ letterSpacing: '-0.025em' }}>{title}</div>
        <div className="text-[14px] mt-1 leading-snug max-w-[460px]" style={{ color: '#dbe6ff' }}>{line}</div>
      </div>
      <div className="relative shrink-0 rounded-full flex items-center justify-between md:justify-center gap-3 text-[15.5px] font-black pl-6 pr-2 md:min-w-[200px]"
        style={{ minHeight: 52, background: 'var(--lime)', color: '#14181d', boxShadow: '0 8px 22px rgba(212,245,60,.25)' }}>
        <span>{cta}</span>
        <span aria-hidden className="grid place-items-center rounded-full" style={{ width: 38, height: 38, background: '#14181d', color: '#d4f53c' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </span>
      </div>
    </Link>
  )
}
