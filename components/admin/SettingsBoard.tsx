'use client'

// Club settings, layout A: every setting is a tile showing what it is set to now, grouped under four headings, so the
// whole page fits on about one screen. Tapping a tile opens just that setting in a drawer (on the right on a computer,
// a sheet from the bottom on a phone). Things still to do are flagged amber.

import { useEffect, useRef } from 'react'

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

const FLAG: Record<TileFlag['tone'], { bg: string; fg: string }> = {
  todo: { bg: 'var(--brand-yellow-muted)', fg: 'var(--busy-amber)' },
  add: { bg: 'var(--brand-yellow-muted)', fg: 'var(--busy-amber)' },
  on: { bg: 'var(--brand-green-muted)', fg: 'var(--brand-green)' },
}

function Tile({ t, active, onOpen }: { t: SettingTile; active: boolean; onOpen: (key: string) => void }) {
  const body = (
    <>
      <span className="block text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>{t.label}</span>
      <span className="flex items-center gap-2 mt-1.5 min-w-0">
        <span className="text-[20px] font-extrabold leading-tight truncate" style={{ letterSpacing: '-0.01em', color: 'var(--text-primary)' }} data-testid="setting-value">{t.value}</span>
        {t.flag && <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold" style={{ background: FLAG[t.flag.tone].bg, color: FLAG[t.flag.tone].fg }} data-testid="setting-flag">{t.flag.text}</span>}
      </span>
      <span className="block text-[12.5px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>{t.sub}</span>
      <span className="block text-[13px] font-bold mt-auto pt-2" style={{ color: 'var(--link-change)' }}>{t.action} ›</span>
    </>
  )
  const cls = 'flex flex-col text-left rounded-[18px] p-4 min-w-0 h-full transition-colors'
  const style = { minHeight: 132, background: 'var(--bg-surface)', border: active ? '1.5px solid var(--brand-primary)' : '1px solid var(--border)', boxShadow: active ? '0 0 0 3px var(--brand-primary-muted)' : undefined }
  return t.href
    ? <a href={t.href} className={cls} style={style} data-testid={`setting-${t.key}`}>{body}</a>
    : <button type="button" onClick={() => onOpen(t.key)} className={cls} style={style} data-testid={`setting-${t.key}`} aria-haspopup="dialog">{body}</button>
}

export function SettingsTiles({ groups, open, onOpen }: { groups: TileGroup[]; open: string | null; onOpen: (key: string) => void }) {
  return (
    <div className="flex flex-col gap-5" data-testid="settings-board">
      {groups.filter(g => g.tiles.length > 0).map(g => (
        <section key={g.title}>
          <h2 className="text-[11.5px] font-extrabold uppercase mb-2 px-0.5" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>{g.title}</h2>
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {g.tiles.map(t => <Tile key={t.key} t={t} active={open === t.key} onOpen={onOpen} />)}
          </div>
        </section>
      ))}
    </div>
  )
}

// The drawer: one setting at a time. Esc, the ✕ or a tap outside closes it.
export function SettingsDrawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    const was = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = was }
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
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 pt-5 pb-3" style={{ background: 'var(--bg-base)' }}>
          <h2 className="text-xl font-extrabold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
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
