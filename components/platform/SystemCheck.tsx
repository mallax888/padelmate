import type { Check } from '@/lib/system-check'

// What's switched on (lib/system-check.ts): green on, orange still to do, red off.
const DOT = { on: '#1f9a5f', warn: '#F28C38', off: '#e5484d' }
export default function SystemCheck({ checks }: { checks: Check[] }) {
  return (
    <div className="[&>*+*]:border-t [&>*]:border-[var(--border)]">
      {checks.map(c => (
        <div key={c.name} className="flex gap-2.5 items-start py-3" data-testid="system-check-row" data-state={c.state}>
          <span aria-hidden className="rounded-full shrink-0 mt-[6px]" style={{ width: 9, height: 9, background: DOT[c.state] }} />
          <div className="min-w-0">
            <div className="text-[14px] font-bold" style={{ color: 'var(--text-primary)' }}>{c.name}</div>
            <div className="text-[12.5px] break-words" style={{ color: 'var(--text-muted)' }}>{c.detail}{c.fix ? `. ${c.fix}` : ''}</div>
          </div>
        </div>
      ))}
    </div>
  )
}
