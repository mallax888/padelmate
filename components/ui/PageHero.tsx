// The big blue header on the player pages (Players, Record a match, Gift padel, Lessons, Membership, Start your club):
// a small kicker, a big bold title that ends in a lime full stop or question mark, a line under it, and room for
// something that belongs in the header (a search box, two numbers). Same look as the welcome steps and Let's play.
import type { ReactNode } from 'react'

export const HERO_BG = 'linear-gradient(165deg, #2f6fd6 0%, #1d3f8d 100%)'
export const LIME = '#d4f53c'

export default function PageHero({ kicker, title, end = '.', lead, children, aside, tight = false, corner, testId = 'page-hero', className = 'mb-5' }: {
  kicker?: ReactNode
  /** One string per line, e.g. ['Give', 'padel']. Shown in capitals. */
  title: string[]
  end?: string
  lead?: ReactNode
  children?: ReactNode
  /** Sits on the right on a computer, under the rest on a phone. */
  aside?: ReactNode
  /** On a phone: the title on one line, no lead or aside, so the page's own content shows without scrolling. */
  tight?: boolean
  /** With `tight`: a few words in the top right corner on a phone, in place of the aside. */
  corner?: ReactNode
  testId?: string
  className?: string
}) {
  return (
    <section className={`rounded-[24px] ${tight ? 'px-4 py-4' : 'px-5 pt-5 pb-5'} sm:px-6 sm:pt-6 sm:pb-5 ${className}`} data-testid={testId}
      style={{ background: HERO_BG, boxShadow: 'var(--shadow-float)', color: '#ffffff', userSelect: 'none' }}>
      <div className={aside ? 'md:grid md:grid-cols-[minmax(0,1fr)_340px] md:gap-7 md:items-center' : ''}>
      <div>
      {(kicker || corner) && (
        <div className="flex items-center justify-between gap-3">
          <div className="text-[11px] font-black uppercase" style={{ letterSpacing: '0.16em', color: '#cfe0ff' }} data-testid="page-hero-kicker">{kicker}</div>
          {corner && <div className="md:hidden text-[12.5px] font-extrabold whitespace-nowrap">{corner}</div>}
        </div>
      )}
      <h1 className={`font-black uppercase mt-1.5 ${tight ? 'text-[clamp(20px,6.7vw,42px)] md:text-[42px]' : ''}`} style={{ ...(tight ? {} : { fontSize: 'clamp(30px, 9vw, 42px)' }), lineHeight: tight ? 1.02 : 0.95, letterSpacing: '-0.03em', color: '#ffffff', border: 'none', padding: 0 }}>
        {title.map((l, k) => <span key={k} className={tight ? 'md:block' : 'block'}>{l}{k === title.length - 1 ? <span style={{ color: LIME }}>{end}</span> : tight ? ' ' : null}</span>)}
      </h1>
      {lead && <p className={`text-[14px] mt-2.5 max-w-[560px] ${tight ? 'hidden md:block' : ''}`} style={{ color: '#d6e4ff' }}>{lead}</p>}
      {children && <div className={tight ? 'mt-3 md:mt-4' : 'mt-4'}>{children}</div>}
      </div>
      {aside && <div className={tight ? 'hidden md:block' : 'mt-3.5 md:mt-0'}>{aside}</div>}
      </div>
    </section>
  )
}
