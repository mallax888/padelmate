import type { Check } from '@/lib/system-check'

// The platform page's "what's switched on" card (lib/system-check.ts). Green on, amber needs doing before launch, red off.
const DOT = { on: '#22b06c', warn: 'var(--amber-fill)', off: '#e5484d' }
export default function SystemCheck({ checks }: { checks: Check[] }) {
  const todo = checks.filter(c => c.state !== 'on').length
  return (
    <div className="rounded-[20px] p-5" data-testid="system-check" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
      <div className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>System check</div>
      <p className="text-[13px] mt-1 mb-3" style={{ color: 'var(--text-muted)' }}>{todo ? `${todo} to sort before launch.` : 'Everything is switched on.'}</p>
      <div className="flex flex-col gap-2.5">
        {checks.map(c => (
          <div key={c.name} className="flex gap-2.5 items-start" data-testid="system-check-row" data-state={c.state}>
            <span aria-hidden className="rounded-full shrink-0 mt-[5px]" style={{ width: 9, height: 9, background: DOT[c.state] }} />
            <div className="min-w-0">
              <div className="text-[13.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{c.name}</div>
              <div className="text-[12.5px] break-words" style={{ color: 'var(--text-muted)' }}>{c.detail}</div>
              {c.fix && <div className="text-[12px] mt-0.5" style={{ color: 'var(--text-subtle)' }}>{c.fix}</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
