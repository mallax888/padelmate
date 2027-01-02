// "How do I…?": short answers for running a club, for managers and investors. Each job is a few steps, one small
// picture and a button to the page. Words between *stars* are the names of buttons on the screen and are shown in bold;
// testing/unit/guide.test.ts checks every one still exists in the app, so the guide can't fall behind it.
import { deskSheetPath } from '@/lib/club-link'

export type Who = 'manager' | 'investor'
export type Pic =
  | { kind: 'board' }
  | { kind: 'row'; mark?: string; title: string; sub: string; button: string; tone?: 'blue' | 'lime' }
  | { kind: 'switch'; title: string; sub: string }
  | { kind: 'fields'; fields: [string, string][]; button: string }
  | { kind: 'tile'; label: string; value: string; action: string }
  | { kind: 'choices'; items: string[]; on: number }
  | { kind: 'code' }
export type Step = { text: string; note?: string; pic?: Pic }
export type Job = {
  id: string; title: string; group: Group; icon: Icon; sub: string; steps: Step[]; good?: string
  /** Other words people type for it. */ words: string
  /** Left out: both. */ who?: Who
  /** Only for people who see the club's money. */ money?: boolean
  open: { label: string; href: string; investorHref?: string; venue?: false }
}
export const GROUPS = ['At the desk', 'Your courts', 'Your people', 'Events', 'Money'] as const
export type Group = (typeof GROUPS)[number]
export type Icon = 'move' | 'cross' | 'person' | 'swap' | 'tick' | 'away' | 'lock' | 'clock' | 'dollar' | 'racket' | 'spanner' | 'trophy' | 'table' | 'ladder' | 'message' | 'list' | 'bank' | 'down' | 'plus' | 'undo' | 'bell' | 'flag' | 'calendar'

const BOARD = '/admin?tab=board', TODAY = '/admin/today'
const courts = { label: 'Open Courts and prices', href: '/admin/setup', investorHref: '/admin/courts' }

const JOBS: Job[] = [
  { id: 'check-in', title: 'Check players in', group: 'At the desk', icon: 'tick', sub: 'One tap when they arrive.', words: 'arrive arrived arrival here turned up',
    steps: [
      { text: 'Open Today and find the game under Next up' },
      { text: 'Tap *Arrived* beside it', pic: { kind: 'row', mark: '6 pm', title: 'Alice', sub: 'Court 1', button: 'Arrived' } },
      { text: 'It turns green', note: 'Tapped the wrong one? Tap it again to undo.' },
    ], good: 'If a game starts and nobody is checked in, Today asks you about it.', open: { label: 'Open Today', href: TODAY } },
  { id: 'move', title: 'Move a game', group: 'At the desk', icon: 'move', sub: 'The players are told for you.', words: 'change time court reschedule swap court drag',
    steps: [
      { text: 'Open the Board and tap the game', pic: { kind: 'board' } },
      { text: 'Tap *Move this game*', note: 'On a computer the button just says *Move*.' },
      { text: 'Tap the new time or court', note: 'Changed your mind? Tap *Undo* straight after, and nobody is told.' },
    ], good: 'A game can’t go on a closed court or outside your opening hours.', open: { label: 'Open the Board', href: BOARD } },
  { id: 'cancel', title: 'Cancel and refund a game', group: 'At the desk', icon: 'cross', sub: 'The refund goes out by itself.', words: 'refund money back delete remove booking rain',
    steps: [
      { text: 'Open the Board and tap the game', pic: { kind: 'board' } },
      { text: 'Tap *Cancel this booking*', note: 'On a computer the button just says *Cancel*.' },
      { text: 'Check it’s the right one, then tap *Cancel booking*' },
    ], good: 'If it was paid, the player gets all of it back, because the club is cancelling.', open: { label: 'Open the Board', href: BOARD } },
  { id: 'walk-in', title: 'Book someone at the counter', group: 'At the desk', icon: 'person', sub: 'They book on their own phone.', words: 'walk in walk-in qr code counter new customer pay cash card',
    steps: [
      { text: 'Point them to the code on your poster or desk guide', pic: { kind: 'code' } },
      { text: 'They pick a time and pay in the app' },
      { text: 'The game shows on your Board' },
    ], good: 'Keep a desk guide by the till. It has your club’s code on it.', open: { label: 'Print the desk guide', href: 'desk-guide', venue: false } },
  { id: 'swap', title: 'Swap a player', group: 'At the desk', icon: 'swap', sub: 'When someone drops out.', words: 'replace injured sub substitute drop out fourth',
    steps: [
      { text: 'Open the Board and tap the game', pic: { kind: 'board' } },
      { text: 'Tap *Swap* beside the player who’s out' },
      { text: 'Search for the new player and tap their name' },
    ], good: 'The spot keeps its payment. Nobody is refunded and the new player isn’t charged.', open: { label: 'Open the Board', href: BOARD } },
  { id: 'no-show', title: 'Mark that nobody came', group: 'At the desk', icon: 'away', sub: 'The payment is kept.', words: 'no show no-show missing late did not turn up',
    steps: [
      { text: 'Open the Board and tap the game', pic: { kind: 'board' } },
      { text: 'Tap *Didn’t turn up*', note: 'You’ll see it once the game’s start time has passed.' },
      { text: 'Made a mistake? Tap *Undo*' },
    ], open: { label: 'Open the Board', href: BOARD } },
  { id: 'hire', title: 'Hand out hired rackets', group: 'At the desk', icon: 'racket', sub: 'Already paid for in the app.', words: 'hire rackets balls gear rent return',
    steps: [
      { text: 'Open Today and find Hire today', note: 'It only shows on days when someone has hired something.' },
      { text: 'Tap *Hand out* when they collect it', pic: { kind: 'row', mark: '6 pm', title: 'Alice', sub: '2 rackets', button: 'Hand out' } },
      { text: 'Tap *Returned* when the rackets come back' },
    ], open: { label: 'Open Today', href: TODAY } },
  { id: 'broken', title: 'Sort something broken', group: 'At the desk', icon: 'spanner', sub: 'Ball Boy keeps the list.', words: 'fix repair lights net ball boy maintenance report problem complaint',
    steps: [
      { text: 'Open Ball Boy’s list and tap the job' },
      { text: 'Tap *I’ve got it*, so people know it’s in hand' },
      { text: 'When it’s fixed, tap *It’s sorted*', note: 'Everyone who told us hears that it’s done.' },
    ], open: { label: 'Open the list', href: '/admin/ball-boy' } },

  { id: 'block', title: 'Block a court for a while', group: 'Your courts', icon: 'calendar', sub: 'For coaching, cleaning or an event.', words: 'close hour block time maintenance private event',
    steps: [
      { text: 'Open the Board and tap *Block a court*' },
      { text: 'Pick the court, the day and the time', pic: { kind: 'choices', items: ['Court 1', 'Court 2', 'Court 3'], on: 1 } },
      { text: 'Tap the green button', note: 'Players can’t book it for that time.' },
    ], open: { label: 'Open the Board', href: BOARD } },
  { id: 'close-court', title: 'Close a court for repairs', group: 'Your courts', icon: 'lock', sub: 'Until you open it again.', words: 'shut broken repair off closed',
    steps: [
      { text: 'Open Courts and prices and tap the court' },
      { text: 'Turn off *Open for booking*', pic: { kind: 'switch', title: 'Open for booking', sub: 'Players can’t see or book it' } },
      { text: 'Tap *Save court*' },
    ], good: 'If games are already booked on it, you’re told before it closes, so you can move them.', open: courts },
  { id: 'prices', title: 'Change prices', group: 'Your courts', icon: 'dollar', sub: 'For one court or all of them.', words: 'price cost peak off-peak rate hour',
    steps: [
      { text: 'Open Courts and prices and tap the court' },
      { text: 'Type the price an hour, and the peak price', pic: { kind: 'fields', fields: [['Off-peak, an hour', '$60.00'], ['Peak, an hour', '$80.00']], button: 'Save court' } },
      { text: 'Tap *Save court*' },
    ], good: 'Peak is 5 to 9 pm on weekdays, and all weekend. Leave the peak price empty to charge the same all day.', open: courts },
  { id: 'hours', title: 'Change opening hours', group: 'Your courts', icon: 'clock', sub: 'The hours players can book.', words: 'open close holiday time day closed christmas',
    steps: [
      { text: 'Open Courts and prices and find Opening hours' },
      { text: 'Tap *Change* and set your times' },
      { text: 'Tap *Save hours*' },
    ], good: 'Games already booked stay as they are.', open: courts },
  { id: 'add-court', title: 'Add a court', group: 'Your courts', icon: 'plus', sub: 'Players can book it as soon as you save.', words: 'new court extra',
    steps: [
      { text: 'Open Courts and prices and tap *Add a court*' },
      { text: 'Give it a name and a price an hour' },
      { text: 'Tap the green button to add it' },
    ], open: courts },
  { id: 'cancel-rule', title: 'Set the cancellation rule', group: 'Your courts', icon: 'undo', who: 'investor', sub: 'How late players can cancel for free.', words: 'refund policy cancellation hours free rain',
    steps: [
      { text: 'Open Club settings and tap *Cancellations*', pic: { kind: 'tile', label: 'Cancellations', value: '24 hours', action: 'Change' } },
      { text: 'Pick how long before play it’s free to cancel' },
      { text: 'Pick what happens after that', note: 'It saves by itself.' },
    ], good: 'A new rule is for new bookings. Games already booked keep the rule they were booked under.', open: { label: 'Open Cancellations', href: '/admin/setup?open=cancellation' } },

  { id: 'invite-manager', title: 'Invite a manager', group: 'Your people', icon: 'person', sub: 'They get their own log in.', words: 'staff team add employee desk login access',
    steps: [
      { text: 'Open Team and find the invite box' },
      { text: 'Type their email', pic: { kind: 'fields', fields: [['Their email', 'sam@yourclub.com']], button: 'Send invite' } },
      { text: 'Tap *Send invite*', note: 'They set a password from the email and they’re in.' },
    ], good: 'Managers run the club and see its takings, never its profit.', open: { label: 'Open Team', href: '/admin/team', venue: false } },
  { id: 'message', title: 'Message your players', group: 'Your people', icon: 'message', who: 'investor', sub: 'A closure, an event or news.', words: 'announcement email notify news tell everyone text',
    steps: [
      { text: 'Open Players and tap *Write a message*' },
      { text: 'Pick who it’s for and write a headline', pic: { kind: 'choices', items: ['Everyone', 'New', 'Owe money'], on: 0 } },
      { text: 'Tap the green button to send it' },
    ], good: 'It can also stay on their Home screen for a week.', open: { label: 'Open Players', href: '/players' } },
  { id: 'import', title: 'Bring in your old player list', group: 'Your people', icon: 'list', who: 'investor', sub: 'From a spreadsheet.', words: 'import spreadsheet csv excel members customers playtomic',
    steps: [
      { text: 'Open Players and tap *Import players*' },
      { text: 'Tap *Choose a file* and check the list' },
      { text: 'Send the invites, or save them for later' },
    ], good: 'Only import people who gave you their details.', open: { label: 'Import players', href: '/players/import' } },

  { id: 'tournament', title: 'Run a tournament', group: 'Events', icon: 'trophy', sub: 'Sign-ups, draws and scores, all in one.', words: 'americano mexicano knockout competition event social night',
    steps: [
      { text: 'Open Tournaments and pick one under Start one', pic: { kind: 'row', title: 'Americano', sub: 'New partner every round', button: '›', tone: 'lime' } },
      { text: 'Pick the day, the courts and who’s playing' },
      { text: 'Tap the green button', note: 'On the day, scores go in on a phone and the table moves by itself.' },
    ], good: 'Not enough players? Cancelling tells everyone and pays them back.', open: { label: 'Open Tournaments', href: '/tournaments', venue: false } },
  { id: 'league', title: 'Run a league', group: 'Events', icon: 'table', sub: 'The app books every match.', words: 'season weekly divisions pairs',
    steps: [
      { text: 'Open Leagues and tap *+ New*' },
      { text: 'Pick the night, the courts and the entry price, then tap *Open sign-ups*' },
      { text: 'When enough pairs are in, open the league and start it', note: 'Every match gets a court, and everyone is told their first one.' },
    ], open: { label: 'Open Leagues', href: '/leagues', venue: false } },
  { id: 'ladder', title: 'Start a ladder', group: 'Events', icon: 'ladder', sub: 'Players challenge each other to move up.', words: 'ranking challenge',
    steps: [
      { text: 'Open Ladders and tap *+ New*' },
      { text: 'Give it a name and choose how far up players can challenge' },
      { text: 'Tap *Create ladder*' },
    ], open: { label: 'Open Ladders', href: '/ladders', venue: false } },

  { id: 'remind', title: 'Chase a share that isn’t paid', group: 'Money', icon: 'bell', money: true, sub: 'The friend and the booker are both told.', words: 'owe owes unpaid split remind debt',
    steps: [
      { text: 'Open the list of who still owes' },
      { text: 'Tap *Remind* beside their name', pic: { kind: 'row', title: 'Ben', sub: 'Court 2, Friday 6 pm', button: 'Remind' } },
      { text: 'It says who was told' },
    ], open: { label: 'See who owes', href: '/admin/money', investorHref: '/admin?tab=analytics#unpaid-shares' } },
  { id: 'takings', title: 'Download what the club took', group: 'Money', icon: 'down', money: true, sub: 'For your records or your accountant.', words: 'report export spreadsheet pdf accountant takings revenue xero',
    steps: [
      { text: 'Open Takings and pick the dates' },
      { text: 'Tap *Download*' },
      { text: 'Pick a spreadsheet or a PDF' },
    ], open: { label: 'Open Takings', href: '/admin?tab=reports' } },
  { id: 'get-paid', title: 'Get paid to your bank', group: 'Money', icon: 'bank', who: 'investor', sub: 'Card payments go straight to you.', words: 'stripe payout bank account connect money',
    steps: [
      { text: 'Open Club settings and tap *Get paid*', pic: { kind: 'tile', label: 'Get paid', value: 'Not connected', action: 'Connect' } },
      { text: 'Tap *Connect with Stripe*' },
      { text: 'Fill in your details with Stripe', note: 'Stripe looks after the card payments and sends the money to your bank.' },
    ], open: { label: 'Open Get paid', href: '/admin/setup?open=payouts' } },
  { id: 'budget', title: 'Set a budget', group: 'Money', icon: 'flag', who: 'investor', sub: 'So Numbers can say if you’re on track.', words: 'target plan forecast revenue payback set-up cost',
    steps: [
      { text: 'Open Club settings and tap *Budget*' },
      { text: 'Type what you plan to take each month' },
      { text: 'Save it, then see how you’re going on Numbers' },
    ], good: 'Add what the club cost to set up as well, and Numbers shows how much is paid back.', open: { label: 'Open Budget', href: '/admin/setup?open=budget' } },
]

export const jobsFor = (who: Who, money: boolean): Job[] => JOBS.filter(j => (!j.who || j.who === who) && (!j.money || money))
export const ALL_JOBS = JOBS

// The page a job's button opens, on the club you're looking at.
export function jobHref(j: Job, who: Who, slug: string): string {
  if (j.open.href === 'desk-guide') return deskSheetPath(slug)
  const [path, hash] = (who === 'investor' && j.open.investorHref ? j.open.investorHref : j.open.href).split('#')
  const out = j.open.venue === false ? path : `${path}${path.includes('?') ? '&' : '?'}venue=${encodeURIComponent(slug)}`
  return hash ? `${out}#${hash}` : out
}

// Every word typed has to be in the title, the steps or the job's other words ("refund", "walk in").
const flat = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9$]+/g, ' ')
export function findJobs(jobs: Job[], typed: string): Job[] {
  const words = flat(typed).trim().split(' ').filter(w => w && !['how', 'do', 'i', 'a', 'the', 'to', 'my', 'can'].includes(w))
  if (words.length === 0) return jobs
  const score = (j: Job) => {
    const title = ` ${flat(j.title)}`, more = ` ${flat(`${j.words} ${j.sub}`)}`, rest = ` ${flat(j.steps.map(s => `${s.text} ${s.note ?? ''}`).join(' '))}`
    let n = 0
    for (const w of words) { const hit = title.includes(` ${w}`) ? 3 : more.includes(` ${w}`) ? 2 : rest.includes(` ${w}`) ? 1 : 0; if (!hit) return 0; n += hit }
    return n
  }
  return jobs.map(j => [j, score(j)] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([j]) => j)
}
// The button names in a piece of text: "Tap *Swap* beside…" gives ["Swap"].
export const buttonNames = (text: string): string[] => (text.match(/\*[^*]+\*/g) ?? []).map(m => m.slice(1, -1))
