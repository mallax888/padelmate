// The PadelTech ball and name. One ball everywhere (the logo, the front page, "You're booked!", the poster, the desk
// sheet; the emails use a picture of the same ball): lime, two seams across the top and bottom, and white lines
// thick enough to read at logo size. The drawing lives in lib/ball.ts so pages that build HTML by hand
// (the poster) use exactly the same shapes.
import { useId } from 'react'
import { BALL } from '@/lib/ball'

export function PadelBall({ size = 24, tick = false, tickClassName }: { size?: number; tick?: boolean; tickClassName?: string }) {
  const id = useId().replace(/:/g, '')
  const small = size < 30
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" style={{ flexShrink: 0, colorScheme: 'light' }}>
      <defs>
        <radialGradient id={`pb${id}`} cx="35%" cy="30%" r="75%">
          {BALL.stops.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
        </radialGradient>
        <clipPath id={`pc${id}`}><circle cx="50" cy="50" r="47" /></clipPath>
      </defs>
      <circle cx="50" cy="50" r="47" fill={`url(#pb${id})`} />
      <g clipPath={`url(#pc${id})`} fill="none" stroke="#fff" strokeWidth={small ? BALL.seamSmall : BALL.seam} strokeLinecap="round" transform={`rotate(${BALL.tilt} 50 50)`}>
        {BALL.seams.map(d => <path key={d} d={d} />)}
      </g>
      {!small && <ellipse cx="36" cy="26" rx="12" ry="7" fill="#fff" opacity="0.25" transform="rotate(-25 36 26)" />}
      {tick && <path className={tickClassName} d={BALL.tick} fill="none" stroke="#17240a" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}

// The PadelTech logo: the words, the lime swooshes and its ball. Two pictures of it: white words for dark screens and
// dark words for light ones. tone="auto" follows light/dark mode; "dark" or "light" is for a surface that is always
// one or the other (the blue sign-in panel, the poster). The app icon is the TP mark (public/icons).
export const LOGO_RATIO = 800 / 318
export function Logo({ height = 40, tone = 'auto', className = '' }: { height?: number; tone?: 'auto' | 'dark' | 'light'; className?: string }) {
  const width = Math.round(height * LOGO_RATIO)
  // Small WebP copies (600 wide: sharp at 80px tall on a 3x phone screen, about a quarter of the PNG's size). The
  // PNGs stay for emails, which can't rely on WebP. With both light and dark versions on the page, both are
  // lazy: the browser only fetches the one that's showing (the hidden one is never laid out).
  const img = (src: string, cls: string, lazy: boolean) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="PadelTech" width={width} height={height} className={cls} style={{ height, width: 'auto', maxWidth: '100%' }} draggable={false} decoding="async" loading={lazy ? 'lazy' : undefined} />
  )
  if (tone === 'dark') return <span className={`inline-flex ${className}`} data-testid="logo">{img('/brand/logo-dark.webp', '', false)}</span>
  if (tone === 'light') return <span className={`inline-flex ${className}`} data-testid="logo">{img('/brand/logo-light.webp', '', false)}</span>
  return (
    <span className={`inline-flex ${className}`} data-testid="logo">
      {img('/brand/logo-light.webp', 'logo-for-light', true)}
      {img('/brand/logo-dark.webp', 'logo-for-dark', true)}
    </span>
  )
}

export default function BrandMark({ size = 14, stacked = false, onBlue = false }: { size?: number; stacked?: boolean; onBlue?: boolean }) {
  return <Logo height={Math.min(92, Math.round(size * (stacked ? 3.4 : 3.1)))} tone={onBlue ? 'dark' : 'auto'} />
}
