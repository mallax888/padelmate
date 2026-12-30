// The pieces the club's number pages share (Numbers, Monthly report, Fee statement, PadelTech numbers, Clubs and fees):
// the title with one quiet link beside it, the blue card with the figure that matters, small figures, and rows that open
// something. No client code, so any page can use them.
import type { ReactNode } from 'react'
import Link from 'next/link'
import PageTitle from '@/components/ui/PageTitle'

export const SURFACE = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const BLUE = 'linear-gradient(150deg, #2f6fd6, #1c418f)'
const main = { color: 'var(--text-primary)' } as const, quiet = { color: 'var(--text-muted)' } as const, link = { color: 'var(--label-blue)' } as const

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return <div className="flex items-start justify-between gap-3 mb-3.5"><PageTitle className="min-w-0" sub={sub}>{title}</PageTitle>{right && <div className="shrink-0">{right}</div>}</div>
}
// "Download ›" beside the title.
export function QuietLink({ href, children, testId, plain = false }: { href: string; children: ReactNode; testId?: string; /** A file, not a page. */ plain?: boolean }) {
  const p = { href, 'data-testid': testId, className: 'inline-flex items-center text-[14px] font-extrabold whitespace-nowrap', style: { minHeight: 44, ...link } }
  return plain ? <a {...p}>{children} ›</a> : <Link {...p}>{children} ›</Link>
}

export function BlueCard({ children, testId, className = '' }: { children: ReactNode; testId?: string; className?: string }) {
  return <section className={`rounded-[20px] px-[18px] py-4 lg:px-6 lg:py-5 text-white ${className}`} style={{ background: BLUE, boxShadow: 'var(--shadow-float)' }} data-testid={testId}>{children}</section>
}
export const blueWords = { color: '#dbe7fb' } as const
export function BigFigure({ children, testId }: { children: ReactNode; testId?: string }) {
  return <div className="price-figure leading-[1.1] mt-1" style={{ fontSize: 'clamp(34px, 10.5vw, 48px)', letterSpacing: '-0.04em' }} data-testid={testId}>{children}</div>
}
// The dates, inside the blue card.
export function BlueSwitch({ items, testId, label }: { items: { key: string; label: string; href: string; on: boolean; testId?: string }[]; testId?: string; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-[14px] p-1 mt-3.5 sm:max-w-[440px]" style={{ background: 'rgba(9,24,60,.35)' }} data-testid={testId}>
      {items.map(x => (
        <Link key={x.key} href={x.href} aria-current={x.on ? 'true' : undefined} data-active={x.on ? 'yes' : 'no'} data-testid={x.testId}
          className="flex-auto rounded-[11px] px-1 max-[350px]:px-0 text-[12.5px] max-[350px]:text-[11px] sm:text-[13px] font-extrabold inline-flex items-center justify-center whitespace-nowrap" style={{ minHeight: 40, ...(x.on ? { background: '#d4f53c', color: '#17240a' } : { color: '#dbe7fb' }) }}>{x.label}</Link>
      ))}
    </div>
  )
}

export function Section({ title, right, children, testId, className = '' }: { title: string; right?: ReactNode; children: ReactNode; testId?: string; className?: string }) {
  return (
    <section className={`mt-5 min-w-0 ${className}`} data-testid={testId}>
      <div className="flex items-baseline justify-between gap-3 px-1 mb-2"><h2 className="text-[16px] font-black" style={main}>{title}</h2>{right && <span className="text-[13px] font-bold" style={quiet}>{right}</span>}</div>
      {children}
    </section>
  )
}
export function Stat({ label, value, note, testId, valueId }: { label: string; value: ReactNode; note?: ReactNode; testId?: string; valueId?: string }) {
  return (
    <div className="rounded-[16px] px-3.5 py-3 min-w-0" style={SURFACE} data-testid={testId} data-stat>
      <div className="text-[12.5px]" style={quiet}>{label}</div>
      <div className="price-figure text-[22px] lg:text-[25px] leading-tight mt-0.5" style={main} data-testid={valueId}>{value}</div>
      {note && <div className="text-[12.5px] font-semibold leading-snug mt-0.5" style={quiet}>{note}</div>}
    </div>
  )
}
export const Rows = ({ children, testId, className = '' }: { children: ReactNode; testId?: string; className?: string }) => <div className={`rounded-[18px] overflow-hidden [&>*+*]:border-t [&>*]:border-[var(--border)] ${className}`} style={SURFACE} data-testid={testId}>{children}</div>
// A row with words on the left and a figure on the right.
export function FigureRow({ label, sub, value, testId, valueId }: { label: ReactNode; sub?: ReactNode; value: ReactNode; testId?: string; valueId?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5" style={{ minHeight: 50 }} data-testid={testId}>
      <span className="min-w-0"><span className="block text-[14.5px] font-bold" style={main}>{label}</span>{sub && <span className="block text-[12.5px] mt-0.5" style={quiet}>{sub}</span>}</span>
      <span className="price-figure text-[15px] text-right whitespace-nowrap" style={main} data-testid={valueId}>{value}</span>
    </div>
  )
}
export function LinkRow({ href, title, sub, value, testId }: { href: string; title: ReactNode; sub?: ReactNode; value?: ReactNode; testId?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-2.5" style={{ minHeight: 56 }} data-testid={testId}>
      <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold" style={main}>{title}</span>{sub && <span className="block text-[12.5px] mt-0.5" style={quiet}>{sub}</span>}</span>
      {value && <span className="text-[13.5px] font-bold" style={quiet}>{value}</span>}
      <span aria-hidden className="text-[20px] leading-none shrink-0" style={{ color: 'var(--text-subtle)' }}>›</span>
    </Link>
  )
}
// One thing out of a hundred, as a bar.
export function BarRow({ label, pct, testId }: { label: string; pct: number | null; testId?: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-2" style={{ minHeight: 42 }} data-testid={testId}>
      <span className="text-[14px] font-bold truncate w-[92px] shrink-0" style={main}>{label}</span>
      <span className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--bg-raised)' }}><span className="block h-full rounded-full" style={{ width: `${Math.min(100, pct ?? 0)}%`, background: '#3b82f6' }} /></span>
      <span className="price-figure text-[14px] w-11 text-right" style={main}>{pct == null ? '–' : `${pct}%`}</span>
    </div>
  )
}
export const Note = ({ children, testId }: { children: ReactNode; testId?: string }) => <p className="text-[12.5px] leading-relaxed mt-2.5 px-1" style={quiet} data-testid={testId}>{children}</p>
