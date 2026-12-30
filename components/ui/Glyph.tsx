// The app's drawn icons by name, sized with the words around them (1em), in the same line style as Icons.tsx. Use this
// wherever an emoji would go: in a sentence, on a button, or big in an empty page's card.
import type { CSSProperties } from 'react'

const DOT = { fill: 'currentColor', stroke: 'none' } as const
const DRAWN = {
  mail: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M4 7.5l8 5.5 8-5.5" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  trophy: <><path d="M8 4h8v5a4 4 0 0 1-8 0V4z" /><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" /><path d="M12 13v4M8.5 20h7M10 17h4" /></>,
  medal: <><path d="M8.5 3l3.5 6 3.5-6" /><circle cx="12" cy="15" r="6" /><path d="M12 12.4v5.2M10.6 13.4l1.4-1" /></>,
  ladder: <><path d="M8 3v18M16 3v18M8 7.5h8M8 12h8M8 16.5h8" /></>,
  repeat: <><path d="M17 2l3 3-3 3" /><path d="M4 11V9a4 4 0 0 1 4-4h12" /><path d="M7 22l-3-3 3-3" /><path d="M20 13v2a4 4 0 0 1-4 4H4" /></>,
  trend: <><path d="M3 17l6-6 4 4 8-9" /><path d="M15 6h6v6" /></>,
  crown: <><path d="M4 18h16M4.5 15L3 6.5l5 3.5 4-6 4 6 5-3.5L19.5 15z" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" /></>,
  people: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" /></>,
  grid: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 10h18M9 4v17" /></>,
  compass: <><circle cx="12" cy="12" r="9.5" /><path d="M16 8l-2 6-6 2 2-6 6-2z" /></>,
  ball: <><circle cx="12" cy="12" r="8.5" /><path d="M5 7.5c3 2 3 7 0 9M19 7.5c-3 2-3 7 0 9" /></>,
  racket: <g transform="rotate(45 12 12)"><ellipse cx="12" cy="8" rx="5.2" ry="6" /><path d="M12 14v6.6" strokeWidth="3.2" /><circle cx="10.2" cy="6.3" r=".9" {...DOT} /><circle cx="13.8" cy="6.3" r=".9" {...DOT} /><circle cx="10.2" cy="9.6" r=".9" {...DOT} /><circle cx="13.8" cy="9.6" r=".9" {...DOT} /></g>,
  card: <><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M2.5 10h19" /></>,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  bell: <><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  tag: <><path d="M3 11.5V4a1 1 0 0 1 1-1h7.5L21 12.5 12.5 21 3 11.5z" /><circle cx="7.8" cy="7.8" r="1.2" {...DOT} /></>,
  dollar: <><circle cx="12" cy="12" r="9" /><path d="M12 6.500v11M14.800 9.200c-.400-1-1.500-1.500-2.800-1.500-1.600 0-2.800.800-2.800 2.100 0 3 5.800 1.400 5.800 4.300 0 1.400-1.300 2.200-3 2.200-1.500 0-2.700-.600-3.100-1.700" /></>,
  bolt: <path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12.5L13 2z" />,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 2.6 3.8 5.8 3.8 9S15 18.4 12 21c-3-2.6-3.8-5.8-3.8-9S9 5.6 12 3z" /></>,
  gift: <><rect x="3.5" y="11" width="17" height="10" rx="1.5" /><path d="M2.5 7.5h19V11h-19zM12 7.5V21" /><path d="M12 7.5S10.5 3 8 3a2.2 2.2 0 0 0 0 4.5h4zM12 7.5S13.5 3 16 3a2.2 2.2 0 0 1 0 4.5h-4z" /></>,
  chat: <path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z" />,
  link: <><path d="M10 13.5a4.5 4.5 0 0 0 6.4.4l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" /><path d="M14 10.5a4.5 4.5 0 0 0-6.4-.4l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" /></>,
  thumb: <path d="M7 10.5V21H3.5V10.5H7zm0 0L11 3a2.6 2.6 0 0 1 2.6 2.6V9h5.2a2 2 0 0 1 2 2.3l-1.2 8a2 2 0 0 1-2 1.7H7" />,
  hourglass: <path d="M6 3h12M6 21h12M7.5 3v3.5L12 12l4.5-5.5V3M7.5 21v-3.5L12 12l4.5 5.5V21" />,
  mic: <><rect x="9" y="2.5" width="6" height="11.5" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5" /></>,
  speaker: <><path d="M4 9.5v5h3.5L12.5 19V5L7.5 9.5H4z" /><path d="M16 9a4.2 4.2 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" /></>,
  screen: <><rect x="2.5" y="4.5" width="19" height="12.5" rx="2" /><path d="M8 21h8M12 17v4" /></>,
  camera: <><path d="M3 8.5a2 2 0 0 1 2-2h2.5L9 4h6l1.5 2.5H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8.5z" /><circle cx="12" cy="13" r="3.8" /></>,
  rain: <><path d="M7 15.5a4.5 4.5 0 1 1 .7-8.9 5.8 5.8 0 0 1 11 2A3.6 3.6 0 0 1 18 15.500H7z" /><path d="M8 18.500l-1 2.500M12.500 18.500l-1 2.500M17 18.500l-1 2.500" /></>,
  sun: <><circle cx="8" cy="8" r="3" /><path d="M8 1.800v1.400M1.800 8h1.400M3.600 3.600l1 1M12.400 3.600l-1 1" /><path d="M9.500 20a4 4 0 1 1 .6-7.900 5 5 0 0 1 9.400 1.700A3.200 3.200 0 0 1 19 20H9.500z" /></>,
  house: <path d="M3 11.500L12 4l9 7.500M5.500 9.500V20h13V9.500M10 20v-5.500h4V20" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5.300l3.500 2" /></>,
  umbrella: <><path d="M3 12.500a9 9 0 0 1 18 0H3zM12 2v1.500M12 12.500V19a2.200 2.200 0 0 1-4.400 0" /></>,
  undo: <><path d="M8 4L3.500 8.500 8 13" /><path d="M3.500 8.500H15a5.500 5.500 0 0 1 0 11H9" /></>,
  flag: <path d="M5.5 21V4M5.5 5H18l-3 4 3 4H5.5" />,
  share: <path d="M12 15V4M7 8.5L12 4l5 4.500M5 13v6h14v-6" />,
  desk: <><circle cx="12" cy="6.500" r="3" /><path d="M7 13c0-2 2.200-3.200 5-3.200s5 1.200 5 3.200" /><rect x="4" y="13" width="16" height="7" rx="1.500" /></>,
  manager: <><circle cx="12" cy="7.500" r="3.800" /><path d="M5 20.500a7 7 0 0 1 14 0M10 14l2 3 2-3" /></>,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  signout: <path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10" />,
  bin: <path d="M4 7h16M9.5 7V4.500h5V7M6.500 7l1 13.500h9l1-13.500M10 11v5.500M14 11v5.500" />,
  cross: <path d="M6 6l12 12M18 6L6 18" />,
  cup: <><path d="M5 5h14l-2 16H7L5 5zM6 11h12" /><path d="M12 5l2.500-3.500" /></>,
  shirt: <path d="M8.500 3.500L3 6.500l2 5 2.500-1V20.500h9V10.500l2.500 1 2-5-5.500-3a3.500 3.500 0 0 1-7 0z" />,
  bag: <><path d="M5 8h14l1 13H4L5 8z" /><path d="M8.500 10.500V7a3.500 3.500 0 0 1 7 0v3.500" /></>,
  bulb: <><path d="M9 17.500h6M10 21h4M8.500 14.500a6.300 6.300 0 1 1 7 0c-.500.500-.500 1.500-.500 3H9c0-1.500 0-2.500-.500-3z" /></>,
  tool: <path d="M14.500 6.500a4.200 4.200 0 0 1 5.300-3.700l-2.500 2.700 1.200 2.500 2.700.3a4.200 4.200 0 0 1-6 3.700L7.500 20.500a2.100 2.100 0 0 1-3-3l8.200-8a4.200 4.200 0 0 1 1.800-3z" />,
  child: <><circle cx="12" cy="6" r="3" /><path d="M12 9v7M6.500 11.500L12 13l5.500-1.500M12 16l-3.500 5M12 16l3.500 5" /></>,
} as const
export type GlyphName = keyof typeof DRAWN

export default function Glyph({ name, size = '1.1em', className, style }: { name: GlyphName; size?: number | string; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden data-glyph={name}
      className={className} style={{ display: 'inline-block', verticalAlign: '-0.16em', flexShrink: 0, ...style }}>{DRAWN[name]}</svg>
  )
}
