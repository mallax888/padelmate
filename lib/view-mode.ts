// Which "side" of the app a person is looking at, one main job each:
//   Player  -- book, play, pay (everyone)
//   Manager -- run the club: Today, Board, Bookings, Players, and the club's takings (never profit, costs or payouts).
//   Owner   -- "is my club making money?": Your money, Reports, Prices, Team (owners only)
// Owners switch Player · Manager · Owner, managers Player · Manager, players never see a switch.
// Remembered in a cookie so the server sends people to the right home screen and draws
// the right navigation on the first paint.

export const VIEW_COOKIE = 'pc_view'
export type ViewMode = 'player' | 'manager' | 'owner'

export const isManagerRole = (role: string | null | undefined): boolean => role === 'staff' || role === 'admin'

// Two levels of manager. An Owner (role 'admin') sees everything. Front desk
// (role 'staff') runs the club -- Today, Board, Bookings, Members, competitions -- and
// sees its takings unless an investor turned that off (database 085). Never profit, costs or payouts.
export const isOwnerRole = (role: string | null | undefined): boolean => role === 'admin'
export const roleLabel = (role: string | null | undefined): string | null =>
  role === 'admin' ? 'Investor' : role === 'staff' ? 'Manager' : null

// The order of the tabs at the top of the dashboard matches the phone's bottom bar (Board, Bookings, Analytics), so the two read the same.
export const ADMIN_TABS = ['board', 'bookings', 'analytics', 'reports', 'members', 'courts', 'xero'] as const
export type AdminTab = typeof ADMIN_TABS[number]
export const FRONT_DESK_TABS: readonly AdminTab[] = ['board', 'bookings', 'members']
// A manager who sees the money also opens Busy times ('analytics') and Takings ('reports').
export const MANAGER_MONEY_TABS: readonly AdminTab[] = ['board', 'bookings', 'analytics', 'reports', 'members']
export const tabsFor = (level: MoneyLevel): readonly AdminTab[] => (level === 'full' ? ADMIN_TABS : level === 'manager' ? MANAGER_MONEY_TABS : FRONT_DESK_TABS)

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
// Everything about money (profit, costs, payouts, plans and prices to change) is an owner's, in Owner mode.
export const seesMoney = (role: string | null | undefined, mode: ViewMode | null | undefined): boolean => isOwnerRole(role) && mode === 'owner'
// How much of the club's money someone is sent. 'full': an owner in Owner mode, the whole business. 'manager': takings,
// budget, who owes, busy times and how the club is growing, never profit, running costs, payback, payouts or PadelTech's
// fee. Every manager has it unless an investor turned it off (profiles.sees_money, on from the start since database 085),
// and an owner in Manager mode sees just what a manager does. 'none': no amounts at all.
export type MoneyLevel = 'full' | 'manager' | 'none'
export const moneyLevel = (role: string | null | undefined, mode: ViewMode | null | undefined, managerMoney = false): MoneyLevel =>
  isOwnerRole(role) && mode === 'owner' ? 'full' : mode === 'manager' && (isOwnerRole(role) || (role === 'staff' && managerMoney)) ? 'manager' : 'none'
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

// The side of the app a club page belongs to, for someone who runs a club; null for player pages and for players.
export const clubSideFor = (path: string, role: string | null | undefined): ViewMode | null =>
  !path.startsWith('/admin') || !isManagerRole(role) ? null : isOwnerRole(role) && !path.startsWith('/admin/today') ? 'owner' : 'manager'

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60

// Browser only.
export function rememberViewMode(mode: SwitchMode) {
  if (typeof document === 'undefined') return
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${VIEW_COOKIE}=${mode}; Max-Age=${ONE_YEAR_SECONDS}; Path=/; SameSite=Lax${secure}`
}
