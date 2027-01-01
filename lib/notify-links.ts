// Where a notification takes you when tapped (pure, client-safe). A notification's type can carry where it's about
// after a colon: "chat:<game id>", "game:<match id>", or a page path ("split_reminder:/mybookings?open=<booking id>",
// "tournament_ended:/tournaments/<id>"), so tapping it lands on that exact game, not a general list.
export const withLink = (type: string, path: string): string => `${type}:${path}`
export const baseType = (type: string): string => {
  const i = type.indexOf(':')
  return i === -1 ? type : type.slice(0, i)
}

// Shares and weekly payments you owe, and anything about one of your bookings, open My bookings.
const BOOKING_TYPES = new Set([
  'split_reminder', 'split_payment', 'split_paid', 'share_cover_due', 'share_covered', 'cover_shares',
  'regular_created', 'regular_payment', 'regular_paid', 'regular_prepay', 'regular_keep', 'booking_released', 'booking_rescheduled',
  'booking_moved_indoors', 'booking_cancelled', 'rain_alert', 'refund', 'invite_joined',
])

export function destinationFor(type: string): string {
  const i = type.indexOf(':')
  const ref = i === -1 ? '' : type.slice(i + 1)
  if (ref.startsWith('/')) return ref
  const base = baseType(type)
  if (base === 'chat' && ref) return `/chat/${ref}`
  if (base === 'game' && ref) return `/find-a-game/match/${ref}`
  // "X is requesting $30" is written by the booker's phone and carries no game (database rule), so it opens
  // My bookings on the first share you still owe.
  if (base === 'split_request') return '/mybookings?open=owed'
  if (BOOKING_TYPES.has(base)) return '/mybookings'
  if (base.startsWith('tournament_')) return '/tournaments'
  if (base.startsWith('league_')) return '/leagues'
  switch (base) {
    case 'ball_boy': return '/ball-boy'
    case 'chat_report': return '/admin/today'
    case 'club_open': return '/book'
    case 'price_change': return '/admin/setup'
    case 'team_change': return '/admin/team'
    case 'membership_given': case 'membership_ended': case 'membership_ending': return '/membership'
    case 'photo_removed': return '/home'
    case 'waitlist_open': return '/book?wl=1'
    case 'court_offer': return '/book?offer=1'
    case 'last_minute': return '/book'
    case 'weekly_offer': return '/book'
    case 'result_confirm': return '/home'
    case 'result_confirmed': case 'result_rejected': return '/record-match'
    case 'idea_suggestion': return '/admin/suggestions'
    case 'referral_credit': case 'wallet': return '/wallet'
    case 'gift_card': return '/gift'
    case 'club_announcement': return '/home'
    case 'monthly_report': return '/admin/report'
    case 'briefing': return '/admin/today'
    case 'fee_change': return '/admin/money'
    case 'timer_late': return '/platform/launch'
    case 'club_request': case 'club_added': return '/platform'
  }
  return '/find-a-game'
}
