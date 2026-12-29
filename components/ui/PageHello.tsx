// The top of every home screen (a player's Home, a manager's Today, an owner's Money): the greeting, written like
// every page's name, then the date with a small tag for which mode they're in (only for someone with more
// than one). One look in all three.
export default function PageHello({ greeting, name, date, role, right }: { greeting: string; name?: string | null; date: string; role?: string | null; right?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3" data-testid="page-hello" style={{ userSelect: 'none' }}>
      <div className="min-w-0">
        <h1 className="page-title" data-testid="greeting">{greeting}{name ? `, ${name}` : ''}</h1>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 mt-2">
          <p className="text-sm" style={{ color: 'var(--text-muted)' }} data-testid="page-date">{date}</p>
          {role && <span className="text-[10.5px] font-extrabold uppercase rounded-full px-2.5 py-1" data-testid="role-tag"
            style={{ letterSpacing: '0.1em', background: 'var(--bg-raised)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>{role}</span>}
        </div>
      </div>
      {right && <div className="flex items-center shrink-0">{right}</div>}
    </div>
  )
}
