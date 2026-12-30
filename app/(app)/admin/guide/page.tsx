import { redirect } from 'next/navigation'
import GuideList from '@/components/guide/GuideList'
import { loadGuide } from '@/lib/guide-server'
import { deskSheetPath } from '@/lib/club-link'

export const metadata = { title: 'How do I…?' }
export const dynamic = 'force-dynamic'

// Short answers for running a club: managers and investors, each with the jobs they can do.
export default async function GuidePage({ searchParams }: { searchParams?: { venue?: string } }) {
  const g = await loadGuide(searchParams?.venue)
  if (!g) redirect('/')
  return (
    <div className="w-full" data-testid="guide">
      <div className="flex items-start justify-between gap-3 mb-3.5">
        <div data-testid="page-title"><h1 className="page-title is-question">How do I…<span style={{ color: 'var(--lime-text)' }}>?</span></h1><p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Short answers for running your club</p></div>
        <a href={deskSheetPath(g.slug)} target="_blank" rel="noreferrer" data-testid="guide-print" className="shrink-0 inline-flex items-center text-[14px] font-extrabold whitespace-nowrap" style={{ minHeight: 44, color: 'var(--label-blue)' }}>Desk guide ›</a>
      </div>
      <GuideList jobs={g.jobs} query={g.query} />
    </div>
  )
}
