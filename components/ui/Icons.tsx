// One look for every small icon in the app: line icons, the same weight, drawn in the colour of the words beside them
// (white on the blue ticket and in dark mode, dark in light mode). Use these instead of emoji (📍 ✏️ 📅) next to words.
type P = { size?: number; className?: string }
const base = (size: number) => ({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, style: { flexShrink: 0 } })

export const PinIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
)
export const PencilIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
)
export const CalendarIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>
)
export const CompassIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}><circle cx="12" cy="12" r="10" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" /></svg>
)
// A padel racket, tilted: an oval head with holes and a thick grip.
export const RacketIcon = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className}>
    <g transform="rotate(45 12 12)">
      <ellipse cx="12" cy="8" rx="5.2" ry="6" />
      <path d="M12 14v6.6" strokeWidth="3.2" />
      <circle cx="10.2" cy="6.3" r=".9" fill="currentColor" stroke="none" /><circle cx="13.8" cy="6.3" r=".9" fill="currentColor" stroke="none" />
      <circle cx="10.2" cy="9.6" r=".9" fill="currentColor" stroke="none" /><circle cx="13.8" cy="9.6" r=".9" fill="currentColor" stroke="none" />
    </g>
  </svg>
)
// Repeats every week (a weekly regular).
export const RepeatIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}><path d="M17 2l3 3-3 3" /><path d="M4 11V9a4 4 0 0 1 4-4h12" /><path d="M7 22l-3-3 3-3" /><path d="M20 13v2a4 4 0 0 1-4 4H4" /></svg>
)
export const TrophyIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}><path d="M8 4h8v5a4 4 0 0 1-8 0V4z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" /><path d="M12 13v4M8.5 20h7M10 17h4" /></svg>
)
// Money split between people.
export const SplitIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}><circle cx="8" cy="9" r="4" /><circle cx="16" cy="15" r="4" /><path d="M8 7.5v3M16 13.5v3" /></svg>
)
export const BallIcon = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className}><circle cx="12" cy="12" r="8.5" /><path d="M5 7.5c3 2 3 7 0 9M19 7.5c-3 2-3 7 0 9" /></svg>
)

// Status as a coloured dot and plain words (Home's Coming up, My bookings): orange to pay, green paid, lime weekly.
export const LockIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
)
export const GridIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 10h18M9 4v17" /></svg>
)
export const BellIcon = ({ size = 14, className }: P) => (
  <svg {...base(size)} className={className}><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>
)
// Padel Wallet
export const WalletIcon = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className} aria-hidden><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H17v3" /><path d="M3 7.5V17a2.5 2.5 0 0 0 2.5 2.5H20V8H5.5" /><circle cx="16.2" cy="13.7" r="0.9" fill="currentColor" /></svg>
)
export const SendIcon = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className} aria-hidden><path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z" /></svg>
)
export const CardIcon = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className} aria-hidden><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18M7 15h4" /></svg>
)
export const GiftIcon = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className} aria-hidden><path d="M4 11h16v9H4zM3 7.5h18V11H3zM12 7.5V20M12 7.5C10 3 6 4 7.5 7.5M12 7.5c2-4.5 6-3.5 4.5 0" /></svg>
)
export const SwapIcon = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className} aria-hidden><path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5" /></svg>
)
export type DotKind = 'owe' | 'paid' | 'reg' | 'none' | 'late'
// none: grey, for a week skipped or still to come. late: red, past the time to pay.
export const DOT_COLOUR: Record<DotKind, string> = { owe: '#F28C38', paid: '#22b06c', reg: '#c4e62a', none: '#8a94a6', late: '#e5484d' }
export function StatusDot({ kind, text, testId, extra }: { kind: DotKind; text: string; testId?: string; extra?: Record<string, string> }) {
  return (
    <span data-testid={testId} data-chip={kind} {...extra} className="inline-flex items-center gap-1.5 text-[11.5px] font-extrabold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
      <span aria-hidden data-dot className="rounded-full shrink-0" style={{ width: 8, height: 8, background: DOT_COLOUR[kind] }} />{text}
    </span>
  )
}
