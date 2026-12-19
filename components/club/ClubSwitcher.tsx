'use client'
// One login, several clubs (072): the investor's (or manager's) clubs in a row at the top of the club pages, like tabs.
// Tap a club to look at it, "All clubs" for the leaderboard, + to add another. A club waiting for PadelTech's approval
// shows dimmed as Pending. One club and nothing pending: just that club and the +, so adding one is easy to find.
import { useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import type { SwitcherView } from '@/lib/multi-club-server'
import { VENUES } from '@/lib/venues'

const TINTS = ['#7c4dff', '#10a37f', '#e5482c', '#e0a400', '#2a8fbd', '#c2417a']
// Each club keeps one colour everywhere: its place in PadelTech's club list (neighbouring clubs never match).
export const clubTint = (slug: string) => {
  const i = VENUES.findIndex(v => v.slug === slug)
  return TINTS[(i >= 0 ? i : Array.from(slug).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)) % TINTS.length]
}
export const clubShort = (name: string) => name.replace(/^Pacific Padel /, '').replace(/ Padel( Club)?$/, '')
export const initials = (name: string) => {
  const words = clubShort(name).split(/\s+/).filter(w => /^[A-Za-z0-9]/.test(w))
  return (words.length > 1 ? words.slice(0, 2).map(w => w[0]).join('') : (words[0] ?? 'C').slice(0, 2)).toUpperCase()
}

export function ClubDot({ slug, name, size = 30 }: { slug: string; name: string; size?: number }) {
  return (
    <span aria-hidden className="shrink-0 rounded-full inline-flex items-center justify-center font-black text-white"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.34), background: clubTint(slug) }}>{initials(name)}</span>
  )
}

export default function ClubSwitcher({ view }: { view: SwitcherView }) {
  const path = usePathname() ?? ''
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  if (!path.startsWith('/admin') || path.startsWith('/admin/platform')) return null
  const many = view.clubs.length > 1
  // A manager with one club has nothing to switch.
  if (!view.investor && !many) return null
  const onAll = path.startsWith('/admin/clubs') && !path.startsWith('/admin/clubs/add')

  const go = async (slug: string) => {
    if (busy) return
    if (slug === view.current && !onAll) return
    setBusy(slug)
    const res = await fetch('/api/club/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: slug }) }).catch(() => null)
    const d = await res?.json().catch(() => ({}))
    setBusy(null)
    if (!res?.ok) { toast.error(d?.error ?? 'Could not switch clubs. Try again.'); return }
    if (path.startsWith('/admin/clubs')) router.push(view.investor ? '/admin/money' : '/admin/today')
    router.refresh()
  }

  const pill = 'shrink-0 inline-flex items-center gap-2 rounded-full pl-1.5 pr-4 text-[14px] font-extrabold whitespace-nowrap transition-colors'
  const on = { background: 'var(--text-primary)', color: 'var(--bg-base)' }
  const off = { background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border)' }
  return (
    <nav aria-label="Your clubs" data-testid="club-switcher" className="-mx-1 mb-5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
      <div className="flex items-center gap-2 px-1 py-0.5">
        {view.investor && (many || view.pending.length > 0) && (
          <Link href="/admin/clubs" data-testid="club-pill-all" aria-current={onAll ? 'page' : undefined} className={pill} style={{ minHeight: 42, ...(onAll ? on : off) }}>
            <span aria-hidden className="shrink-0 rounded-full inline-flex items-center justify-center font-black text-white" style={{ width: 30, height: 30, background: '#2f70cc', fontSize: 14 }}>∑</span>
            All clubs
          </Link>
        )}
        {view.clubs.map(c => {
          const active = !onAll && c.slug === view.current
          return (
            <button key={c.slug} type="button" onClick={() => go(c.slug)} disabled={!!busy} data-testid="club-pill" data-slug={c.slug} aria-current={active ? 'page' : undefined}
              className={pill} style={{ minHeight: 42, ...(active ? on : off), opacity: busy && busy !== c.slug ? 0.6 : 1 }}>
              <ClubDot slug={c.slug} name={c.name} />{busy === c.slug ? 'Opening…' : clubShort(c.name)}
            </button>
          )
        })}
        {view.pending.map(p => (
          <span key={p.id} className={pill} data-testid="club-pill-pending" title="Waiting for PadelTech to approve it" style={{ minHeight: 42, ...off, opacity: 0.55 }}>
            <span aria-hidden className="shrink-0 rounded-full inline-flex items-center justify-center font-black" style={{ width: 30, height: 30, border: '1.5px dashed var(--border-strong, var(--border))', fontSize: 11 }}>…</span>
            {p.name}<span className="text-[11px] font-black rounded-full px-2 py-0.5" style={{ background: 'rgba(242,140,56,.18)', color: 'var(--busy-amber)' }}>Pending</span>
          </span>
        ))}
        {view.investor && (
          <Link href="/admin/clubs/add" aria-label="Add another club" data-testid="club-pill-add" className="shrink-0 inline-flex items-center justify-center rounded-full text-[20px] font-bold"
            style={{ width: 42, height: 42, border: '1.5px dashed var(--border-strong, var(--border))', color: 'var(--brand-primary-text)' }}>+</Link>
        )}
      </div>
    </nav>
  )
}
