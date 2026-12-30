// The "Getting started" card on Today: the owner's five steps to get a club ready, each ticked from the club's own
// data, and the front desk's tips for a shift. Pure, so the card, the page and the checks all agree.
import { clubPath, deskSheetPath } from '@/lib/club-link'

export type StartFacts = { hoursSet: boolean; team: boolean; deskSheet: boolean; firstBooking: boolean }
export type StartAction = { label: string; href: string; newTab?: boolean; track?: 'desk-sheet' }
export type StartStep = { key: string; title: string; text: string; done: boolean; action?: StartAction }
export type DeskTip = { key: string; title: string; text: string; action?: StartAction }

const printAction = (slug: string): StartAction => ({ label: 'Print the desk guide', href: deskSheetPath(slug), newTab: true, track: 'desk-sheet' })

export function ownerSteps(slug: string, f: StartFacts): StartStep[] {
  const q = `venue=${encodeURIComponent(slug)}`
  return [
    { key: 'login', title: 'Log in', text: "You're in.", done: true },
    { key: 'setup', title: 'Check courts, prices and hours', text: 'Peak and off-peak prices, opening times and cancellation rules. Saving your opening hours ticks this off.', done: f.hoursSet, action: { label: 'Open Club settings', href: `/admin/setup?${q}` } },
    { key: 'team', title: 'Invite your managers', text: 'They get their own log in. They run the club and see its takings, never your profit.', done: f.team, action: { label: 'Invite your team', href: '/admin/team?add=1' } },
    { key: 'desk', title: 'Put your booking code on the desk', text: 'Print the desk guide. It has your QR code, so walk-ins can scan and book on their phone.', done: f.deskSheet, action: printAction(slug) },
    { key: 'first', title: 'Your first booking', text: 'Book from your own player account, or share your link. This ticks itself when the first booking comes in.', done: f.firstBooking, action: { label: 'See what players see', href: clubPath(slug), newTab: true } },
  ]
}

export function deskTips(slug: string): DeskTip[] {
  const q = `venue=${encodeURIComponent(slug)}`
  return [
    { key: 'today', title: 'Start on Today', text: 'Needs attention shows anything to sort out. Next up shows who is arriving.' },
    { key: 'board', title: 'Use the Board', text: 'Every court, every hour. Drag a booking to move it. Block a court closes one for a while.', action: { label: 'Open the Board', href: `/admin?tab=board&${q}` } },
    { key: 'noshow', title: 'Nobody came?', text: "Tap the booking on the Board and press Didn't turn up." },
    { key: 'walkin', title: 'Walk-ins book on their phone', text: 'Point them to the QR code on the desk guide. They pick a time and pay in the app.', action: printAction(slug) },
    { key: 'colours', title: 'Read the colours', text: 'On the Board: blue is booked, green is an open game players can join, red is blocked, orange isn’t paid yet.' },
  ]
}

export const doneCount = (steps: StartStep[]) => steps.filter(s => s.done).length
export const allDone = (steps: StartStep[]) => steps.every(s => s.done)
