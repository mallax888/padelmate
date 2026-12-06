// Server only: the mode this request is in (Player, Manager or Owner), from the person's role and their remembered choice.
import { cookies } from 'next/headers'
import { splitOn } from '@/lib/club-access'
import { VIEW_COOKIE, resolveViewMode, type ViewMode } from '@/lib/view-mode'

export const currentMode = (role: string | null | undefined): ViewMode =>
  resolveViewMode(role, cookies().get(VIEW_COOKIE)?.value, splitOn())
