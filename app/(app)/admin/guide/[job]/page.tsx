import { redirect } from 'next/navigation'
import Link from 'next/link'
import BackLink from '@/components/ui/BackLink'
import { PageHead, Rows, Section } from '@/components/ui/PageParts'
import { GuidePic, JobIcon, Said } from '@/components/guide/GuideBits'
import { ALL_JOBS, jobHref } from '@/lib/guide'
import { loadGuide } from '@/lib/guide-server'

export const dynamic = 'force-dynamic'
export const generateMetadata = ({ params }: { params: { job: string } }) => ({ title: ALL_JOBS.find(j => j.id === params.job)?.title ?? 'How do I…?' })

// One answer: the steps, a small picture, a button to the page, and what's good to know.
export default async function GuideJob({ params, searchParams }: { params: { job: string }; searchParams?: { venue?: string } }) {
  const g = await loadGuide(searchParams?.venue)
  if (!g) redirect('/')
  const j = g.jobs.find(x => x.id === params.job)
  if (!j) redirect(`/admin/guide${g.query}`) // not theirs to do, or an old link
  const more = g.jobs.filter(x => x.group === j.group && x.id !== j.id).slice(0, 4), href = jobHref(j, g.who, g.slug), tab = href.endsWith('/desk-sheet')
  return (
    <div className="w-full" data-testid="guide-answer">
      <div className="mb-3 hidden md:block"><BackLink fallback={`/admin/guide${g.query}`} label="How do I…?" /></div>
      <PageHead title={j.title} sub={j.sub} />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6 items-start">
        <ol className="grid gap-5 mt-1 min-w-0 lg:rounded-[20px] lg:border lg:border-[var(--border)] lg:bg-[var(--bg-surface)] lg:p-6">
          {j.steps.map((s, i) => (
            <li key={i} className="flex gap-3.5" data-testid="guide-step">
              <span aria-hidden className="shrink-0 grid place-items-center rounded-full text-[15px] font-black" style={{ width: 32, height: 32, background: '#d4f53c', color: '#17240a' }}>{i + 1}</span>
              <div className="min-w-0 flex-1 pt-[5px]">
                <p className="text-[16px] font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}><Said>{s.text}</Said></p>
                {s.note && <p className="text-[14px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}><Said>{s.note}</Said></p>}
                {s.pic && <GuidePic pic={s.pic} />}
              </div>
            </li>
          ))}
        </ol>
        <div className="min-w-0">
          <a href={href} {...(tab ? { target: '_blank', rel: 'noreferrer' } : {})} className="btn-main btn-main-lime mt-6 lg:mt-1" style={{ borderRadius: 16, minHeight: 52 }} data-testid="guide-open">{j.open.label}</a>
          {j.good && <p className="rounded-[16px] px-4 py-3.5 mt-3.5 text-[14px] leading-relaxed" style={{ background: 'rgba(59,130,246,.13)', border: '1px solid rgba(59,130,246,.4)', color: 'var(--text-primary)' }} data-testid="guide-good">{j.good}</p>}
          {more.length > 0 && (
            <Section title="More like this" testId="guide-more">
              <Rows>{more.map(x => (
                <Link key={x.id} href={`/admin/guide/${x.id}${g.query}`} className="flex items-center gap-3 px-3.5 py-2" style={{ minHeight: 54 }}>
                  <JobIcon name={x.icon} size={32} /><span className="flex-1 min-w-0 text-[14.5px] font-bold" style={{ color: 'var(--text-primary)' }}>{x.title}</span><span aria-hidden className="text-[20px] leading-none" style={{ color: 'var(--text-subtle)' }}>›</span>
                </Link>))}</Rows>
            </Section>
          )}
        </div>
      </div>
    </div>
  )
}
