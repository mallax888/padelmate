'use client'
// An on/off switch: lime when on.
export default function Toggle({ on, onClick, label, disabled = false, testId }: { on: boolean; onClick: () => void; label: string; disabled?: boolean; testId?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick} disabled={disabled} data-testid={testId} className="shrink-0 grid place-items-center disabled:opacity-60" style={{ width: 52, height: 44 }}>
      <span className="relative block rounded-full" style={{ width: 50, height: 30, background: on ? '#d4f53c' : 'var(--bg-raised)', border: `1px solid ${on ? '#b9da22' : 'var(--border)'}` }}>
        <span className="absolute rounded-full" style={{ top: 3, left: on ? 23 : 3, width: 22, height: 22, background: on ? '#17240a' : 'var(--text-subtle)', transition: 'left 120ms' }} />
      </span>
    </button>
  )
}
