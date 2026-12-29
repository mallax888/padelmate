// The owner's set-up, kept tiny: the owner says who runs the club, connects their bank and invites a manager. The
// manager does the rest (courts, opening hours, prices, the first booking). Pure: the welcome screens, the card on
// the owner's Money page and the tests all use it.
import type { ViewMode } from '@/lib/view-mode'

export type RunBy = 'me' | 'manager' | 'both'
export const RUN_BY: readonly RunBy[] = ['me', 'manager', 'both']
export const isRunBy = (v: unknown): v is RunBy => typeof v === 'string' && (RUN_BY as readonly string[]).includes(v)

export const RUN_BY_TEXT: Record<RunBy, { title: string; text: string; icon: string }> = {
  me: { title: 'I do', text: "I'm at the desk myself. Show me today's courts first.", icon: 'desk' },
  manager: { title: 'My manager does', text: 'They set up and run the club. I just want to see the money.', icon: 'manager' },
  both: { title: 'A bit of both', text: 'I help out, but I have a manager too.', icon: 'people' },
}

// Where the owner's app opens: Today (Manager mode) when they run the desk themselves, Money (Owner mode) otherwise.
export const modeForRunBy = (runBy: RunBy | null): ViewMode => (runBy === 'me' ? 'manager' : 'owner')
export const needsManager = (runBy: RunBy | null): boolean => runBy !== 'me'

export type StartFacts = {
  runBy: RunBy | null
  bankOn: boolean       // Stripe payouts are switched on for PadelTech
  bankDone: boolean     // the club can take card payments
  managers: number      // managers on the team
  invites: number       // manager invites waiting
  managerName: string | null
  courts: number
  hoursSet: boolean
  firstBooking: boolean
}
export type StartStep = { key: string; label: string; sub: string; done: boolean; waiting?: boolean }
export type StartPlan = { yours: StartStep[]; theirs: StartStep[]; theirsTitle: string; yoursDone: boolean; allDone: boolean }

export function ownerStart(f: StartFacts): StartPlan {
  const yours: StartStep[] = [
    { key: 'run-by', label: 'Who runs the club', sub: f.runBy ? RUN_BY_TEXT[f.runBy].title : 'One question, so the app fits you', done: !!f.runBy },
  ]
  if (f.bankOn) yours.push({ key: 'bank', label: f.bankDone ? 'Bank connected' : 'Connect your bank', sub: f.bankDone ? 'Stripe pays you every few days' : 'So players can pay by card', done: f.bankDone })
  if (needsManager(f.runBy)) {
    const joined = f.managers > 0
    yours.push({ key: 'manager', label: joined ? 'Manager on the team' : f.invites > 0 ? 'Manager invited' : 'Invite your manager',
      sub: joined ? `${f.managerName ?? 'Your manager'} has joined` : f.invites > 0 ? 'Waiting for them to accept' : 'They do the setting up', done: joined || f.invites > 0, waiting: !joined && f.invites > 0 })
  }
  const who = needsManager(f.runBy) && f.managers > 0 ? (f.managerName ?? 'Your manager') : null
  const theirs: StartStep[] = [
    { key: 'courts', label: 'Courts and prices', sub: f.courts > 0 ? `${f.courts} ${f.courts === 1 ? 'court' : 'courts'}` : 'Add each court and its price', done: f.courts > 0 },
    { key: 'hours', label: 'Opening hours', sub: f.hoursSet ? 'Set' : 'When players can book', done: f.hoursSet },
    { key: 'first', label: 'First booking', sub: f.firstBooking ? 'Players are booking' : 'Invite your players', done: f.firstBooking },
  ]
  const yoursDone = yours.every(s => s.done)
  return { yours, theirs, theirsTitle: who ? `${who} is setting up` : f.runBy === 'me' ? 'Setting up' : 'Your manager sets up', yoursDone, allDone: yoursDone && theirs.every(s => s.done) }
}
