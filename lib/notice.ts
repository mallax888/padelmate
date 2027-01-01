// How a notification looks in the list (pure, client-safe): a short heading, one line of detail, an icon, and whether it
// is about money or a game. Worked out from the kind and the saved message, so ones people already have look right too.
// Wording it doesn't know keeps its whole message as the detail, under a plain heading for its kind. Nothing is dropped.
import { baseType } from '@/lib/notify-links'

export type Tone = 'paid' | 'todo' | 'game' | 'news'
export type Notice = { title: string; detail: string; icon: string; tone: Tone; group: 'money' | 'games' | 'other' }

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const M = String.raw`([A-Z$£€¥R]{0,3}\$? ?\d[\d.,]*\d|[A-Z$£€¥R]{0,3}\$? ?\d)`

// [heading, icon, tone, group] for each kind.
const KINDS: Record<string, [string, string, Tone, Notice['group']]> = {
  split_paid: ['Share paid', 'dollar', 'paid', 'money'], share_covered: ['Share covered', 'dollar', 'paid', 'money'],
  split_request: ['A share to pay', 'dollar', 'todo', 'money'], split_reminder: ['A share to pay', 'dollar', 'todo', 'money'], split_payment: ['A share to pay', 'dollar', 'todo', 'money'],
  share_cover_due: ['Cover an unpaid share?', 'dollar', 'todo', 'money'], cover_shares: ['Cover an unpaid share?', 'dollar', 'todo', 'money'],
  regular_payment: ['Pay for your weekly game', 'dollar', 'todo', 'money'], regular_prepay: ['Pay for your weekly game', 'dollar', 'todo', 'money'], regular_paid: ['Weekly game paid', 'dollar', 'paid', 'money'],
  booking_released: ['Court released', 'clock', 'todo', 'games'],
  refund: ['Money back', 'undo', 'paid', 'money'], first_come_refund: ['Money back', 'undo', 'paid', 'money'],
  wallet: ['Padel Wallet', 'card', 'paid', 'money'], gift_card: ['Gift card', 'gift', 'paid', 'money'], referral_credit: ['Credit for playing', 'gift', 'paid', 'money'],
  invite_joined: ['A friend is in', 'people', 'paid', 'games'], first_come_joined: ['Spot taken', 'people', 'paid', 'games'],
  join_request: ['Someone wants to join', 'people', 'todo', 'games'], join_accepted: ['You\u2019re in!', 'people', 'paid', 'games'], join_declined: ['Not this time', 'people', 'news', 'games'], match_full: ['Your game is full', 'people', 'paid', 'games'],
  open_play_alert: ['A game at your level', 'racket', 'game', 'games'], game: ['Your game', 'racket', 'game', 'games'],
  chat: ['Game chat', 'chat', 'game', 'games'], chat_report: ['A message was reported', 'flag', 'todo', 'other'],
  booking_rescheduled: ['Your game changed', 'calendar', 'game', 'games'], booking_moved_indoors: ['Moved indoors', 'house', 'game', 'games'], booking_cancelled: ['Game cancelled', 'calendar', 'todo', 'games'],
  rain_alert: ['Rain likely', 'rain', 'game', 'games'], waitlist_open: ['A court just opened', 'calendar', 'paid', 'games'],
  regular_created: ['Weekly games booked', 'repeat', 'game', 'games'], regular_keep: ['Keep your weekly games?', 'repeat', 'todo', 'games'],
  court_offer: ['Money off courts', 'tag', 'paid', 'other'], last_minute: ['Money off a court today', 'tag', 'paid', 'other'], weekly_offer: ['Make it weekly?', 'repeat', 'game', 'other'],
  club_open: ['A new club is open', 'house', 'paid', 'other'], club_announcement: ['Club news', 'speaker', 'news', 'other'],
  ladder_challenge: ['Ladder', 'ladder', 'game', 'games'],
  tournament_joined: ['You\u2019re in the tournament', 'trophy', 'paid', 'games'], tournament_offer: ['A tournament spot opened', 'trophy', 'todo', 'games'], tournament_refunded: ['Money back', 'undo', 'paid', 'money'],
  tournament_removed: ['Out of the tournament', 'trophy', 'news', 'games'], tournament_cancelled: ['Tournament cancelled', 'trophy', 'todo', 'games'], tournament_message: ['Tournament news', 'trophy', 'news', 'games'],
  tournament_reminder: ['Tournament tomorrow', 'trophy', 'game', 'games'], tournament_ended: ['Tournament results', 'trophy', 'game', 'games'],
  league_entered: ['You\u2019re in the league', 'trophy', 'paid', 'games'], league_started: ['The league is on', 'trophy', 'game', 'games'], league_withdrawn: ['Out of the league', 'trophy', 'news', 'games'], league_sub: ['You\u2019re standing in', 'trophy', 'game', 'games'],
  result_confirm: ['Is this result right?', 'trophy', 'todo', 'games'], result_confirmed: ['Result confirmed', 'trophy', 'paid', 'games'], result_rejected: ['Result not confirmed', 'trophy', 'todo', 'games'],
  membership_given: ['Your plan', 'card', 'paid', 'other'], membership_ending: ['Your plan ends soon', 'card', 'todo', 'other'], membership_ended: ['Your plan has ended', 'card', 'news', 'other'],
  photo_removed: ['Photo removed', 'camera', 'news', 'other'], ball_boy: ['Ball Boy', 'tool', 'news', 'other'],
  briefing: ['Your morning briefing', 'sun', 'news', 'other'], monthly_report: ['Your monthly report', 'trend', 'news', 'other'], fee_change: ['A change to your fee', 'dollar', 'news', 'other'],
  price_change: ['Prices changed', 'tag', 'news', 'other'], team_change: ['Your team changed', 'people', 'news', 'other'], idea_suggestion: ['An idea from your manager', 'bulb', 'news', 'other'],
  timer_late: ['Reminders ran late', 'clock', 'todo', 'other'],
  club_request: ['A club to approve', 'house', 'todo', 'other'], club_added: ['Your club is added', 'house', 'paid', 'other'],
}

// Messages whose own words make a better heading. The first one that fits is used.
type Rule = [RegExp, (m: RegExpMatchArray) => [string, string]]
const RULES: Record<string, Rule[]> = {
  split_paid: [[new RegExp(`^(.+?) paid their share of ${M}(?: for (.+?))?\\.?$`), m => [`${m[1]} paid ${m[2]}`, m[3] ? upper(m[3]) : 'Their share of your game']]],
  share_covered: [[/^You covered (.+?)\. (.+)$/, m => [`You covered ${m[1]}`, m[2]]], [/^(.+?) covered your share/, m => [`${m[1]} covered your share`, 'You\u2019re all set.']]],
  split_request: [[new RegExp(`^(.+?) is requesting ${M}`), m => [`${m[2]} to pay`, m.input!]], [new RegExp(`^(.+?) booked (.+?) with you\\. Your share is ${M}\\.$`), m => [`${m[3]} to pay`, `${m[1]} booked you in: ${m[2]}`]]],
  split_reminder: [[new RegExp(`^${M} still to pay for (.+?)\\.?$`), m => [`${m[1]} to pay`, m[2]]]],
  booking_rescheduled: [[/^(The club moved your game|Your game moved): (.+?) \((was .+)\)\.$/, m => [m[1], `Now ${m[2]} (${m[3]})`]], [/^You\u2019re no longer in/, m => ['You\u2019re out of a game', m.input!]], [/^The club put you in a game: (.+)$/, m => ['You\u2019re in a game', m[1]]], [/^That time went before/, m => ['Your booking has not moved', m.input!]]],
  booking_cancelled: [[/^The club cancelled your game on (.+)$/, m => ['The club cancelled your game', m[1]]], [/^Your gear hire/, m => ['Gear hire refunded', m.input!]]],
  rain_alert: [[/^(.+?): (.+)$/, m => [m[1], m[2]]]],
  regular_created: [[/^Your weekly games are set: (.+)$/, m => ['Your weekly games are set', m[1]]]],
  first_come_joined: [[/^(.+? paid and is in)(?:\.| ·) (.+)$/, m => [m[1], m[2]]]],
  invite_joined: [[/^(.+?) joined (.+)$/, m => [`${m[1]} joined`, upper(m[2])]]],
  join_request: [[/^(.+?) asked to join your game: (.+)$/, m => [`${m[1]} wants to join`, m[2]]]],
  join_accepted: [[/^You\u2019re in the game: (.+)$/, m => ['You\u2019re in!', m[1]]]],
  match_full: [[/^All the spots are filled: (.+)$/, m => ['Your game is full', m[1]]]],
  open_play_alert: [[/^A game at your level just opened at (.+)$/, m => ['A game at your level', m[1]]]],
  waitlist_open: [[/^A court just opened at (.+)$/, m => ['A court just opened', m[1]]]],
  court_offer: [[/^(\d+% off)(?: courts)? (?:at )?(.+)$/, m => [`${m[1]} courts`, m[2]]]],
  last_minute: [[/ for (\d+% off)\.$/, m => [`${m[1]} a court today`, m.input!]]],
  tournament_joined: [[/^You're in (.+?) at (.+)$/, m => [`You\u2019re in ${m[1]}`, m[2]]]],
  tournament_offer: [[/^(A spot opened in .+?)\. (It's held.+)$/, m => [m[1], m[2]]]],
  tournament_cancelled: [[/^(.+?) on .+ has been cancelled/, m => [`${m[1]} is cancelled`, m.input!]]],
  tournament_message: [[/^(.+?): (.+)$/, m => [m[1], m[2]]]],
  club_announcement: [[/^(.+?): (.+)$/, m => [m[1], m[2]]]],
  club_open: [[/^(.+?) is now on PadelTech\. (.+)$/, m => [`${m[1]} is open`, m[2]]]],
  regular_keep: [[/^(Keep your .+?\?) (.+)$/, m => [m[1], m[2]]]],
  // "Mon 11 Jan 2:00 pm · Court 1 · Ben: Anyone got a spare racket?"
  chat: [[/^(.+? · .+?) · ([^:]{1,60}): (.+)$/, m => [`${m[2]} in the game chat`, m[3]]]],
  refund: [[new RegExp(`, so (?:your )?${M} is (?:being refunded|going back) to your card\\.$`), m => [`${m[1]} back to your card`, `${m.input!.slice(0, m.index)}.`]]],
  first_come_refund: [[new RegExp(`, so your ${M} is being refunded to your card\\.$`), m => [`${m[1]} back to your card`, `${m.input!.slice(0, m.index)}.`]]],
}
// These are saved as "Heading. The rest" (or "Heading! / ? The rest").
const HEADED = new Set(['briefing', 'monthly_report', 'fee_change', 'ball_boy', 'membership_ending', 'game'])

export function noticeOf(type: string, message: string): Notice {
  const base = baseType(type), msg = String(message ?? '').trim()
  const [heading, icon, tone, group] = KINDS[base] ?? (base.startsWith('tournament_') ? KINDS.tournament_message : ['From your club', 'bell', 'news', 'other'] as [string, string, Tone, Notice['group']])
  const kind = { icon, tone, group }
  for (const [re, make] of RULES[base] ?? []) {
    const m = msg.match(re)
    if (m) { const [title, detail] = make(m); return { title, detail, ...kind } }
  }
  const h = HEADED.has(base) ? msg.match(/^(.{3,70}?)([.!?]) (?=[A-Z0-9$\u2019'])([\s\S]+)$/) : null
  if (h) return { title: h[1] + (h[2] === '.' ? '' : h[2]), detail: h[3], ...kind }
  return { title: heading, detail: msg, ...kind }
}
