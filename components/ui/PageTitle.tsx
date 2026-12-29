// The title at the top of every club page, in the same place and size on each, so moving between pages never jumps:
// the title, a line under it, then the club picker and the page itself. (Today, Players, Team and the competitions
// pages write the same thing by hand.)
export default function PageTitle({ children, sub, className = 'mb-5' }: { children: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={className} data-testid="page-title">
      <h1 className="page-title">{children}</h1>
      {sub && <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>{sub}</p>}
    </div>
  )
}
