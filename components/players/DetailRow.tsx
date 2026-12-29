// One line of "Your details": a small icon, what it is, how it's set, and an arrow when it can be changed.
import Glyph, { type GlyphName } from '@/components/ui/Glyph'

export default function DetailRow({ icon, name, value, onClick, testId }: { icon: GlyphName; name: string; value: string; /** Leave out when it can't be changed here. */ onClick?: () => void; testId?: string }) {
  const inside = (
    <>
      <span aria-hidden className="grid place-items-center rounded-[12px] shrink-0" style={{ width: 38, height: 38, background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}><Glyph name={icon} size={18} /></span>
      <span className="flex-1 min-w-0 text-[15px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>{name}</span>
      <span className="text-[14px] font-bold text-right max-w-[52%]" style={{ color: 'var(--text-muted)' }}>{value}{onClick && <span aria-hidden className="ml-2">›</span>}</span>
    </>
  )
  const cls = 'detail-row w-full flex items-center gap-3 py-3 text-left'
  return onClick ? <button type="button" onClick={onClick} className={cls} data-testid={testId}>{inside}</button> : <div className={cls} data-testid={testId}>{inside}</div>
}
