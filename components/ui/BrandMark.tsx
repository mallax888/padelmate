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

export default function BrandMark({ size = 14, stacked = false, onBlue = false }: { size?: number; stacked?: boolean; onBlue?: boolean }) {
  const mate = onBlue ? '#cfe0ff' : 'var(--brand-primary-text)'
  if (stacked) {
    return (
      <div className="flex flex-col items-center" style={{ gap: 8 }}>
        <PadelBall size={size * 1.8} />
        <div style={{ fontSize: size, fontWeight: 900, letterSpacing: '-0.01em', userSelect: 'none' }}>PADEL<span style={{ color: mate }}>TECH</span></div>
      </div>
    )
  }
  return (
    <span className="inline-flex items-center" style={{ gap: 8, fontWeight: 900, letterSpacing: '0.14em', fontSize: size, userSelect: 'none' }}>
      <PadelBall size={Math.round(size * 1.6)} />
      <span>PADEL<span style={{ color: mate }}>TECH</span></span>
    </span>
  )
}
