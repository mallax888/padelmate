import Link from 'next/link'
import type { NoGameHome as Facts } from '@/lib/new-player-home-server'

// Home with no game booked (design B): your club with one live fact and Book a court, then Find a game and
// Tournaments, each with a live line, and for someone who has never played, "How PadelTech works" in three steps.
const ICON = {
  game: <><circle cx="12" cy="12" r="8.5" /><path d="M5.5 7.5c3 1.2 4.6 3.6 4.6 6.6M18.5 16.5c-3-1.2-4.6-3.6-4.6-6.6" /></>,
  cup: <><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M17 5h3a2 2 0 0 1-2 4h-1M7 5H4a2 2 0 0 0 2 4h1" /></>,
}
const Icon = ({ k }: { k: keyof typeof ICON }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICON[k]}</svg>
)
const STEPS = ['Book a court, or join a game', 'Invite friends, everyone pays their share', 'Play, record the score, climb the ranks']

export default function NoGameHome({ facts, usual }: { facts: Facts | null; usual: { href: string; text: string } | null }) {
  const club = facts?.club ?? null
  const tile = 'rounded-[20px] p-4 flex flex-col justify-between gap-3 min-h-[124px]'
  const tileStyle = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }
  return (
    <div className="flex flex-col gap-3 md:gap-4" data-testid="no-game-home">
      <div className="flex flex-col gap-3 md:grid md:grid-cols-[1.5fr_1fr_1fr] md:gap-4">
        <section className="rounded-[22px] p-5" data-testid="no-game" style={{ background: 'linear-gradient(150deg,#2f62cc,#1f45a6)', color: '#fff', boxShadow: 'var(--shadow-float)' }}>
          <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: '#bcd2ff' }}>{club ? 'Your club' : 'No game booked yet'}</div>
          <h2 className="text-[20px] font-black leading-tight mt-1" style={{ color: '#fff' }} data-testid="no-game-club">{club ? club.name : 'Find a court near you'}</h2>
          <p className="text-[13px] mt-1" style={{ color: '#cfe0ff' }} data-testid="no-game-line">{club ? club.line : 'Pick a club, a day and a time, and your next game shows up here.'}</p>
          {usual ? (
            <Link href={usual.href} data-testid="usual-card" className="mt-4 flex items-center justify-center gap-2 rounded-full text-[14.5px] font-black" style={{ minHeight: 48, background: 'var(--lime)', color: '#0b1220' }}>{usual.text} →</Link>
          ) : (
            <Link href="/book" data-testid="book-court" className="mt-4 flex items-center justify-center gap-2 rounded-full text-[14.5px] font-black" style={{ minHeight: 48, background: 'var(--lime)', color: '#0b1220' }}>Book a court →</Link>
          )}
        </section>
        <div className="grid grid-cols-2 gap-3 md:contents">
          <Link href="/find-a-game" data-testid="tile-find-game" className={tile} style={tileStyle}>
            <span className="inline-flex items-center justify-center rounded-[11px]" style={{ width: 34, height: 34, background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}><Icon k="game" /></span>
            <span><span className="block text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>Find a game</span>
              <span className="block text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{facts?.games ?? 'Join players at your level'}</span></span>
          </Link>
          <Link href={facts?.tournament.href ?? '/tournaments'} data-testid="tile-tournaments" className={tile} style={tileStyle}>
            <span className="inline-flex items-center justify-center rounded-[11px]" style={{ width: 34, height: 34, background: 'rgba(245,158,11,.16)', color: 'var(--busy-amber)' }}><Icon k="cup" /></span>
            <span><span className="block text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>Tournaments</span>
              <span className="block text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{facts?.tournament.line ?? 'Americanos, round robins and more'}</span></span>
          </Link>
        </div>
      </div>
      {facts?.brandNew && (
        <section className="rounded-[20px] p-4 md:p-5" data-testid="how-it-works" style={tileStyle}>
          <div className="text-[11px] font-extrabold uppercase mb-1" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>How PadelTech works</div>
          <ol className="md:grid md:grid-cols-3 md:gap-4">
            {STEPS.map((s, i) => (
              <li key={s} className="flex items-center gap-3 py-2.5">
                <span className="inline-flex items-center justify-center rounded-full shrink-0 text-[13px] font-black" style={{ width: 28, height: 28, background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}>{i + 1}</span>
                <span className="text-[14px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{s}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}
