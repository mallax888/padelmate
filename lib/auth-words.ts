// What went wrong when logging in, signing up or changing a password, in words for the person doing it.
type AuthErr = { message?: string; code?: string; name?: string; status?: number } | null | undefined
const is = (e: AuthErr, code: string, words: RegExp) => e?.code === code || words.test(e?.message ?? '')

export const notConfirmed = (e: AuthErr): boolean => is(e, 'email_not_confirmed', /not confirmed/i)
export const hasAccount = (e: AuthErr): boolean => is(e, 'user_already_exists', /already (been )?registered/i)

export function authWords(e: AuthErr): string {
  if (is(e, 'invalid_credentials', /invalid login/i)) return "That email and password don't match. Check them and try again."
  if (notConfirmed(e)) return 'Confirm your email first: tap the link we sent you.'
  if (hasAccount(e)) return 'You already have an account with that email.'
  if (e?.name === 'AuthRetryableFetchError' || /failed to fetch|network|load failed/i.test(e?.message ?? '')) return 'We could not reach PadelTech. Check your connection and try again.'
  if (e?.status === 429 || /rate limit|too many|security purposes/i.test(e?.message ?? '')) return 'Too many tries. Wait a minute, then try again.'
  if (is(e, 'same_password', /different from the old/i)) return 'That is the password you already have. Choose a different one.'
  if (is(e, 'weak_password', /weak|at least \d+ char/i)) return 'Choose a stronger password: at least 8 characters, and not a common one.'
  if (is(e, 'user_banned', /banned/i)) return 'This account is closed.'
  if (e?.name === 'AuthSessionMissingError' || /session missing/i.test(e?.message ?? '')) return 'This link has run out. Ask for a new one.'
  return e?.message || 'Something went wrong. Please try again.'
}
