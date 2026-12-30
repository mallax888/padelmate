'use client'
// "How do I…?": every job in groups, and a box that finds one by any word ("refund", "walk in").
import { useState } from 'react'
import Link from 'next/link'
import { JobIcon } from '@/components/guide/GuideBits'
import { GROUPS, findJobs, type Job } from '@/lib/guide'

const Card = ({ jobs, q }: { jobs: Job[]; q: string }) => (
  <div className="rounded-[18px] overflow-hidden [&>*+*]:border-t [&>*]:border-[var(--border)]" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
    {jobs.map(j => (
      <Link key={j.id} href={`/admin/guide/${j.id}${q}`} className="flex items-center gap-3.5 px-3.5 py-2.5" style={{ minHeight: 62 }} data-testid="guide-job">
        <JobIcon name={j.icon} />
        <span className="min-w-0 flex-1 text-[15px] font-bold leading-snug" style={{ color: 'var(--text-primary)' }}>{j.title}</span>
        <span aria-hidden className="text-[20px] leading-none shrink-0" style={{ color: 'var(--text-subtle)' }}>›</span>
      </Link>
    ))}
  </div>
)

export default function GuideList({ jobs, query }: { jobs: Job[]; /** Keeps the club picked: "?venue=…". */ query: string }) {
  const [typed, setTyped] = useState('')
  const found = typed.trim() ? findJobs(jobs, typed) : null
  return (
    <>
      <div className="relative lg:max-w-[540px]">
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input type="search" value={typed} onChange={e => setTyped(e.target.value)} placeholder="Type a word, like refund" aria-label="Find an answer" data-testid="guide-search" className="input w-full" style={{ minHeight: 50, borderRadius: 16, paddingLeft: 44 }} />
      </div>
      <div aria-live="polite">
        {found ? (
          <div className="mt-4 lg:max-w-[540px]" data-testid="guide-found">
            {found.length ? <Card jobs={found} q={query} />
              : <p className="text-[14px] px-1" style={{ color: 'var(--text-muted)' }} data-testid="guide-none">Nothing for that word. Try another, or <Link href="/contact" className="font-extrabold" style={{ color: 'var(--label-blue)' }}>ask us</Link>.</p>}
          </div>
        ) : (
          <div className="lg:columns-2 lg:gap-4">
            {GROUPS.map(g => { const list = jobs.filter(j => j.group === g); return list.length === 0 ? null : (
              <section key={g} className="pt-5 lg:break-inside-avoid" data-testid="guide-group">
                <h2 className="text-[16px] font-black px-1 mb-2" style={{ color: 'var(--text-primary)' }}>{g}</h2>
                <Card jobs={list} q={query} />
              </section>) })}
          </div>
        )}
      </div>
    </>
  )
}
