// Tournaments, Leagues and Ladders are one place with a switch: the page's name, the three tabs, the next thing to
// enter as the big blue card, and the rest as day cards.
import Link from 'next/link'
import type { ReactNode } from 'react'
import BigTitle, { TitleButton, titleButtonStyle } from '@/components/ui/BigTitle'
import Glyph, { type GlyphName } from '@/components/ui/Glyph'
import Faces, { type Face } from '@/components/ui/Faces'
import { HERO_BG, LIME } from '@/components/ui/PageHero'

const TABS = [['/tournaments', 'Tournaments'], ['/leagues', 'Leagues'], ['/ladders', 'Ladders']] as const
const TILE = 'linear-gradient(160deg, #3a73dc, #1d3f8d)'

export function CompeteHead({ at, action }: { at: (typeof TABS)[number][0]; action?: { href: string; label: string; testId: string } }) {
  return (
    <div className="mb-5">
      <BigTitle className="mb-3.5" action={action && <Link href={action.href} className={TitleButton} style={titleButtonStyle} data-testid={action.testId}>{action.label}</Link>}>Compete</BigTitle>
      <nav aria-label="Compete" className="flex sm:inline-flex rounded-full p-1" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }} data-testid="compete-tabs">
        {TABS.map(([href, name]) => (
          <Link key={href} href={href} aria-current={href === at ? 'page' : undefined} className="flex-1 sm:flex-none text-center rounded-full px-2 sm:px-5 text-[13.5px] sm:text-[14px] font-black inline-flex items-center justify-center" style={{ minHeight: 40, ...(href === at ? { background: LIME, color: '#17240a' } : { color: 'var(--text-muted)' }) }}>{name}</Link>
        ))}
      </nav>
    </div>
  )
}

type Tile = { top: string; big: ReactNode; /** A third line: the month, for a date. */ under?: string }
export function DayTile({ top, big, under, white = false }: Tile & { white?: boolean }) {
  const small = { letterSpacing: '0.08em', color: white ? '#667085' : '#cfe0ff' }
  return (
    <span className="shrink-0 inline-flex flex-col items-center justify-center rounded-[15px]" style={{ width: 54, height: under ? 60 : 54, lineHeight: 1, ...(white ? { background: '#fff', color: '#1d3f8d' } : { background: TILE, color: '#fff' }) }}>
      <span className="font-black uppercase" style={{ fontSize: top.length > 4 ? 8 : 10, ...small }}>{top}</span>
      <span className="font-black" style={{ fontSize: 22, margin: under ? '3px 0' : '4px 0 0' }}>{big}</span>
      {under && <span className="font-black uppercase" style={{ fontSize: 9.5, ...small }}>{under}</span>}
    </span>
  )
}
const part = (date: string, o: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleString('en-NZ', { timeZone: 'UTC', ...o })
/** THU / 7 / JAN: the whole date, so the line beside it needn't say it again. */
export const dateTile = (date: string): Tile => ({ top: part(date, { weekday: 'short' }), big: new Date(`${date}T12:00:00Z`).getUTCDate(), under: part(date, { month: 'short' }) })
/** $25, but $25.50. */
export const short = (price: string) => price.replace(/\.00$/, '')

// The big blue card. `fill` is how full it is (0 to 1); the lime button says what tapping does.
export function NextCard({ href, kicker, tile, title, line, faces = [], count, fill, cta, testId }: {
  href: string; kicker: string; tile: Tile; title: string; line: string; faces?: Face[]; count?: ReactNode; fill?: number; cta: string; testId?: string
}) {
  return (
    <Link href={href} data-testid={testId} className="block rounded-[24px] p-[18px] sm:p-6" style={{ background: HERO_BG, color: '#fff', boxShadow: 'var(--shadow-float)' }}>
      <div className="text-[11px] font-black uppercase" style={{ letterSpacing: '0.15em', color: '#cfe0ff' }}>{kicker}</div>
      <div className="flex items-center gap-4 mt-3">
        <DayTile {...tile} white />
        <div className="min-w-0 flex-1">
          <div className="text-[22px] sm:text-[29px] font-black leading-[1.08]" style={{ letterSpacing: '-0.03em' }}>{title}<span style={{ color: LIME }}>.</span></div>
          <div className="text-[13.5px] sm:text-[14px] mt-1 leading-snug" style={{ color: '#d6e4ff' }}>{line}</div>
        </div>
        <span className="hidden sm:inline-flex rounded-[14px] px-6 items-center text-[15px] font-black shrink-0" style={{ minHeight: 48, background: LIME, color: '#17240a' }}>{cta}</span>
      </div>
      {(faces.length > 0 || count) && (
        <div className="flex items-center justify-between gap-3 mt-4">
          {faces.length > 0 && <Faces people={faces} size={32} max={5} edge="#2454ac" onBlue />}
          <span className="text-[13.5px] font-extrabold text-right whitespace-nowrap">{count}</span>
        </div>
      )}
      {fill !== undefined && <span className="block h-[6px] rounded-full overflow-hidden mt-2.5" style={{ background: 'rgba(255,255,255,.25)' }}><span className="block h-full rounded-full" style={{ width: `${Math.round(Math.min(1, Math.max(0, fill)) * 100)}%`, background: LIME }} /></span>}
      <span className="sm:hidden flex rounded-[14px] items-center justify-center text-[15px] font-black mt-4" style={{ minHeight: 48, background: LIME, color: '#17240a' }}>{cta}</span>
    </Link>
  )
}

export type Tone = 'good' | 'live' | 'busy' | 'off'
const DOT: Record<Tone, string> = { good: '#22b06c', live: '#e5484d', busy: '#fbbf24', off: '#8a94a0' }

const Stands = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className="inline-flex items-center gap-1.5"><span aria-hidden className="rounded-full shrink-0" style={{ width: 9, height: 9, background: DOT[tone] }} />{children}</span>

// One of the rest: a tile, its name, and on the right how it stands (a coloured dot and a word).
export function RowCard({ href, tile, title, line, extra, status, tone = 'off', right, testId, faded = false }: {
  href: string; tile: Tile; title: ReactNode; line: ReactNode; extra?: ReactNode; status?: ReactNode; tone?: Tone; right?: ReactNode; testId?: string; faded?: boolean
}) {
  return (
    <Link href={href} data-testid={testId} className="flex items-center gap-3.5 rounded-[20px] p-4 min-w-0 transition-colors hover:border-[var(--brand-primary)]" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)', opacity: faded ? 0.75 : 1 }}>
      <DayTile {...tile} />
      <div className="min-w-0 flex-1">
        <div className="text-[16px] font-black leading-tight" style={{ color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>{title}</div>
        <div className="text-[13px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>{line}</div>
        {extra}
        {/* On a phone how it stands goes under the words, so neither is squeezed. */}
        {(status || right) && <div className="sm:hidden flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-1.5 text-[13px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{status && <Stands tone={tone}>{status}</Stands>}{right && <span style={{ color: 'var(--text-muted)' }}>{status ? '· ' : ''}{right}</span>}</div>}
      </div>
      {(status || right) && (
        <div className="hidden sm:block text-right shrink-0 max-w-[42%] text-[13px] font-extrabold" style={{ color: 'var(--text-primary)' }}>
          {status && <div><Stands tone={tone}>{status}</Stands></div>}
          {right && <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>{right}</div>}
        </div>
      )}
    </Link>
  )
}

export function CompeteLabel({ children }: { children: ReactNode }) {
  return <div className="text-[11.5px] font-black uppercase mb-2.5 ml-0.5" style={{ letterSpacing: '0.13em', color: 'var(--label-blue)' }}>{children}</div>
}

// Nothing on yet: say what will show here, and give a player something to do now.
export function CompeteEmpty({ icon, title, children, action, testId }: { icon: GlyphName; title: string; children: ReactNode; action?: { href: string; label: string }; testId?: string }) {
  return (
    <div className="rounded-[22px] p-6 flex flex-col sm:flex-row items-center gap-4 sm:gap-5 text-center sm:text-left" data-testid={testId} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
      <span aria-hidden className="grid place-items-center rounded-[22px] shrink-0" style={{ width: 74, height: 74, background: TILE, color: LIME }}><Glyph name={icon} size={36} /></span>
      <div className="flex-1 min-w-0">
        <div className="text-[19px] font-black" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>{title}<span style={{ color: 'var(--lime-text)' }}>.</span></div>
        <p className="text-[14px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{children}</p>
      </div>
      {action && <Link href={action.href} className="btn-main btn-main-lime sm:w-auto sm:px-6 shrink-0" style={{ minHeight: 48 }}>{action.label}</Link>}
    </div>
  )
}
