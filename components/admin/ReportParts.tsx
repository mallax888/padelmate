'use client'
// The small pieces Busy times and Takings are built from: a heading, a tile, a list row, a date tile.
import type { ComponentProps, ReactNode } from 'react'
import Glyph from '@/components/ui/Glyph'
import { Choice } from '@/components/ui/Sheet'
import { PERIOD_OPTIONS, type PeriodKey } from '@/lib/report-rules'

export const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
export const BLUE = 'linear-gradient(160deg,#3a73dc,#1d3f8d)', FULL = '#3b82f6', LIME = { background: '#d4f53c', color: '#17240a' } as const
const main = { color: 'var(--text-primary)' } as const, quiet = { color: 'var(--text-muted)' } as const

export function Head({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3 px-1 mb-2 mt-5"><h2 className="text-[16px] font-black" style={main}>{children}</h2>{right}</div>
}
export function More({ children, onClick, testId }: { children: ReactNode; onClick: () => void; testId: string }) {
  return <button type="button" onClick={onClick} data-testid={testId} className="text-[13.5px] font-extrabold -my-3 whitespace-nowrap" style={{ minHeight: 44, color: 'var(--label-blue)' }}>{children} ›</button>
}
export function Tile({ label, value, note, testId }: { label: string; value: string; note: string; testId: string }) {
  return (
    <div className="rounded-[16px] px-3 py-2.5 min-w-0" style={CARD} data-testid={testId}>
      <div className="text-[12.5px]" style={quiet}>{label}</div>
      <div className="text-[21px] font-black leading-tight" style={main} data-testid={`${testId}-value`}>{value}</div>
      <div className="text-[12px] font-bold leading-snug" style={quiet} data-testid={`${testId}-note`}>{note}</div>
    </div>
  )
}
/** `grow`: on a computer its rows share out any spare height, so the two columns end level. */
export const Box = ({ children, testId, grow = false }: { children: ReactNode; testId?: string; grow?: boolean }) => <div className={`rounded-[18px] overflow-hidden [&>*+*]:border-t [&>*]:border-[var(--border)] ${grow ? 'lg:grow lg:shrink-0 lg:flex lg:flex-col [&>*]:lg:grow [&>*]:lg:shrink-0' : ''}`} style={CARD} data-testid={testId}>{children}</div>
export function OpenRow({ icon, title, value, owed = false, onClick, testId }: { icon: ComponentProps<typeof Glyph>['name'] | ReactNode; title: string; value: string; /** Money owed: the one thing shown in orange. */ owed?: boolean; onClick: () => void; testId: string }) {
  return (
    <button type="button" onClick={onClick} data-testid={testId} className="w-full flex items-center gap-3 px-3.5 py-2 text-left" style={{ minHeight: 54 }}>
      <span aria-hidden className="shrink-0 grid place-items-center rounded-[11px] text-white text-[17px]" style={{ width: 36, height: 36, background: BLUE }}>{typeof icon === 'string' ? <Glyph name={icon as any} /> : icon}</span>
      <span className="flex-1 min-w-0 text-[15px] font-bold" style={main}>{title}</span>
      {owed && <span aria-hidden className="shrink-0 rounded-full" style={{ width: 8, height: 8, background: '#f59e0b' }} />}
      <span className="text-[13.5px] font-bold text-right" style={quiet} data-testid={`${testId}-value`}>{value}</span>
      <span aria-hidden className="text-[20px] leading-none shrink-0" style={{ color: 'var(--text-subtle)' }}>›</span>
    </button>
  )
}
export function DateSquare({ date }: { date: string }) {
  const d = new Date(`${date}T12:00:00Z`)
  return (
    <span aria-hidden className="shrink-0 inline-flex flex-col items-center justify-center text-white" style={{ width: 44, height: 44, borderRadius: 13, background: BLUE }}>
      <span style={{ fontSize: 9.5, fontWeight: 800, lineHeight: 1.1 }}>{['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][d.getUTCDay()]}</span><span style={{ fontSize: 18, fontWeight: 900, lineHeight: 1 }}>{d.getUTCDate()}</span>
    </span>
  )
}
/** Two or three plain figures at the top of a pop-up. */
export function Facts({ items }: { items: { label: string; value: string; id?: string; owed?: boolean }[] }) {
  return (
    <div className="grid gap-2 mt-4" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map(x => (
        <div key={x.label} className="rounded-[14px] px-3 py-2.5" style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }} data-testid={x.id}>
          <div className="text-[12px] leading-snug" style={quiet}>{x.label}</div><div className="text-[18px] font-black leading-tight mt-0.5" style={x.owed ? { color: 'var(--busy-amber)' } : main}>{x.value}</div>
        </div>
      ))}
    </div>
  )
}
export function PeriodChoices({ value, onPick }: { value: PeriodKey; onPick: (k: PeriodKey) => void }) {
  return <div className="grid grid-cols-3 gap-2 mt-4" role="group" aria-label="Dates">{PERIOD_OPTIONS.map(p => <Choice key={p.key} on={value === p.key} onClick={() => onPick(p.key)} testId={`report-period-${p.key}`}>{p.label}</Choice>)}</div>
}
