'use client'
// Choosing a club when you look after more than one: a slim pill with the club's badge, its name, city and country.
// Tapping it opens "Switch club": the country first (flags), then its cities, then its clubs as cards. A sheet from
// the bottom on a phone, a pop-up in the middle on a computer. Used on every owner and front desk page with clubs.
import { SheetHead, SheetLabel } from '@/components/ui/Sheet'
import { rememberAdminClub } from '@/lib/admin-club'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { clubTree, placeOf, type TreeClub } from '@/lib/club-tree'
import { VENUES } from '@/lib/venues'

const PICKED = { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' } as const
// Each club keeps the same badge colour everywhere.
const BADGES = ['linear-gradient(150deg,#3b82f6,#1d3f8d)', 'linear-gradient(150deg,#14b8a6,#0f5f6b)', 'linear-gradient(150deg,#8b5cf6,#43308f)', 'linear-gradient(150deg,#f59e0b,#9a4d06)', 'linear-gradient(150deg,#ec4899,#8a1f56)']
// By the club's place in the app's list, so clubs next to each other never share a colour.
const badgeOf = (slug: string) => { const i = VENUES.findIndex(v => v.slug === slug); return BADGES[(i >= 0 ? i : Array.from(slug).reduce((h, c) => h + c.charCodeAt(0), 0)) % BADGES.length] }
const SHORT: Record<string, string> = { 'New Zealand': 'NZ', 'South Africa': 'S. Africa' }
// "Pacific Padel Takapuna · Live" -> "PT": the first letters of the first and last words, before any " · ".
function initials(name: string): string {
  const words = name.split(' · ')[0].replace(/[^A-Za-z0-9À-ÿ ]/g, ' ').split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  return (words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[words.length - 1][0]).toUpperCase()
}
// "Takapuna, Auckland": the suburb from the address (its last part without numbers) and the city.
function areaOf(slug: string): string {
  const v = VENUES.find(x => x.slug === slug)
  if (!v) return ''
  const parts = v.address.split(',').map(x => x.trim().replace(/\s+\d{4,}$/, '')).filter(x => x && x !== v.region && !/\d/.test(x))
  const suburb = parts[parts.length - 1]
  return suburb ? `${suburb}, ${v.region}` : v.region
}

function Badge({ slug, name, size }: { slug: string; name: string; size: number }) {
  return (
    <span aria-hidden className="inline-flex items-center justify-center shrink-0 text-white font-black"
      style={{ width: size, height: size, borderRadius: size >= 40 ? 13 : '50%', background: badgeOf(slug), fontSize: size >= 40 ? 14 : 12, letterSpacing: '0.02em' }}>{initials(name)}</span>
  )
}

function Flag({ src, w = 20, h = 14 }: { src: string; w?: number; h?: number }) {
  if (!src) return null
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" aria-hidden className="shrink-0 rounded-[3px]" style={{ width: w, height: h, objectFit: 'cover' }} />
}

// Picking a club either opens a link (hrefPrefix + slug) or, inside a page that keeps its own state, calls onPick.
// With no club chosen yet (current empty) the pill asks to choose one.
export default function ClubPicker({ choices, current, hrefPrefix, onPick, className = 'mb-4', testId = 'club-choices' }: {
  choices: TreeClub[]; current: string; hrefPrefix?: string; onPick?: (slug: string) => void; className?: string; testId?: string
}) {
  const tree = useMemo(() => clubTree(choices), [choices])
  const placed = placeOf(tree, current)
  const here = placed ?? { country: tree[0]?.name ?? '', city: tree[0]?.cities[0]?.name ?? '' }
  const currentName = choices.find(c => c.slug === current)?.name ?? ''
  const [open, setOpen] = useState(false)
  const [country, setCountry] = useState(here.country)
  const [city, setCity] = useState(here.city)

  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [open])

  const toggle = () => { if (!open) { setCountry(here.country); setCity(here.city) } setOpen(o => !o) }
  const shownCountry = tree.find(c => c.name === country) ?? tree[0]
  const shownCity = shownCountry?.cities.find(c => c.name === city) ?? shownCountry?.cities[0]

  return (
    <div className={`relative ${className}`} data-testid={testId}>
      <button type="button" onClick={toggle} aria-expanded={open} aria-haspopup="dialog" data-testid="club-picker"
        className="flex items-center gap-3 w-full lg:w-auto lg:min-w-[340px] max-w-full rounded-full pl-1.5 pr-2 py-1.5 text-left"
        style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
        {placed ? <Badge slug={current} name={currentName} size={38} /> : <span aria-hidden className="inline-flex items-center justify-center shrink-0 rounded-full text-[15px] font-black" style={{ width: 38, height: 38, background: 'var(--bg-raised)', color: 'var(--text-subtle)' }}>?</span>}
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-extrabold truncate" style={{ color: placed ? 'var(--text-primary)' : 'var(--text-subtle)' }} data-testid="picker-here-club">{placed ? currentName : 'Choose a club'}</span>
          {placed && (
            <span className="flex items-center gap-1 text-[12px] font-semibold truncate" style={{ color: 'var(--text-muted)' }}>
              <span data-testid="picker-here-city">{here.city}</span><span aria-hidden>·</span><span data-testid="picker-here-country">{here.country}</span>
            </span>
          )}
        </span>
        <span aria-hidden className="shrink-0 inline-flex items-center justify-center rounded-full text-[12px] font-black" style={{ width: 30, height: 30, ...PICKED }}>▾</span>
      </button>

      {open && shownCountry && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" style={{ background: 'rgba(5,10,18,0.6)' }} onClick={e => e.target === e.currentTarget && setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Switch club" data-testid="club-picker-panel"
            className="sheet-panel w-full sm:max-w-[520px] max-h-[88vh] overflow-y-auto rounded-t-[26px] sm:rounded-[24px] px-4 sm:px-5 pt-2.5 sm:pt-5"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: '0 30px 60px rgba(0,0,0,.45)', paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
            <div aria-hidden className="sm:hidden mx-auto mb-3 rounded-full" style={{ width: 40, height: 5, background: 'var(--border)' }} />
            <SheetHead title="Switch club" onClose={() => setOpen(false)} />

            <SheetLabel>Country</SheetLabel>
            <div className="flex gap-1 p-1 rounded-full overflow-x-auto" style={{ background: 'var(--bg-base)' }}>
              {tree.map(c => (
                <button key={c.name} type="button" onClick={() => { setCountry(c.name); setCity(c.cities[0].name) }} aria-pressed={c.name === shownCountry.name} data-testid={`picker-country-${c.name}`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-extrabold whitespace-nowrap"
                  style={c.name === shownCountry.name ? PICKED : { color: 'var(--text-muted)' }}>
                  <Flag src={c.flag} />{SHORT[c.name] ?? c.name}
                </button>
              ))}
            </div>

            <SheetLabel>City</SheetLabel>
            <div className="flex flex-wrap gap-2">
              {shownCountry.cities.map(t => (
                <button key={t.name} type="button" onClick={() => setCity(t.name)} aria-pressed={t.name === shownCity?.name} data-testid={`picker-city-${t.name}`}
                  className="rounded-full px-3.5 py-2 text-[13px] font-extrabold whitespace-nowrap"
                  style={t.name === shownCity?.name ? { ...PICKED, border: '1px solid transparent' } : { background: 'var(--bg-base)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                  {t.name} <b className="ml-0.5" style={{ color: t.name === shownCity?.name ? 'var(--today-block-fg)' : 'var(--label-blue)' }}>{t.clubs.length}</b>
                </button>
              ))}
            </div>

            <SheetLabel>Club</SheetLabel>
            <div className="flex flex-col gap-2">
              {(shownCity?.clubs ?? []).map(k => {
                const on = k.slug === current
                const cls = 'flex items-center gap-3 w-full rounded-[18px] p-2.5 text-left'
                const style = on ? { background: 'rgba(59,130,246,.14)', border: '1px solid rgba(127,176,255,.45)' } : { background: 'var(--bg-base)', border: '1px solid var(--border)' }
                const body = (
                  <>
                    <Badge slug={k.slug} name={k.name} size={42} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14.5px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{k.name}</span>
                      <span className="block text-[12px] truncate" style={{ color: 'var(--text-muted)' }}>{areaOf(k.slug)}</span>
                    </span>
                    {on && <span aria-hidden className="shrink-0 inline-flex items-center justify-center rounded-full text-[12px] font-black" style={{ width: 26, height: 26, ...PICKED }}>✓</span>}
                  </>
                )
                const pick = () => { setOpen(false); rememberAdminClub(k.slug); onPick?.(k.slug) }
                return onPick
                  ? <button key={k.slug} type="button" onClick={pick} className={cls} style={style} data-testid={`picker-club-${k.slug}`} aria-current={on ? 'true' : undefined}>{body}</button>
                  : <Link key={k.slug} href={`${hrefPrefix ?? '?venue='}${encodeURIComponent(k.slug)}`} onClick={pick} className={cls} style={style} data-testid={`picker-club-${k.slug}`} aria-current={on ? 'true' : undefined}>{body}</Link>
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
