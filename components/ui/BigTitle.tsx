// The page's name (.page-title in globals.css) with the page's one button on the right.
import type { ReactNode } from 'react'
import { LIME } from '@/components/ui/PageHero'

export default function BigTitle({ children, action, className = 'mb-4' }: { children: string; action?: ReactNode; className?: string }) {
  return (
    <div className={`flex items-center justify-between gap-3 ${className}`} style={{ userSelect: 'none' }}>
      <h1 className="page-title min-w-0" data-testid="big-title">{children}</h1>
      {/* The button is taller than the words: it hangs over the edges, so the page's name sits where every other page's does. */}
      {action && <span className="shrink-0 inline-flex -my-2">{action}</span>}
    </div>
  )
}
export const TitleButton = 'shrink-0 rounded-[14px] px-4 sm:px-5 text-[14px] font-black inline-flex items-center justify-center'
export const titleButtonStyle = { minHeight: 44, background: LIME, color: '#17240a' } as const
