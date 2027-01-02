import { Icon } from '@/components/ui/ViewSwitch'
import type { SwitchMode } from '@/lib/view-mode'

// The top of every home screen (a player's Home, a manager's Today, an owner's Money): the greeting, written like
// every page's name, then the date, with which side of the app they're in at the right-hand edge, in line with the cards
// below. That label is for phones: on a computer the menu beside the page already says it, unless someone
// in Player view opened a club page from an alert (`always`). One look in all three.
const MODE: Record<string, SwitchMode> = { Player: 'player', Manager: 'manager', Investor: 'owner', Admin: 'admin' }

export default function PageHello({ greeting, name, date, role, always = false, right }: { greeting: string; name?: string | null; date: string; role?: string | null; always?: boolean; right?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2" data-testid="page-hello" style={{ userSelect: 'none' }}>
      <h1 className="page-title col-span-2 md:col-span-1" data-testid="greeting">{greeting}{name ? `, ${name}` : ''}</h1>
      <p className="text-sm col-start-1 row-start-2" style={{ margin: 0, color: 'var(--text-muted)' }} data-testid="page-date">{date}</p>
      {role && (
        <span className={`col-start-2 row-start-2 inline-flex ${always ? 'md:row-start-1 md:row-span-2' : 'md:hidden'} items-center gap-1.5 text-[13px] font-extrabold rounded-full pl-2.5 pr-3 whitespace-nowrap`} data-testid="role-tag"
          style={{ minHeight: 30, background: 'linear-gradient(135deg, #1e3a8a, #2f6fd6)', color: '#fff' }}><Icon m={MODE[role] ?? 'manager'} size={15} />{role}</span>
      )}
      {right && <div className="hidden md:flex items-center shrink-0 md:row-start-1 md:row-span-2 md:col-start-2">{right}</div>}
    </div>
  )
}
