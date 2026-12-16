// The cover page (/start): a club owner or manager picks Player, Manager or Owner each time they open the app, unless
// they switched on "Always open where I left off". Players have one side, so they never see it.
import { isManagerRole } from '@/lib/view-mode'

export const COVER_SKIP_COOKIE = 'pc_cover_skip'
export const showCover = (role: string | null | undefined, skip: string | null | undefined): boolean => isManagerRole(role) && skip !== '1'

// Browser only: remember (or forget) "Always open where I left off".
export function setCoverSkip(on: boolean) {
  if (typeof document === 'undefined') return
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = on
    ? `${COVER_SKIP_COOKIE}=1; Max-Age=${365 * 24 * 60 * 60}; Path=/; SameSite=Lax${secure}`
    : `${COVER_SKIP_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax${secure}`
}
