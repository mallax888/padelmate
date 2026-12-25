// Which "side" of the app a person is looking at, one main job each:
//   Player  -- book, play, pay (everyone)
//   Manager -- run the day: Today, Board, Bookings, Players. Never any money, even for an owner.
//   Owner   -- "is my club making money?": Your money, Reports, Prices, Team (owners only)
// Owners switch Player · Manager · Owner, managers Player · Manager, players never see a switch.
// Remembered in a cookie so the server sends people to the right home screen and draws
// the right navigation on the first paint.

export const VIEW_COOKIE = 'pc_view'
export type ViewMode = 'player' | 'manager' | 'owner'

export const isManagerRole = (role: string | null | undefined): boolean => role === 'staff' || role === 'admin'

// Two levels of manager. An Owner (role 'admin') sees everything. Front desk
// (role 'staff') runs the day -- Today, Board, Bookings, Members, competitions --
// but sees no money (revenue, reports, prices) and none of the club's settings.
export const isOwnerRole = (role: string | null | undefined): boolean => role === 'admin'
export const roleLabel = (role: string | null | undefined): string | null =>
  role === 'admin' ? 'Investor' : role === 'staff' ? 'Manager' : null

// The order of the tabs at the top of the dashboard matches the phone's bottom bar (Board, Bookings, Analytics), so the two read the same.
export const ADMIN_TABS = ['board', 'bookings', 'analytics', 'reports', 'members', 'courts', 'xero'] as const
export type AdminTab = typeof ADMIN_TABS[number]
export const FRONT_DESK_TABS: readonly AdminTab[] = ['board', 'bookings', 'members']
export const canOpenTab = (role: string | null | undefined, tab: string): boolean =>
  isOwnerRole(role) || (FRONT_DESK_TABS as readonly string[]).includes(tab)

// An owner opens in Owner mode and a manager in Manager mode, unless they chose otherwise.
// `locked` is the club/player split: a club account never goes to the player side.
export function resolveViewMode(role: string | null | undefined, cookieValue: string | null | undefined, locked = false): ViewMode {
  if (!isManagerRole(role)) return 'player'
  if (cookieValue === 'player' && !locked) return 'player'
  if (isOwnerRole(role)) return cookieValue === 'manager' ? 'manager' : 'owner'
  return 'manager'
}

// The modes a person can switch between, in the order the switch shows them.
export function modesFor(role: string | null | undefined, locked = false): ViewMode[] {
  const club: ViewMode[] = isOwnerRole(role) ? ['manager', 'owner'] : isManagerRole(role) ? ['manager'] : []
  return locked ? (club.length ? club : ['player']) : ['player', ...club]
}

export const isClubMode = (mode: ViewMode | null | undefined): boolean => mode === 'manager' || mode === 'owner'
// Money (takings, prices, payouts, amounts owed) shows only to an owner in Owner mode.
export const seesMoney = (role: string | null | undefined, mode: ViewMode | null | undefined): boolean => isOwnerRole(role) && mode === 'owner'
// The Money tab: 'full' for an owner in Owner mode (the whole business); 'today' for a manager the owner has let see
// today's money (database 056: takings, how people paid, who owes; never costs, profit, payouts or prices); else none.
export type MoneyLevel = 'full' | 'today' | 'none'
export const moneyLevel = (role: string | null | undefined, mode: ViewMode | null | undefined, managerMoney = false): MoneyLevel =>
  isOwnerRole(role) && mode === 'owner' ? 'full' : role === 'staff' && mode === 'manager' && managerMoney ? 'today' : 'none'
export const MODE_LABEL: Record<ViewMode, string> = { player: 'Player', manager: 'Manager', owner: 'Investor' }

// What the switch offers: the three sides of the app, plus Admin for whoever runs PadelTech itself (platform admins
// only: Clubs and fees, Launch checklist). Admin is remembered in the same cookie; everywhere else it reads as the
// person's club side, so only the menu and the home screen change.
export type SwitchMode = ViewMode | 'admin'
export const SWITCH_LABEL: Record<SwitchMode, string> = { ...MODE_LABEL, admin: 'Admin' }
export const ADMIN_HOME = '/platform'
export const switchHome = (mode: SwitchMode): string => (mode === 'admin' ? ADMIN_HOME : homePathFor(mode))
export const isAdminView = (cookieValue: string | null | undefined, platform: boolean): boolean => platform && cookieValue === 'admin'

export const homePathFor = (mode: ViewMode): string => (mode === 'owner' ? '/admin/money' : mode === 'manager' ? '/admin/today' : '/home')

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60

// Browser only.
export function rememberViewMode(mode: SwitchMode) {
  if (typeof document === 'undefined') return
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${VIEW_COOKIE}=${mode}; Max-Age=${ONE_YEAR_SECONDS}; Path=/; SameSite=Lax${secure}`
}
