// A player's round picture: their photo when they've added one, otherwise their initials on a colour.
import { getInitials } from '@/lib/utils'

export default function Avatar({ name, photoUrl, size = 42, bg = '#1F5FB5', fg = '#fff', className = '', testId }: {
  name: string | null | undefined; photoUrl?: string | null; size?: number; bg?: string; fg?: string; className?: string; testId?: string
}) {
  const box = { width: size, height: size } as const
  return photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- a small, already-square photo from our own route
    <img src={photoUrl} alt="" width={size} height={size} loading="lazy" className={`rounded-full object-cover shrink-0 ${className}`} style={box} data-testid={testId ?? 'avatar-photo'} />
  ) : (
    <span className={`rounded-full inline-flex items-center justify-center font-extrabold shrink-0 ${className}`} data-testid={testId ?? 'avatar-initials'}
      style={{ ...box, background: bg, color: fg, fontSize: Math.round(size * 0.31) }}>{getInitials(name ?? '')}</span>
  )
}
