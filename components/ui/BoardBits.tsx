// Small shared pieces of the Board look used across the player pages (tournaments, ladders, a player's page,
// Membership): the blue hero card, the white pill, section labels, medal rank tiles and a progress bar.
import type { CSSProperties, ReactNode } from 'react'
import Link from 'next/link'
import Glyph from '@/components/ui/Glyph'

export const HERO_BG = 'radial-gradient(120% 120% at 100% 0%, rgba(127,176,255,.35), transparent 55%), linear-gradient(160deg, #2f6fd6, #1d3f8d)'
export const cardStyle: CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }

export function Hero({ children, testId, className = '' }: { children: ReactNode; testId?: string; className?: string }) {
  return (
    <div className={`rounded-[20px] p-5 md:p-6 text-white ${className}`} data-testid={testId}
      style={{ background: HERO_BG, boxShadow: '0 14px 30px rgba(29,63,141,.28)' }}>
      {children}
    </div>
  )
}

// The white pill on a blue card ("AMERICANO", "LADDER", "YOUR PLAN").
export function Pill({ children, testId }: { children: ReactNode; testId?: string }) {
  return <span className="inline-block rounded-full px-3 py-1 text-[11px] font-black uppercase" data-testid={testId} style={{ background: '#fff', color: '#0f151c', letterSpacing: '0.08em' }}>{children}</span>
}

// A see-through chip on a blue card.
export function HeroChip({ children, tone = 'glass', testId }: { children: ReactNode; tone?: 'glass' | 'live'; testId?: string }) {
  const s: CSSProperties = tone === 'live' ? { background: 'rgba(34,176,108,.28)', color: '#c4f7dc' } : { background: 'rgba(255,255,255,.16)', color: '#fff' }
  return <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-extrabold whitespace-nowrap" style={s} data-testid={testId}>{children}</span>
}

export function SectionLabel({ children, tone = 'blue', className = '' }: { children: ReactNode; tone?: 'blue' | 'amber'; className?: string }) {
  return (
    <div className={`text-[11.5px] font-extrabold uppercase mb-2.5 ml-0.5 ${className}`}
      style={{ letterSpacing: '0.14em', color: tone === 'amber' ? 'var(--busy-amber)' : 'var(--label-blue)' }}>{children}</div>
  )
}

// The winner's gold: yellow all the way across, so it never reads as the orange kept for money owed.
export const GOLD_BG = 'linear-gradient(120deg, #ffe88a, #f3cd2f)', GOLD_INK = '#14210a'
const MEDALS: Record<number, string> = { 1: '#f5d033', 2: '#cfd6de', 3: '#d9905a' }
// A rank in a rounded square: gold, silver and bronze for the top three.
export function RankTile({ rank, size = 32, medals = true }: { rank: number; size?: number; medals?: boolean }) {
  const m = medals ? MEDALS[rank] : undefined
  return (
    <span className="shrink-0 inline-flex items-center justify-center font-black" data-medal={m ? rank : undefined}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.32), fontSize: size > 30 ? 15 : 13, background: m ?? 'var(--bg-raised)', color: m ? '#1b2128' : 'var(--text-muted)' }}>
      {rank}
    </span>
  )
}

// A thin bar on the blue hero: how far through something is (0 to 1).
export function HeroProgress({ value, testId }: { value: number; testId?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100
  return (
    <div className="h-2 rounded-full overflow-hidden mt-1.5" style={{ background: 'rgba(255,255,255,.18)' }} data-testid={testId} data-value={Math.round(pct)}>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: '#d4f53c' }} />
    </div>
  )
}

// A blue tile with a small label over a number (COURT 3, DEC 12, PACK 10).
export function NumTile({ top, big, size = 44 }: { top: string; big: ReactNode; size?: number }) {
  const long = String(big).length > 2
  return (
    <span aria-hidden className="shrink-0 inline-flex flex-col items-center justify-center text-white font-black"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', boxShadow: '0 2px 0 rgba(0,0,0,.2)' }}>
      <span style={{ fontSize: Math.max(7, size * 0.17), letterSpacing: '0.08em', color: '#cfe0ff' }}>{top}</span>
      <span className="leading-none" style={{ fontSize: long ? size * 0.32 : size * 0.44 }}>{big}</span>
    </span>
  )
}

// A heading above a list, in normal letters, with a quiet word on the right ("2 to score").
export function ListHead({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3 px-1 mb-2"><h2 className="text-[16px] font-black" style={{ color: 'var(--text-primary)' }}>{children}</h2>{note && <span className="text-[13px] font-bold" style={{ color: 'var(--label-blue)' }}>{note}</span>}</div>
}

// One card of rows with a line between them.
export function RowBox({ children, testId, list = false }: { children: ReactNode; testId?: string; list?: boolean }) {
  return <div className="rounded-[18px] overflow-hidden [&>*+*]:border-t [&>*]:border-[var(--border)]" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid={testId} data-list={list ? '' : undefined}>{children}</div>
}

// Tabs under a header (Leaderboard, Matches, Info). On a computer everything shows at once, so they're for phones.
export function PhoneTabs<K extends string>({ tabs, value, onPick }: { tabs: { key: K; label: string }[]; value: K; onPick: (k: K) => void }) {
  return (
    <div className="flex gap-1 rounded-[16px] p-1 lg:hidden" role="tablist" style={{ background: 'var(--bg-raised)' }} data-testid="hub-tabs">
      {tabs.map(t => (
        <button key={t.key} type="button" role="tab" aria-selected={value === t.key} data-on={value === t.key} onClick={() => onPick(t.key)} data-testid={`hub-tab-${t.key}`}
          className="wh-seg flex-1 rounded-[12px] px-1 text-[13px] font-extrabold" style={{ minHeight: 44, color: 'var(--text-muted)' }}>{t.label}</button>
      ))}
    </div>
  )
}

// A row that opens something: icon, title and a quiet line. A link when it has an address; red for something that ends it.
export function ActionRow({ icon, title, sub, href, onClick, red = false, testId }: { icon: string; title: string; sub?: string; href?: string; onClick?: () => void; red?: boolean; testId?: string }) {
  const inner = (
    <>
      <span aria-hidden className="shrink-0 grid place-items-center rounded-[11px] text-[17px]" style={{ width: 36, height: 36, color: red ? 'var(--brand-crimson)' : '#fff', background: red ? 'rgba(229,72,77,.16)' : 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}><Glyph name={icon as any} /></span>
      <span className="flex-1 min-w-0"><span className="block text-[15px] font-bold" style={{ color: red ? 'var(--brand-crimson)' : 'var(--text-primary)' }}>{title}</span>{sub && <span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{sub}</span>}</span>
      <span aria-hidden className="text-[20px] leading-none shrink-0" style={{ color: 'var(--text-subtle)' }}>›</span>
    </>
  )
  const cls = 'w-full flex items-center gap-3 px-3.5 py-2.5 text-left'
  return href ? <Link href={href} className={cls} style={{ minHeight: 58 }} data-testid={testId}>{inner}</Link> : <button type="button" onClick={onClick} className={cls} style={{ minHeight: 58 }} data-testid={testId}>{inner}</button>
}

// Plain facts, label on the left ("Prizes", "Court credit for the top 3").
export function FactRows({ rows, testId }: { rows: { k: string; v: ReactNode; testId?: string }[]; testId?: string }) {
  return (
    <div className="rounded-[18px] px-4 py-0.5 [&>*+*]:border-t [&>*]:border-[var(--border)]" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid={testId}>
      {rows.map(r => <div key={r.k} className="flex justify-between gap-4 py-2.5 text-[14px]" data-testid={r.testId}><span style={{ color: 'var(--text-muted)' }}>{r.k}</span><span className="text-right font-bold" style={{ color: 'var(--text-primary)' }}>{r.v}</span></div>)}
    </div>
  )
}
