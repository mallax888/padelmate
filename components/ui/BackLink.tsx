'use client'
// "‹ Back" for pages outside the app's menus (club page, poster, stop texts…): the page you came from, else `fallback`.
import { useRouter } from 'next/navigation'
import { goBackOr } from '@/lib/back'
export default function BackLink({ fallback = '/', label = 'Back', className = '', style }: { fallback?: string; label?: string; className?: string; style?: React.CSSProperties }) {
  const router = useRouter()
  return (
    <button type="button" onClick={() => goBackOr(router, fallback)} data-testid="page-back" className={`text-[14px] font-extrabold py-2.5 -my-2.5 ${className}`}
      style={{ color: 'var(--brand-primary-text)', background: 'none', border: 0, padding: 0, cursor: 'pointer', ...style }}>‹ {label}</button>
  )
}
