'use client'
import { useEffect, useState } from 'react'
import Glyph from '@/components/ui/Glyph'
import Link from 'next/link'
import { fmtClockRange } from '@/lib/clock'
import WxIcon from '@/components/weather/WxIcon'
import { padelVerdict, rainWord, wetCode, windWord, wxLook, type WxHour } from '@/lib/weather'

type Link = { href: string; label: string }
type Wx = { state: 'ok'; hours: WxHour[]; link: Link } | { state: 'later'; from: string; link: Link } | { state: 'none' }

// One fetch per game, shared by the phone and computer copies of the card.
const cache = new Map<string, Promise<Wx>>()
function load(url: string): Promise<Wx> {
  if (!cache.has(url)) cache.set(url, fetch(url).then(r => r.ok ? r.json() : { state: 'none' }).catch(() => ({ state: 'none' as const })))
  return cache.get(url)!
}

const GOOD = 'var(--brand-green)', WARN = 'var(--amber-fill)', MAYBE = 'var(--wx-rain-icon)'
const card: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 20, overflow: 'hidden' }
// Plain tiles with the words in the normal text colour; only the small icons are coloured
// (Temp orange, Rain sky blue, Wind teal: app/globals.css, light and dark).
const tile: React.CSSProperties = { background: 'var(--bg-raised)', color: 'var(--text-primary)', borderRadius: 14, padding: '10px 10px 9px', minWidth: 0 }
const wi = (k: 'temp' | 'rain' | 'wind') => ({ width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: `var(--wx-${k}-icon)`, strokeWidth: 2.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, className: 'shrink-0' })
const Thermo = () => <svg {...wi('temp')}><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z" /></svg>
const Drop = () => <svg {...wi('rain')}><path d="M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z" /></svg>
const Wind = () => <svg {...wi('wind')}><path d="M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2M17.7 7.7A2.5 2.5 0 1 1 19.5 12H2" /></svg>
const label = 'flex items-center gap-1 text-[12px] font-extrabold'

function FullForecast({ link }: { link: Link }) {
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" data-testid="weather-link"
      className="flex items-center justify-between gap-3 px-4 py-3 text-[13px] font-bold"
      style={{ borderTop: '1px solid var(--border)', color: 'var(--brand-primary-text, var(--brand-primary))' }}>
      <span className="truncate">Full forecast on {link.label}</span><span aria-hidden className="text-base leading-none">›</span>
    </a>
  )
}

export default function GameWeather({ club, date, time, end, indoor, bookingId, kept = false }: { club: string; date: string; time: string; end?: string | null; indoor?: boolean | null; bookingId?: string; kept?: boolean }) {
  const [wx, setWx] = useState<Wx | null>(null)
  const [keep, setKeep] = useState(kept)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (indoor || !club) return
    let live = true
    load(`/api/weather?club=${encodeURIComponent(club)}&date=${date}&time=${time.slice(0, 5)}${end ? `&end=${end.slice(0, 5)}` : ''}`).then(w => { if (live) setWx(w) })
    return () => { live = false }
  }, [club, date, time, end, indoor])

  if (indoor || !wx || wx.state === 'none') return null

  if (wx.state === 'later') {
    const from = new Date(wx.from + 'T12:00:00Z').toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    return (
      <section data-testid="game-weather" data-state="later" style={card}>
        <div className="px-4 py-3 text-[13.5px] font-semibold" style={{ color: 'var(--text-muted)' }}><Glyph name="sun" /> The weather for this game shows here from {from}.</div>
        <FullForecast link={wx.link} />
      </section>
    )
  }

  // Only the hours being played: how it is when they start, with the wettest and windiest of the game.
  const h = wx.hours[0]
  const rain = Math.max(...wx.hours.map(x => x.rain)), wind = Math.max(...wx.hours.map(x => x.wind))
  const wetHour = wx.hours.find(x => wetCode(x.code))
  const when = new Date(date + 'T12:00:00Z').toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '')
  const look = wxLook(h.code, h.day)
  const v = padelVerdict(wx.hours)
  // Rain (or a storm) coming in during the game: one tap to the booker's options, or keep the game.
  const wet = v.tone === 'warn' && rain >= 50
  async function keepIt() {
    setSaving(true)
    try {
      const res = await fetch('/api/rain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId, action: 'keep' }) })
      if (res.ok) setKeep(true)
    } catch { /* stays as it was */ }
    setSaving(false)
  }
  const tone = v.tone === 'good' ? GOOD : v.tone === 'maybe' ? MAYBE : WARN
  return (
    <section data-testid="game-weather" data-state="ok" data-tone={v.tone} style={card} aria-label="Weather for your game">
      <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
        <span aria-hidden className="shrink-0 rounded-full" style={{ width: 9, height: 9, background: tone, boxShadow: `0 0 0 4px color-mix(in srgb, ${tone} 24%, transparent)` }} />
        <div className="min-w-0">
          <div className="font-extrabold text-[14.5px] leading-snug" data-testid="weather-verdict" style={{ color: 'var(--text-primary)' }}>{v.text}</div>
          <div className="text-[12.5px] font-semibold mt-0.5" data-testid="weather-when" style={{ color: 'var(--text-muted)' }}>{when} · {end ? fmtClockRange(time, end).replace('–', ' to ') : fmtClockRange(time, time).split('–')[1]}</div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 p-3">
        <div style={tile} data-testid="weather-temp">
          <div className={label}><Thermo />Temp</div>
          <div className="flex items-center gap-1.5 mt-1 text-[22px] font-black leading-none"><WxIcon icon={look.icon} />{h.temp}°</div>
          <div className="text-[11.5px] mt-1 truncate" style={{ color: 'var(--text-muted)' }}>{look.word}</div>
        </div>
        <div style={tile} data-testid="weather-rain">
          <div className={label}><Drop />Rain</div>
          <div className="mt-1 text-[22px] font-black leading-none">{rain}%</div>
          <div className="text-[11.5px] mt-1 truncate" style={{ color: 'var(--text-muted)' }}>{rainWord(rain, wetHour?.code)}</div>
        </div>
        <div style={tile} data-testid="weather-wind">
          <div className={label}><Wind />Wind</div>
          <div className="mt-1 text-[22px] font-black leading-none">{wind}</div>
          <div className="text-[11.5px] mt-1 truncate" style={{ color: 'var(--text-muted)' }}>km/h · {windWord(wind).replace(' wind', '')}</div>
        </div>
      </div>
      {wet && bookingId && (
        <div className="px-3 pb-3 -mt-1" data-testid="weather-rain-actions">
          {keep ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-[12.5px]" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }} data-testid="weather-kept">
              <span>Keeping it. We'll check again 3 hours before.</span>
              <Link href={`/rain/${bookingId}`} className="shrink-0 font-bold" style={{ color: 'var(--brand-primary-text)' }}>Options ›</Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link href={`/rain/${bookingId}`} data-testid="weather-options" className="text-center rounded-full py-2.5 text-[13.5px] font-extrabold" style={{ background: 'var(--lime)', color: '#0b1220' }}>See my options</Link>
              <button type="button" disabled={saving} onClick={keepIt} data-testid="weather-keep" className="rounded-full py-2.5 text-[13.5px] font-bold disabled:opacity-60" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Keep it</button>
            </div>
          )}
        </div>
      )}
      <FullForecast link={wx.link} />
    </section>
  )
}
