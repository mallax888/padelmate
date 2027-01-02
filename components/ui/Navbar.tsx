'use client'

import { Logo } from '@/components/ui/BrandMark'
import Avatar from '@/components/ui/Avatar'
import Link from 'next/link'
import { Boy } from '@/components/ballboy/Art'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from './AuthProvider'
import { getInitials, cn } from '@/lib/utils'
import ThemeToggle from '@/components/ThemeToggle'
import PushNotificationToggle from '@/components/ui/PushNotificationToggle'
import NotificationBell from '@/components/ui/NotificationBell'
import ChatsButton from '@/components/chat/ChatsButton'
import SpecialsMenu from '@/components/ui/SpecialsMenu'
import { SPECIALS, cadencePill } from '@/lib/specials'
import Glyph from '@/components/ui/Glyph'
import { useEffect, useRef, useState } from 'react'
import ViewSwitch from '@/components/ui/ViewSwitch'
import { homePathFor, roleLabel, ADMIN_HOME, type ViewMode, type SwitchMode } from '@/lib/view-mode'
import { tierLabel } from '@/lib/plan-rules'
import { goBackOr, parentOf } from '@/lib/back'
import { onSteps } from '@/lib/use-step-back'
import { useBackCloses } from '@/lib/use-back-closes'

const ICONS: Record<string, JSX.Element> = {
  '/book': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>
  ),
  '/home': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h5v-6h4v6h5V10"/></svg>
  ),
  '/find-a-game': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
  ),
  '/mybookings': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
  ),
  '/membership': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>
  ),
  '/lessons': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg>
  ),
  '/gift': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18"/><path d="M12 8c-1.5-3-5-4-5-1.5S10 8 12 8zM12 8c1.5-3 5-4 5-1.5S14 8 12 8z"/></svg>
  ),
  '/wallet': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H17v3"/><path d="M3 7.5V17a2.5 2.5 0 0 0 2.5 2.5H20V8H5.5"/><circle cx="16.2" cy="13.7" r="0.9" fill="currentColor"/></svg>
  ),
  '/players': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
  ),
  '/record-match': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3a2 2 0 0 1-2 4M7 5H4a2 2 0 0 0 2 4"/></svg>
  ),
  '/admin': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2 4 6v6c0 5 3.4 8.4 8 10 4.6-1.6 8-5 8-10V6l-8-4z"/></svg>
  ),
  '/admin/money': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="2" x2="12" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
  ),
  '/admin/today': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
  ),
  '/admin?tab=board': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M3 9h18"/></svg>
  ),
  '/admin?tab=bookings': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>
  ),
  '/admin/setup': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>
  ),
  '/admin/report': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 17v-3M12 17v-6M16 17V9"/></svg>
  ),
  '/admin/suggestions': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>
  ),
  '/admin/guide': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.3 9.2a2.8 2.8 0 0 1 5.4.9c0 1.9-2.7 2.3-2.7 4M12 17.2h.01"/></svg>
  ),
  '/admin/starter': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8c-1.5-3-5-4-5-1.5S10 8 12 8zM12 8c1.5-3 5-4 5-1.5S14 8 12 8z"/></svg>
  ),
  '/admin/team': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>
  ),
  '/admin?tab=members': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
  ),
  '/admin?tab=analytics': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><path d="m7 15 4-5 3 3 5-7"/></svg>
  ),
  '/admin?tab=reports': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2h9l5 5v15H6z"/><path d="M15 2v5h5M9 13h6M9 17h6"/></svg>
  ),
  '/admin?tab=xero': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2v20M2 12h20"/></svg>
  ),
  '/platform': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>
  ),
  '/admin/numbers': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>
  ),
  '/platform/numbers': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>
  ),
  '/platform/ball-boy': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="14" r="7"/><path d="M5 12a7 7 0 0 1 14 0h3"/><path d="M9.5 16.5c1.4 1.4 3.6 1.4 5 0"/></svg>
  ),
  '/platform/launch': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 9 2 2 4-4M8 15h8"/></svg>
  ),
  '/tournaments': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3a2 2 0 0 1-2 4M7 5H4a2 2 0 0 0 2 4"/><circle cx="12" cy="9" r="2.2"/></svg>
  ),
  '/leagues': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="15" r="6"/><path d="M8.5 3h7l-2 7.3M10.5 10.3 8.5 3"/><path d="M12 13v4"/></svg>
  ),
  '/ladders': (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="6" y1="2" x2="6" y2="22"/><line x1="18" y1="2" x2="18" y2="22"/><line x1="6" y1="7" x2="18" y2="7"/><line x1="6" y1="12" x2="18" y2="12"/><line x1="6" y1="17" x2="18" y2="17"/></svg>
  ),
}

// Ordered by how often a member opens them, not by the order the journey
// happens in. "What have I got on this week" is the weekly habit; Open play
// is occasional discovery, so My bookings sits above it.
const NAV_ITEMS = [
  { href: '/home',        label: 'Home' },
  { href: '/book',        label: 'Book a court' },
  { href: '/mybookings',  label: 'My bookings' },
  { href: '/find-a-game', label: 'Play' },
  { href: '/wallet',      label: 'Padel Wallet' },
  { href: '/membership',  label: 'Membership' },
  { href: '/lessons',     label: 'Lessons' },
  { href: '/gift',        label: 'Gift cards' },
  { href: '/players',      label: 'Players' },
  { href: '/record-match', label: 'Record match' },
  { href: '/tournaments',  label: 'Tournaments' },
  { href: '/leagues',      label: 'Leagues' },
  { href: '/ladders',      label: 'Ladders' },
]

// The 4 most-used destinations get a permanent slot in the mobile bottom
// tab bar; everything else (Membership, Players, Record match, Admin,
// sign out) lives behind "More", which opens the existing full menu panel.
const TAB_BAR_ITEMS = [
  { href: '/home',        label: 'Home' },
  { href: '/book',        label: 'Book' },
  { href: '/mybookings',  label: 'Bookings' },
  { href: '/find-a-game', label: 'Play' },
]

// Two club modes, one job each. Manager mode runs the club, takings included; Owner mode answers
// "is my club making money?" and holds the money and settings pages. Phone: four tabs plus More.
// Shorter names for the bottom bar, where each tab is only as wide as a thumb.
const BAR_NAME: Record<string, string> = { '/platform': 'Clubs', '/platform/numbers': 'Numbers', '/platform/launch': 'Launch' }
type ClubItem = { href: string; label: string; tab: string | null }
const MANAGER_TAB_ITEMS: ClubItem[] = [
  { href: '/admin/today',          label: 'Today',     tab: null },
  { href: '/admin?tab=board',      label: 'Board',     tab: 'board' },
  { href: '/admin?tab=bookings',   label: 'Bookings',  tab: 'bookings' },
  { href: '/players',              label: 'Players',   tab: null },
]
// Courts, hours, prices and coaches: the parts of Club settings a manager looks after; and the team (managers only).
const MANAGER_SETUP_ITEM: ClubItem = { href: '/admin/setup', label: 'Courts & prices', tab: null } // short, so it fits on one line in the sidebar; the page itself says 'Courts, hours & prices'
const MANAGER_TEAM_ITEM: ClubItem = { href: '/admin/team', label: 'Team', tab: null }
// The club's starter pack (poster, launch message, first week): owners and managers both.
const STARTER_ITEM: ClubItem = { href: '/admin/starter', label: 'Starter pack', tab: null }
// Short answers for running a club (lib/guide.ts): managers and investors.
const GUIDE_ITEM: ClubItem = { href: '/admin/guide', label: 'How do I…?', tab: null }
// Ideas: managers see the five starter ideas and can suggest one to the owner (owners have Ideas in their tabs).
const MANAGER_IDEAS_ITEM: ClubItem = { href: '/admin/suggestions', label: 'Ideas', tab: null }
// A manager gets Money in Players' place (Players moves under More), unless an investor turned the money off for them.
const MONEY_ITEM: ClubItem = { href: '/admin/money', label: 'Money', tab: null }
const MANAGER_MONEY_TAB_ITEMS: ClubItem[] = [...MANAGER_TAB_ITEMS.slice(0, 3), MONEY_ITEM]
// Owner mode: Money holds the reports (Reports, Analytics, Monthly report and Court earnings open from its Go deeper list).
const OWNER_TAB_ITEMS: ClubItem[] = [
  MONEY_ITEM,
  { href: '/admin/suggestions',    label: 'Ideas',     tab: null },
  { href: '/admin/setup',          label: 'Settings',  tab: null },
  { href: '/admin/team',           label: 'Team',      tab: null },
]
const OWNER_MORE_ITEMS: ClubItem[] = [
  { href: '/admin/numbers',        label: 'Numbers',   tab: null },
  STARTER_ITEM,
  { href: '/admin?tab=xero',       label: 'Xero',      tab: 'xero' },
  GUIDE_ITEM,
]
const MANAGER_CLUB_ITEMS = NAV_ITEMS.filter(i => ['/players', '/tournaments', '/leagues', '/ladders'].includes(i.href))

// Primary items get their own row at the top of the sidebar; the rest sit
// under a "Club" group label. A sidebar has room to show everything at
// once, unlike the old horizontal bar, so there's no overflow menu to manage.
const PRIMARY_NAV_ITEMS = NAV_ITEMS.filter(i => ['/home', '/book', '/find-a-game', '/mybookings'].includes(i.href))
const CLUB_NAV_ITEMS = NAV_ITEMS.filter(i => !['/home', '/book', '/find-a-game', '/mybookings'].includes(i.href))

function SidebarLink({ href, label, active, onClick }: { href: string; label: string; active: boolean; onClick?: (e: React.MouseEvent) => void }) {
  return (
    // The page you are on is a white pill (dark words); every page has its icon in a soft rounded tile.
    <Link href={href} aria-current={active ? 'page' : undefined} onClick={onClick}
      className="sidebar-link flex items-center gap-2.5 px-1.5 py-1 rounded-[14px] text-[13.5px] transition-colors relative"
      style={{
        background: active ? 'var(--today-block-bg)' : 'transparent',
        color: active ? 'var(--today-block-fg)' : 'var(--text-primary)',
        boxShadow: active ? 'var(--today-block-shadow)' : undefined,
        fontWeight: active ? 800 : 600,
      }}
      onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'var(--bg-raised)' }}
      onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent' }}
    >
      <span className="inline-flex items-center justify-center shrink-0 rounded-[10px]" style={{ width: 30, height: 30, background: active ? '#0f151c' : 'var(--nav-tile-bg)', color: active ? '#ffffff' : 'var(--nav-tile-fg)' }}>
        <span style={{ width: 16, height: 16, display: 'inline-flex' }}>{ICONS[href] ?? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>}</span>
      </span>
      <span className="whitespace-nowrap" data-testid="sidebar-label">{label}</span>
    </Link>
  )
}

// You, at the bottom of the sidebar. The dots open a small menu: phone alerts and Sign out (red, last, so it is hard to hit by mistake).
function ProfileCard({ initials, name, who, onSignOut }: { initials: string; name: string; who: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away); window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div ref={ref} className="relative mt-3" data-testid="profile-card">
      {open && (
        <div role="menu" className="absolute left-0 right-0 bottom-full mb-2 rounded-[16px] p-2 z-50" data-testid="profile-menu"
          style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', boxShadow: '0 18px 40px rgba(0,0,0,0.45)' }}>
          <PushNotificationToggle variant="row" />
          <div style={{ borderTop: '1px solid var(--border)', margin: '4px 0' }} />
          <button type="button" role="menuitem" onClick={onSignOut} className="flex items-center gap-2.5 w-full px-2 py-2.5 rounded-[10px] text-[13.5px] font-extrabold whitespace-nowrap" style={{ color: 'var(--brand-crimson)' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10"/></svg>
            Sign out
          </button>
        </div>
      )}
      <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Your account"
        className="flex items-center gap-2.5 w-full p-2 rounded-[16px] text-left" style={{ background: open ? 'var(--bg-raised)' : 'transparent', border: '1px solid var(--border)' }}>
        <span className="inline-flex items-center justify-center shrink-0 font-extrabold text-white" style={{ width: 34, height: 34, borderRadius: 11, fontSize: 11.5, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}>{initials}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold leading-tight line-clamp-2 break-words" style={{ color: 'var(--text-primary)' }} data-testid="profile-name">{name}</span>
          <span className="inline-block text-[10.5px] font-extrabold capitalize rounded-full px-2 mt-0.5" style={{ background: 'rgba(156,194,255,0.14)', color: 'var(--label-blue)' }}>{who}</span>
        </span>
        <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ color: 'var(--text-muted)', flexShrink: 0 }}><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>
      </button>
    </div>
  )
}

// The More menu (phone): what isn't already a tab at the bottom, as tiles with an icon and a few words on what each is
// for; a short list (up to three) is rows instead. Lime icons for playing, blue for the club.
const MORE_ABOUT: Record<string, string> = {
  '/tournaments': 'Enter or start one', '/leagues': 'Weekly fixtures', '/ladders': 'Climb the ranks', '/record-match': 'Add your score',
  '/players': 'See who plays', '/lessons': 'Book a coach', '/membership': 'Plans and perks', '/gift': 'Give a game', '/wallet': 'Credit to play with',
  '/admin/setup': 'Hours and rates', '/admin/team': 'Who can do what', '/admin/starter': 'Poster and more', '/admin/suggestions': 'Fill your courts', '/admin/guide': 'Short answers',
  '/admin/numbers': 'How it’s going', '/admin?tab=xero': 'Your accounts', '/platform': 'Clubs and what they pay', '/platform/numbers': 'How PadelTech is doing', '/platform/launch': 'What is left to do', '/platform/ball-boy': 'What clubs have asked',
}
const MORE_PLAY = new Set(['/tournaments', '/leagues', '/ladders', '/record-match'])
const MORE_COMPETE = ['/tournaments', '/leagues', '/ladders', '/record-match'], MORE_CLUB = ['/players', '/wallet', '/lessons', '/membership', '/gift']
type MoreItem = { href: string; label: string; tab?: string | null }

function MoreSection({ label, items, tiles, isActive, onPick }: { label: string; items: MoreItem[]; tiles: boolean; isActive: (i: MoreItem) => boolean; onPick: (e: React.MouseEvent, href: string) => void }) {
  return (
    <div>
      <div className="text-[12.5px] font-extrabold px-0.5 pt-2.5 pb-2" style={{ color: 'var(--label-blue)',  }}>{label}</div>
      <div className={tiles ? 'grid grid-cols-2 gap-2 [&>:last-child:nth-child(odd)]:col-span-2' : 'rounded-[18px] overflow-hidden'} style={tiles ? undefined : { background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        {items.map((item, k) => {
          const on = isActive(item), play = MORE_PLAY.has(item.href)
          return (
            <Link key={item.href} href={item.href} onClick={e => onPick(e, item.href)} aria-current={on ? 'page' : undefined} data-testid="more-item"
              className={tiles ? 'flex items-center gap-2.5 rounded-[16px] px-2.5 py-2.5 min-h-[62px] min-w-0' : 'flex items-center gap-3 px-3 py-3 min-h-[62px]'}
              style={tiles ? { background: on ? 'rgba(212,245,60,.12)' : 'var(--bg-surface)', border: `1px solid ${on ? 'var(--lime-text)' : 'var(--border)'}` } : { background: on ? 'rgba(212,245,60,.12)' : 'transparent', borderTop: k ? '1px solid var(--border)' : 'none' }}>
              <span aria-hidden className="grid place-items-center rounded-[11px] shrink-0 [&_svg]:w-[18px] [&_svg]:h-[18px]" style={{ width: 34, height: 34, background: play ? 'rgba(212,245,60,.16)' : 'rgba(59,130,246,.16)', color: play ? 'var(--lime-text)' : 'var(--label-blue)' }}>{ICONS[item.href]}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-extrabold leading-tight whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{item.label}</span>
                {MORE_ABOUT[item.href] && <span className="block text-[11.5px] mt-0.5 leading-tight whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{MORE_ABOUT[item.href]}</span>}
              </span>
              {!tiles && <span aria-hidden className="text-[18px] shrink-0" style={{ color: 'var(--text-subtle)' }}>›</span>}
            </Link>
          )
        })}
      </div>
    </div>
  )
}

function TabBarLink({ href, label, active, icon, onClick }: { href: string; label: string; active: boolean; icon?: JSX.Element; onClick?: (e: React.MouseEvent) => void }) {
  return (
    <Link href={href} onClick={onClick} aria-current={active ? 'page' : undefined} className="flex items-center justify-center transition-all" style={{
      flexDirection: 'column',
      gap: 2,
      padding: '6px 2px',
      flex: '1 1 0', // equal widths, so six tabs fit a small phone
      minWidth: 0,
      borderRadius: 14,
      background: active ? 'var(--brand-primary)' : 'transparent',
    }}>
      <span style={{ width: 16, height: 16, flexShrink: 0, color: active ? 'var(--brand-primary-on)' : 'var(--text-subtle)' }}>{icon ?? ICONS[href]}</span>
      <span className="whitespace-nowrap" style={{
        fontSize: 10,
        fontWeight: 700,
        color: active ? 'var(--brand-primary-on)' : 'var(--text-subtle)',
      }}>{label}</span>
    </Link>
  )
}

function SidebarGroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-2.5 pt-4 pb-1 text-[12px] font-extrabold" style={{ color: 'var(--text-muted)',  }}>
      {children}
    </div>
  )
}

export default function Navbar({ viewMode = 'player', modes = ['player'], isPlatform = false, launchOpen = false, adminView = false, managerMoney = false }: { viewMode?: ViewMode; modes?: SwitchMode[]; isPlatform?: boolean; launchOpen?: boolean; adminView?: boolean; managerMoney?: boolean }) {
  const isOwner = viewMode === 'owner'
  const withMoney = !isOwner && managerMoney
  // Admin view (platform admins): only PadelTech's own pages.
  const adminItems = [{ href: '/platform', label: 'Clubs and fees', tab: null as string | null }, { href: '/platform/numbers', label: 'PadelTech numbers', tab: null as string | null }, { href: '/platform/ball-boy', label: 'Ball Boy', tab: null as string | null }, ...(launchOpen ? [{ href: '/platform/launch', label: 'Launch checklist', tab: null as string | null }] : [])]
  const admin = adminView && isPlatform
  const switchMode: SwitchMode = admin ? 'admin' : viewMode
  const tabItems = admin ? adminItems : isOwner ? OWNER_TAB_ITEMS : withMoney ? MANAGER_MONEY_TAB_ITEMS : MANAGER_TAB_ITEMS
  const { profile, signOut } = useAuth()
  const pathname = usePathname()
  const search = useSearchParams(), urlTab = search?.get('tab') ?? 'board'
  // The dashboard's own tabs change the address without a page load, so they also say so directly: the bar never lags behind.
  const [tabParam, setTabParam] = useState(urlTab)
  useEffect(() => { setTabParam(urlTab) }, [urlTab])
  // With the sidebar on screen, chat lives in it (beside light/dark and the bell) instead of a round button floating
  // over the page, which sat on top of whatever was at the bottom right (Today's Pie / Graph switch).
  useEffect(() => { document.body.classList.add('has-sidebar'); return () => document.body.classList.remove('has-sidebar') }, [])
  // iPhones: after typing (the keyboard closes) Safari can leave the bottom tab bar where the keyboard's top edge was,
  // half way up the screen, until something makes it redraw. When the keyboard goes or the screen size changes, drop the
  // bar's layer, let it lay out again, and nudge the page so it is drawn back at the bottom.
  const tabBar = useRef<HTMLElement>(null)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const reseat = () => {
      if (t) clearTimeout(t)
      t = setTimeout(() => {
        const el = tabBar.current
        if (!el) return
        el.style.transform = 'none'; el.style.webkitTransform = 'none'
        void el.offsetHeight
        el.style.transform = 'translateZ(0)'; el.style.webkitTransform = 'translateZ(0)'
        window.scrollTo(window.scrollX, window.scrollY)
      }, 120)
    }
    const vv = window.visualViewport
    document.addEventListener('focusout', reseat)
    vv?.addEventListener('resize', reseat)
    window.addEventListener('orientationchange', reseat)
    return () => { if (t) clearTimeout(t); document.removeEventListener('focusout', reseat); vv?.removeEventListener('resize', reseat); window.removeEventListener('orientationchange', reseat) }
  }, [])
  useEffect(() => {
    const on = (e: Event) => { const t = (e as CustomEvent).detail; if (typeof t === 'string') setTabParam(t) }
    window.addEventListener('padelmate:tab', on)
    return () => window.removeEventListener('padelmate:tab', on)
  }, [])
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  // The bottom bar's height, so the More menu can stop just above it (the bar stays visible and tappable).
  const [tabH, setTabH] = useState(72)
  useEffect(() => { if (menuOpen && tabBar.current) setTabH(tabBar.current.offsetHeight) }, [menuOpen])

  const handleSignOut = async () => {
    await signOut()
    menuToGo()
    router.push('/auth/login')
  }

  // The server only ever sends 'manager' to staff and admins, so it is the
  // reliable signal; the profile (loaded in the browser a moment later) only
  // adds the switch for staff who are currently looking at the player side.
  const manager = viewMode === 'manager' || viewMode === 'owner'
  // What sits under the person's name: managers by their role (Owner, Front desk), players by plan.
  const whoLabel = (p: any) => manager ? (roleLabel(p?.role) ?? 'Manager') : `${tierLabel(p?.membership_tier)} member`
  const canSwitch = modes.length > 1
  const [meOpen, setMeOpen] = useState(false)
  // Closing because you're going somewhere (a menu link): the history is left for the new page.
  const menuToGo = useBackCloses(menuOpen, () => setMenuOpen(false))
  const meToGo = useBackCloses(meOpen, () => setMeOpen(false))
  const homeHref = admin ? ADMIN_HOME : homePathFor(viewMode)
  // On the dashboard every tab's data is already on the page, so switching tab is instant: change the address and tell the page,
  // no trip to the server. (From any other page it is a normal link.)
  const quickTab = (e: React.MouseEvent, href: string) => {
    const m = href.match(/^\/admin\?tab=([a-z]+)$/)
    if (pathname !== '/admin' || !m || e.metaKey || e.ctrlKey || e.shiftKey) { if (menuOpen) menuToGo(); return }
    e.preventDefault()
    const url = new URL(window.location.href); url.searchParams.set('tab', m[1])
    window.history.replaceState(null, '', url.toString())
    window.dispatchEvent(new CustomEvent('padelmate:tab', { detail: m[1] }))
    menuToGo()
  }
  const managerTabActive = (item: { href: string; tab: string | null }) =>
    item.tab === null ? pathname === item.href || (item.href === '/admin/setup' && pathname === '/admin/courts') : pathname === '/admin' && tabParam === item.tab
  // On a phone, a page that isn't one of the bottom tabs (anything opened from More) gets a Back button in the top bar,
  // and More shows as the tab you are in.
  const ballBoy = !admin && (/^\/ball-boy(\/|$)/.test(pathname) || pathname === '/admin/ball-boy') // his own tab, next to More
  const onTabPage = (ballBoy && pathname === '/ball-boy') || (manager ? pathname !== '/admin/courts' && tabItems.some(managerTabActive) : TAB_BAR_ITEMS.some(i => pathname === i.href))
  // Which tab to light: a game's chat is opened from a booking, and so is the list of them, so they light Bookings (and still get a Back button).
  const lit = (href: string) => pathname.startsWith(href) || (href === '/mybookings' && /^\/chat(\/|$)/.test(pathname))
  // More never repeats a tab that is already at the bottom of the screen.
  const inTabs = new Set((manager ? tabItems : TAB_BAR_ITEMS).map(i => i.href))
  const pick = (hrefs: string[]): MoreItem[] => hrefs.map(h => NAV_ITEMS.find(i => i.href === h)!)
  const moreSections = (admin ? [{ label: 'PadelTech admin', items: adminItems as MoreItem[] }]
    : isOwner ? [{ label: 'Your club', items: OWNER_MORE_ITEMS as MoreItem[] }]
    : manager ? [{ label: 'Players and events', items: MANAGER_CLUB_ITEMS as MoreItem[] }, { label: 'Your club', items: [MANAGER_SETUP_ITEM, MANAGER_TEAM_ITEM, STARTER_ITEM, MANAGER_IDEAS_ITEM, GUIDE_ITEM] as MoreItem[] }]
    : [{ label: 'Compete', items: pick(MORE_COMPETE) }, { label: 'Your club', items: pick(MORE_CLUB) }])
    .map(x => ({ ...x, items: x.items.filter(i => !inTabs.has(i.href)) })).filter(x => x.items.length > 0)
  const moreTiles = moreSections.some(x => x.items.length > 3)
  const moreLit = !ballBoy && (manager ? !tabItems.some(managerTabActive) : !TAB_BAR_ITEMS.some(i => lit(i.href)))
  // Back: pages in the menu don't need one, every other page has one, and it goes to where you came from. Two times a
  // menu page has one too: part-way through booking (it goes to the step before), and on a phone when you got there by
  // tapping something on another page (Change on Home) rather than its tab.
  const [steps, setSteps] = useState(0)
  useEffect(() => onSteps(setSteps), [])
  const [cameFrom, setCameFrom] = useState(false)
  const lastPath = useRef(pathname), byMenu = useRef(false)
  useEffect(() => {
    // Any tap in the menus, or going back, is not "tapped something on a page".
    const tap = (e: MouseEvent) => { byMenu.current = !!(e.target as Element | null)?.closest?.('nav, aside, [data-testid=more-menu]') }
    const pop = () => { byMenu.current = true }
    document.addEventListener('click', tap, true); window.addEventListener('popstate', pop)
    return () => { document.removeEventListener('click', tap, true); window.removeEventListener('popstate', pop) }
  }, [])
  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    setCameFrom(!byMenu.current && pathname !== homeHref)
    byMenu.current = false
  }, [pathname, homeHref])
  const phoneBack = !onTabPage || steps > 0 || cameFrom
  const menuItems = admin ? adminItems : isOwner ? [...OWNER_TAB_ITEMS, ...OWNER_MORE_ITEMS]
    : manager ? [...(withMoney ? MANAGER_MONEY_TAB_ITEMS : MANAGER_TAB_ITEMS), ...MANAGER_CLUB_ITEMS, MANAGER_SETUP_ITEM, MANAGER_TEAM_ITEM, STARTER_ITEM, MANAGER_IDEAS_ITEM, GUIDE_ITEM] : NAV_ITEMS
  const inMenu = pathname === '/ball-boy' || (pathname === '/chat' && !manager && !admin) || pathname === homeHref || (menuItems as { href: string; tab?: string | null }[]).some(i => i.tab ? pathname === '/admin' && tabParam === i.tab : pathname === i.href)
  const computerBack = (!inMenu || steps > 0 || search?.get('hand') === '1') && !pathname.startsWith('/chat/') // a chat has its own, beside the names
  const goBack = () => {
    setMenuOpen(false)
    goBackOr(router, parentOf(pathname, homeHref))
  }

  return (
    <>
      {/* Mobile top bar */}
      <nav data-testid="top-bar" className="sticky top-0 z-50 md:hidden"
        style={{ background: 'var(--bg-base)', borderBottom: '1px solid var(--border)' }}>
        <div className="px-4 h-14 flex items-center justify-between gap-4">
          <span className="flex items-center gap-2.5 shrink-0">
          {phoneBack && (
            <button type="button" onClick={goBack} aria-label="Back" data-testid="top-back"
              className="inline-flex items-center justify-center rounded-full shrink-0 -ml-1"
              style={{ width: 36, height: 36, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
            </button>
          )}
          <Link href={homeHref} className="flex items-center shrink-0" aria-label="PadelTech home"
            onClick={() => menuToGo()}>
            <Logo height={44} />
          </Link>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {profile && (
              <span className="badge badge-member capitalize hidden sm:inline-flex">
                {manager ? (roleLabel((profile as any).role) ?? 'Manager') : tierLabel(profile.membership_tier)}
              </span>
            )}
            <ThemeToggle />
            {profile && <PushNotificationToggle />}
            {profile && <NotificationBell userId={profile.id} role={(profile as any).role} />}
            {profile && (canSwitch ? (
              // Someone with more than one mode: their initials open a small menu with the Player / Manager / Owner switch.
              <span className="relative">
                <button type="button" onClick={() => setMeOpen(o => !o)} aria-haspopup="menu" aria-expanded={meOpen} aria-label="Your account and mode" data-testid="me-button" style={{
                  width: 30, height: 30, borderRadius: '50%', background: 'var(--brand-primary)', color: 'var(--brand-primary-on)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, boxShadow: 'var(--glow-primary)',
                  overflow: 'hidden',
                }}>{(profile as any).avatar_url ? <Avatar name={profile.full_name} photoUrl={(profile as any).avatar_url} size={30} testId="me-photo" /> : getInitials(profile.full_name)}</button>
                {meOpen && (
                  <>
                    <span className="fixed inset-0 z-40" onClick={() => setMeOpen(false)} aria-hidden />
                    <div role="menu" data-testid="me-menu" className="absolute right-0 top-10 z-50 w-[250px] rounded-[16px] p-2.5 flex flex-col gap-2"
                      style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
                      <ViewSwitch mode={switchMode} modes={modes} onNavigate={() => meToGo()} />
                      <Link href={`/players/${profile.id}`} onClick={() => meToGo()} className="rounded-[10px] px-2.5 py-2 text-[13.5px] font-bold" style={{ color: 'var(--text-primary)' }}>Your profile</Link>
                    </div>
                  </>
                )}
              </span>
            ) : (
              <Link href={`/players/${profile.id}`} style={{
                width: 30, height: 30, borderRadius: '50%',
                background: 'var(--brand-primary)', color: 'var(--brand-primary-on)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, fontWeight: 700, boxShadow: 'var(--glow-primary)', overflow: 'hidden',
              }}>
                {(profile as any).avatar_url ? <Avatar name={profile.full_name} photoUrl={(profile as any).avatar_url} size={30} testId="me-photo" /> : getInitials(profile.full_name)}
              </Link>
            ))}
          </div>
        </div>
      </nav>

      {/* Mobile bottom tab bar: docked flush with the bottom of the screen (not floating), solid, with a thin top line */}
      <nav ref={tabBar} data-testid="tab-bar" className={`fixed left-0 right-0 bottom-0 ${menuOpen ? 'z-[60]' : 'z-40'} md:hidden flex items-center justify-around gap-0.5 px-1.5 pt-2`}
        style={{
          paddingBottom: 'calc(10px + env(safe-area-inset-bottom))',
          background: 'var(--bg-surface)',
          borderTop: '1px solid var(--border)',
          // Pinned to the bottom of the screen: its own layer, so a phone's address bar collapsing or a bounce at the end of
          // the page cannot make it drift or slide.
          transform: 'translateZ(0)',
          WebkitTransform: 'translateZ(0)',
        }}>
        {manager
          ? tabItems.map(item => (
              <TabBarLink key={item.href} href={item.href} label={BAR_NAME[item.href] ?? item.label} active={managerTabActive(item) && !menuOpen} icon={ICONS[item.href]} onClick={e => quickTab(e, item.href)} />
            ))
          : TAB_BAR_ITEMS.map(item => (
              <TabBarLink key={item.href} href={item.href} label={item.label} active={lit(item.href) && !menuOpen} onClick={() => { if (menuOpen) menuToGo() }} />
            ))}
        {/* Ball Boy, for everyone who uses a club: the one tab with a face. (PadelTech's own admin view has its list instead.) */}
        {!admin && <TabBarLink href="/ball-boy" label="Ball Boy" active={ballBoy && !menuOpen} onClick={() => { if (menuOpen) menuToGo() }}
          icon={<span className="flex items-center justify-center" style={{ width: 16, height: 16 }}><Boy size={29} /></span>} />}
        <button onClick={() => setMenuOpen(!menuOpen)} aria-current={moreLit ? 'page' : undefined} data-testid="tab-more" className="flex items-center justify-center transition-all" style={{
          flexDirection: 'column',
          gap: 2,
          padding: '6px 2px',
          flex: '1 1 0',
          minWidth: 0,
          borderRadius: 14,
          background: menuOpen || moreLit ? 'var(--brand-primary)' : 'transparent',
        }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            style={{ flexShrink: 0, color: menuOpen || moreLit ? 'var(--brand-primary-on)' : 'var(--text-subtle)' }}>
            <circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>
          </svg>
          <span className="whitespace-nowrap" style={{ fontSize: 10, fontWeight: 700, color: menuOpen || moreLit ? 'var(--brand-primary-on)' : 'var(--text-subtle)' }}>More</span>
        </button>
      </nav>

      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col fixed left-0 top-0 h-screen z-40 w-[220px]"
        style={{ background: 'var(--bg-surface)', borderRight: '1px solid var(--border)' }}>
        <div className="sidebar-scroll px-3 py-4 flex flex-col h-full overflow-y-auto">
          {/* The logo right across, then a row of equal buttons: Chats (players only: clubs never read chats), light/dark and the bell. */}
          <Link href={homeHref} className="block -mt-2 mb-1.5" aria-label="PadelTech home" data-testid="sidebar-logo">
            <Logo height={78} className="!flex" />
          </Link>
          <div className="sidebar-top flex gap-1.5 mb-2.5" data-testid="sidebar-top">
            {profile && !manager && !admin && <ChatsButton />}
            <span className="sidebar-icon-btn" data-testid="sidebar-theme"><ThemeToggle /></span>
            {profile && <span className="sidebar-icon-btn" data-testid="sidebar-bell"><NotificationBell userId={profile.id} role={(profile as any).role} panelPosition="flyout" /></span>}
          </div>

          {admin ? (
            <>
              <SidebarGroupLabel>PadelTech admin</SidebarGroupLabel>
              <div className="flex flex-col gap-0.5" data-testid="admin-menu">
                {adminItems.map(item => <SidebarLink key={item.href} href={item.href} label={item.label} active={pathname === item.href} />)}
              </div>
            </>
          ) : manager ? (
            <>
              {/* One menu for every club page: the daily ones first. (The dashboard used to have a second menu of its own
                  inside the page, which pushed its pages sideways; its tabs live here now.) */}
              <div className="flex flex-col gap-0.5" data-testid={isOwner ? 'owner-main' : 'manager-daily'}>
                {(isOwner ? OWNER_TAB_ITEMS.slice(0, 2) : withMoney ? MANAGER_MONEY_TAB_ITEMS : MANAGER_TAB_ITEMS.slice(0, 3)).map(item => (
                  <SidebarLink key={item.href} href={item.href} label={item.label} active={managerTabActive(item)} onClick={e => quickTab(e, item.href)} />
                ))}
              </div>
              {isOwner ? (
                <>
                  <SidebarGroupLabel>Manage your club</SidebarGroupLabel>
                  <div className="flex flex-col gap-0.5" data-testid="manage-group">
                    {[{ ...OWNER_TAB_ITEMS[2], label: 'Club settings' }, OWNER_TAB_ITEMS[3], ...OWNER_MORE_ITEMS].map(item => (
                      <SidebarLink key={item.href} href={item.href} label={item.label} active={managerTabActive(item)} onClick={e => quickTab(e, item.href)} />
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <SidebarGroupLabel>Players and play</SidebarGroupLabel>
                  <div className="flex flex-col gap-0.5">
                    {MANAGER_CLUB_ITEMS.map(item => (
                      <SidebarLink key={item.href} href={item.href} label={item.href === '/players' ? 'Players & club news' : item.label} active={pathname.startsWith(item.href)} />
                    ))}
                  </div>
                  <SidebarGroupLabel>Your club</SidebarGroupLabel>
                  <div className="flex flex-col gap-0.5" data-testid="manager-setup-link">
                    <SidebarLink href={MANAGER_SETUP_ITEM.href} label={MANAGER_SETUP_ITEM.label} active={pathname.startsWith(MANAGER_SETUP_ITEM.href)} />
                    <SidebarLink href={MANAGER_TEAM_ITEM.href} label={MANAGER_TEAM_ITEM.label} active={pathname.startsWith(MANAGER_TEAM_ITEM.href)} />
                    <SidebarLink href={STARTER_ITEM.href} label={STARTER_ITEM.label} active={pathname.startsWith(STARTER_ITEM.href)} />
                    <SidebarLink href={MANAGER_IDEAS_ITEM.href} label={MANAGER_IDEAS_ITEM.label} active={pathname.startsWith(MANAGER_IDEAS_ITEM.href)} />
                    <SidebarLink href={GUIDE_ITEM.href} label={GUIDE_ITEM.label} active={pathname.startsWith(GUIDE_ITEM.href)} />
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-col gap-0.5">
                {PRIMARY_NAV_ITEMS.map(item => (
                  <SidebarLink key={item.href} href={item.href} label={item.label} active={lit(item.href) && !/^\/chat(\/|$)/.test(pathname)} />
                ))}
              </div>

              <SidebarGroupLabel>Club</SidebarGroupLabel>
              <div className="flex flex-col gap-0.5">
                {CLUB_NAV_ITEMS.map(item => (
                  <SidebarLink key={item.href} href={item.href} label={item.label} active={pathname.startsWith(item.href)} />
                ))}
                <SpecialsMenu />
              </div>

            </>
          )}

          <div className="flex-1" />

          {/* Ball Boy: here on a computer, where a phone has him as a tab. */}
          <Link href="/ball-boy" data-testid="sidebar-ball-boy" aria-current={pathname.startsWith('/ball-boy') ? 'page' : undefined}
            className="flex items-center gap-2.5 w-full rounded-[16px] px-2.5 py-2 text-left" style={{ background: 'var(--bg-raised)', border: `1px solid ${pathname.startsWith('/ball-boy') ? 'var(--lime-text)' : 'var(--border)'}` }}>
            <Boy size={42} />
            <span className="min-w-0"><b className="block text-[14px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>Ball Boy</b><span className="block text-[12px] leading-tight mt-0.5" style={{ color: 'var(--text-muted)' }}>Tell us anything</span></span>
          </Link>

          {canSwitch && (
            <div className="pt-3">
              <ViewSwitch mode={switchMode} modes={modes} />
            </div>
          )}

          {profile && <ProfileCard initials={getInitials(profile.full_name)} name={profile.full_name ?? ''} who={whoLabel(profile)} onSignOut={handleSignOut} />}
        </div>
      </aside>

      {/* On a computer, Back is the phone's round arrow, in the space beside the page's title: the same place on every
          page that has one, and nothing on the page moves when it comes or goes (part-way through booking, say). */}
      {computerBack && (
        <div className="hidden md:block md:ml-[220px] md:pl-[52px] md:pr-8 relative z-10" style={{ height: 0 }}>
          <div className="max-w-[1100px] mx-auto relative">
            <button type="button" onClick={goBack} aria-label="Back" title="Back" data-testid="page-back"
              className="absolute -left-[42px] top-[29px] inline-flex items-center justify-center rounded-full"
              style={{ width: 32, height: 32, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
            </button>
          </div>
        </div>
      )}

      {/* Mobile menu — full overlay */}
      {menuOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40 md:hidden"
            style={{ background: 'rgba(0,0,0,0.5)' }}
            onClick={() => setMenuOpen(false)}
          />
          {/* Menu panel — height-capped and scrollable so every item (down to
              Sign out at the very bottom) stays reachable regardless of how
              tall the content gets (nav items + Specials) or how short the
              screen is. */}
          <div data-testid="more-menu" className="fixed top-14 left-0 right-0 z-50 md:hidden overflow-y-auto rounded-b-[24px]"
            style={{
              background: 'var(--bg-base)',
              borderBottom: '1px solid var(--border)',
              boxShadow: '0 18px 40px rgba(0,0,0,.35)',
              maxHeight: `calc(100dvh - 56px - ${tabH}px)`,
            }}>
            <div className="px-3.5 pb-3">
              {moreSections.map(section => (
                <MoreSection key={section.label} label={section.label} items={section.items} tiles={moreTiles}
                  isActive={item => manager && item.tab ? pathname === '/admin' && tabParam === item.tab : pathname.startsWith(item.href)}
                  onPick={(e, href) => { menuToGo(); if (manager) quickTab(e, href) }} />
              ))}
              {/* Club specials: one slim row each */}
              {!manager && SPECIALS.map(s => {
                const pill = cadencePill(s)
                return (
                  <div key={s.id} className="flex items-center gap-2.5 rounded-[16px] px-2.5 py-2 mt-2" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="more-special">
                    <span aria-hidden className="grid place-items-center rounded-[11px] shrink-0" style={{ width: 34, height: 34, background: 'rgba(59,130,246,.16)', color: 'var(--label-blue)' }}><Glyph name="tag" size={18} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>{s.title}</span>
                      <span className="block text-[11.5px] mt-0.5 leading-tight" style={{ color: 'var(--text-muted)' }}>{s.partnerName} · {pill.text}</span>
                    </span>
                  </div>
                )
              })}
              {canSwitch && (
                <div className="pt-3">
                  <ViewSwitch mode={switchMode} modes={modes} onNavigate={() => menuToGo()} />
                </div>
              )}
              {profile && (
                <div className="flex items-center gap-2.5 px-1 pt-3">
                  <Avatar name={profile.full_name ?? ''} size={34} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold leading-tight truncate" style={{ color: 'var(--text-primary)' }}>{profile.full_name}</div>
                    <div className="text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{whoLabel(profile)}</div>
                  </div>
                  <button type="button" onClick={handleSignOut} className="rounded-full px-4 text-[12.5px] font-bold whitespace-nowrap shrink-0" style={{ minHeight: 40, border: '1px solid var(--border-strong, var(--border))', color: 'var(--text-primary)' }}>Sign out</button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}
