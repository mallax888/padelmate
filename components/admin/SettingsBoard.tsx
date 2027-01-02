'use client'

// Club settings: every setting, and what it is set to now, under four headings. On a computer each is a tile, so the
// whole page fits about one screen; on a phone each is a row in a short list. Tapping one opens just that setting in a
// drawer (on the right on a computer, a sheet from the bottom on a phone). Things still to do are flagged in lime.

import PullBar from '@/components/ui/PullBar'
import { useEffect, useRef } from 'react'
import Glyph from '@/components/ui/Glyph'
import { CardIcon, WalletIcon } from '@/components/ui/Icons'

export type TileFlag = { text: string; tone: 'todo' | 'on' | 'add' }
export type SettingTile = {
  key: string
  label: string
  value: string
  sub: string
  action: string
  flag?: TileFlag | null
  href?: string // a tile that is a link to another page (the starter pack) instead of a drawer
}
export type TileGroup = { title: string; tiles: SettingTile[] }

const ICON: Record<string, React.ComponentProps<typeof Glyph>['name']> = { hours: 'clock', courts: 'grid', coaches: 'people', hire: 'racket', cancellation: 'cross', regulars: 'repeat', gifts: 'gift', plans: 'medal', budget: 'trend', 'running-costs': 'tag', 'booking-link': 'link', briefing: 'sun', 'club-tv': 'screen', starter: 'bag' }

// One button that is a row on a phone and a tile from 640px up.
function Tile({ t, active, first, onOpen }: { t: SettingTile; active: boolean; first: boolean; onOpen: (key: string) => void }) {
  const todo = !!t.flag && t.flag.tone !== 'on', must = t.flag?.tone === 'todo'
  const body = (
    <>
      <span aria-hidden className="sm:hidden shrink-0 grid place-items-center rounded-[11px] text-white text-[17px]" style={{ width: 36, height: 36, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}>{t.key === 'payouts' ? <CardIcon size={17} /> : t.key === 'packs' ? <WalletIcon size={17} /> : <Glyph name={ICON[t.key] ?? 'tool'} />}</span>
      <span className="flex-1 sm:flex-none min-w-0 text-[15px] font-bold sm:text-[13.5px] sm:font-bold text-[var(--text-primary)] sm:text-[var(--text-muted)]">{t.label}</span>
      <span className="flex items-center gap-2 sm:mt-1.5 min-w-0 max-w-[48%] sm:max-w-full">
        {must && <span className="sm:hidden inline-flex items-center gap-2 text-[13.5px] font-extrabold whitespace-nowrap" style={{ color: 'var(--lime-text)' }}><span aria-hidden className="rounded-full" style={{ width: 8, height: 8, background: 'var(--lime-text)' }} />To do</span>}
        <span className={`${must ? 'hidden sm:block ' : ''}truncate leading-tight text-[13.5px] font-bold sm:text-[20px] sm:font-extrabold text-[var(--text-muted)] sm:text-[var(--text-primary)]`} data-testid="setting-value">{t.value}</span>
        {t.flag && <span className="hidden sm:inline shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold" style={todo ? { background: 'color-mix(in srgb, var(--lime-text) 16%, transparent)', color: 'var(--lime-text)' } : { background: 'var(--brand-green-muted)', color: 'var(--brand-green)' }} data-testid="setting-flag">{t.flag.text}</span>}
      </span>
      <span aria-hidden className="sm:hidden shrink-0 text-[20px] leading-none" style={{ color: 'var(--text-subtle)' }}>›</span>
      <span className="hidden sm:block text-[12.5px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>{t.sub}</span>
      <span className="hidden sm:block text-[13px] font-bold mt-auto pt-2" style={{ color: 'var(--link-change)' }}>{t.action} ›</span>
    </>
  )
  const cls = `setting-tile flex items-center sm:items-start gap-3 sm:gap-0 sm:flex-col text-left px-3.5 py-2 sm:p-4 min-w-0 w-full sm:h-full min-h-[54px] sm:min-h-[132px] sm:rounded-[18px] ${first ? '' : 'border-t'} sm:border border-[var(--border)] sm:bg-[var(--bg-surface)] ${active ? 'sm:border-[var(--brand-primary)] sm:shadow-[0_0_0_3px_var(--brand-primary-muted)]' : ''}`
  return t.href
    ? <a href={t.href} className={cls} data-testid={`setting-${t.key}`}>{body}</a>
    : <button type="button" onClick={() => onOpen(t.key)} className={cls} data-testid={`setting-${t.key}`} aria-haspopup="dialog">{body}</button>
}

export function SettingsTiles({ groups, open, onOpen }: { groups: TileGroup[]; open: string | null; onOpen: (key: string) => void }) {
  return (
    <div className="flex flex-col gap-5" data-testid="settings-board">
      {groups.filter(g => g.tiles.length > 0).map(g => (
        <section key={g.title}>
          <h2 className="text-[16px] font-black mb-2 px-1" style={{ color: 'var(--text-primary)' }}>{g.title}</h2>
          <div className={`grid sm:gap-3 grid-cols-1 sm:grid-cols-2 ${g.tiles.length === 4 ? "" : "lg:grid-cols-3"} rounded-[18px] sm:rounded-none overflow-hidden sm:overflow-visible border sm:border-0 border-[var(--border)] bg-[var(--bg-surface)] sm:bg-transparent`}>
            {/* Four settings sit two by two, so none is left on a line of its own. */}
            {g.tiles.map((t, i) => <Tile key={t.key} t={t} active={open === t.key} first={i === 0} onOpen={onOpen} />)}
          </div>
        </section>
      ))}
    </div>
  )
}

// The drawer: one setting at a time. Esc, the ✕ or a tap outside closes it.
export function SettingsDrawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.sheet-panel[role=dialog]')) onClose() }
    window.addEventListener('keydown', key, true) // first, while a pop-up on top is still there to be seen
    return () => { window.removeEventListener('keydown', key, true) }
  }, [onClose])
  // The phone's Back closes the drawer (it doesn't leave Club settings). Opening adds one step; closing another way
  // takes it off again.
  const closeRef = useRef(onClose); closeRef.current = onClose
  useEffect(() => {
    let mine = true
    try { window.history.pushState({ ...(window.history.state || {}), ptPanel: true }, '') } catch { mine = false }
    const onPop = () => { if (mine) { mine = false; closeRef.current() } }
    window.addEventListener('popstate', onPop)
    return () => { window.removeEventListener('popstate', onPop); if (mine && window.history.state?.ptPanel) window.history.back() }
  }, [])
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end" style={{ background: 'rgba(5,10,18,0.55)' }}
      role="dialog" aria-modal="true" aria-label={title} onClick={e => { if (e.target === e.currentTarget) onClose() }} data-testid="settings-drawer">
      <div className="w-full md:w-[460px] max-h-[88vh] md:max-h-none md:h-full overflow-y-auto rounded-t-[22px] md:rounded-none md:rounded-l-[22px] sheet-panel"
        style={{ background: 'var(--bg-base)', borderLeft: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
        <PullBar className="md:hidden mt-2.5" onClose={onClose} />
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 pt-3 md:pt-5 pb-3" style={{ background: 'var(--bg-base)' }}>
          <h2 className="page-title" style={{ fontSize: 24 }}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" data-testid="settings-drawer-close"
            className="inline-flex items-center justify-center rounded-full shrink-0" style={{ width: 36, height: 36, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
        <div className="px-5 pb-6 flex flex-col gap-4">{children}</div>
      </div>
    </div>
  )
}
