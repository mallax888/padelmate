'use client'
import toast from 'react-hot-toast'

// Share the results page: the phone's share sheet, or copy the link on a computer.
export default function ShareResultsButton({ title, className, style }: { title: string; className?: string; style?: React.CSSProperties }) {
  const share = async () => {
    const url = window.location.href
    try {
      if (navigator.share) await navigator.share({ title, text: `${title}: the results`, url })
      else { await navigator.clipboard.writeText(url); toast.success('Link copied') }
    } catch { /* closed */ }
  }
  return <button type="button" onClick={share} className={className} style={style} data-testid="shared-share">Share results</button>
}
