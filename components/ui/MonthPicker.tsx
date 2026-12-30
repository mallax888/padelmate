'use client'
// "November 2026  Change ›" under a title: the months open in a pop-up, instead of a row of buttons on the page.
import { useState } from 'react'
import Link from 'next/link'
import Sheet from '@/components/ui/Sheet'

export default function MonthPicker({ months, current, sub, testId, itemTestId }: { months: { key: string; label: string; href: string }[]; current: string; sub?: string; testId: string; itemTestId?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <span data-testid={`${testId}-now`}>{months.find(m => m.key === current)?.label}</span>{' '}
      <button type="button" onClick={() => setOpen(true)} data-testid={`${testId}-change`} className="font-extrabold whitespace-nowrap px-1 -my-3" style={{ minHeight: 44, color: 'var(--label-blue)' }}>Change ›</button>
      {open && (
        <Sheet label="Month" title="Which month?" sub={sub} cancelText="Close" onClose={() => setOpen(false)} testId={`${testId}-sheet`}>
          <div className="grid grid-cols-2 gap-2 mt-4" data-testid={testId}>
            {months.map(m => (
              <Link key={m.key} href={m.href} onClick={() => setOpen(false)} aria-current={m.key === current ? 'true' : undefined} data-testid={itemTestId ? `${itemTestId}-${m.key}` : undefined} data-on={m.key === current}
                className="wh-seg rounded-[14px] px-3 text-[14px] font-extrabold inline-flex items-center justify-center" style={{ minHeight: 48, background: 'var(--bg-base)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>{m.label}</Link>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}
