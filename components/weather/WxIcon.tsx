// The weather, drawn in the app's line style: sun yellow, rain blue, clouds in the colour of the words.
import type { WxPicture } from '@/lib/weather'

const SUN = '#ffd23f', WET = 'var(--wx-rain-icon)'
const cloud = 'M8 15h9a3.7 3.7 0 0 0 .4-7.4 5.3 5.3 0 0 0-10-.4A4 4 0 0 0 8 15z'
const PICTURE: Record<WxPicture, JSX.Element> = {
  sun: <g stroke={SUN}><circle cx="12" cy="12" r="4.2" /><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.100l1.400 1.400M18.500 5.500l-1.400 1.400M6.900 17.100l-1.400 1.400" /></g>,
  moon: <path stroke={SUN} d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z" />,
  suncloud: <><g stroke={SUN}><path d="M8 3v1.600M3 9h1.600M4.600 5.200l1.100 1.100M11.800 5.200l-1 1" /><path d="M5 10.600A3.400 3.400 0 0 1 11 7.300" /></g><path d="M9.500 19h8a3.700 3.700 0 0 0 .4-7.400 5.300 5.300 0 0 0-10-.4A4 4 0 0 0 9.500 19z" /></>,
  cloud: <path d="M8 18h9a3.700 3.700 0 0 0 .4-7.400 5.300 5.300 0 0 0-10-.4A4 4 0 0 0 8 18z" />,
  fog: <><path d={cloud} /><path d="M5 18.500h14M8 21.500h8" /></>,
  rain: <><path d={cloud} /><path stroke={WET} d="M9 18.500l-.8 2M13 18.500l-.8 2M17 18.500l-.8 2" /></>,
  snow: <><path d={cloud} /><path stroke={WET} d="M8.500 19.500h.01M12.500 19.500h.01M16.500 19.500h.01" strokeWidth={3} /></>,
  storm: <><path d={cloud} /><path stroke={SUN} d="M13 16l-2.500 3h3L11 22" /></>,
}

export default function WxIcon({ icon, size = 20 }: { icon: WxPicture; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">{PICTURE[icon]}</svg>
  )
}
