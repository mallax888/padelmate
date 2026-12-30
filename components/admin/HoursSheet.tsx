'use client'
// Opening hours: every day the same, the weekend different, or each day on its own.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import Toggle from '@/components/ui/Toggle'
import { fmtClock } from '@/lib/clock'
import { saveFor } from '@/lib/save'
import { DAY_KEYS, DAY_NAMES, TIME_CHOICES, defaultWeek, fromMinutes, toMinutes, type DayHours, type DayKey, type WeekHours } from '@/lib/venue-hours'
import { WEEKDAYS, WEEKEND, hoursMode, intoMode, setDays, type HoursMode } from '@/lib/hours-picture'

const pick = { minHeight: 46, background: 'var(--bg-base)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const

export default function HoursSheet({ venueSlug, hours, onClose }: { venueSlug: string; hours: WeekHours | null; onClose: () => void }) {
  const router = useRouter()
  const [week, setWeek] = useState<WeekHours>(hours ?? defaultWeek()), [mode, setMode] = useState<HoursMode>(() => hoursMode(hours ?? defaultWeek())), [busy, setBusy] = useState(false)
  const groups: { label: string; days: readonly DayKey[] }[] = mode === 'every' ? [{ label: 'Every day', days: DAY_KEYS }] : mode === 'weekend' ? [{ label: 'Monday to Friday', days: WEEKDAYS }, { label: 'Saturday and Sunday', days: WEEKEND }] : DAY_KEYS.map(d => ({ label: DAY_NAMES[d], days: [d] }))
  const each = mode === 'each', set = (days: readonly DayKey[], h: DayHours) => setWeek(w => setDays(w, days, h))
  // Seven rows on a phone: 10 pm, not 10:00 pm, so the time is never cut off.
  const clock = (t: string) => each ? fmtClock(t).replace(':00', '') : fmtClock(t)
  const go = async () => {
    setBusy(true); const { error, d } = await saveFor('/api/admin/venue-settings', { venueSlug, hours: week }); setBusy(false)
    if (error) { toast.error(error); return }
    const n = d.outside ?? 0
    toast.success(n ? `Saved. ${n} ${n === 1 ? 'game is' : 'games are'} booked outside these hours and still on. Move or cancel ${n === 1 ? 'it' : 'them'} on the Board.` : 'Opening hours saved', n ? { duration: 8000 } : undefined); router.refresh(); onClose()
  }
  return (
    <Sheet label="Opening hours" title="When are you open?" sub="The hours players can book. Games already booked stay." onClose={onClose} testId="hours-sheet" busy={busy} action={busy ? 'Saving…' : 'Save hours'} onAction={go} why={DAY_KEYS.every(d => !week[d]) && 'Open on at least one day'}>
      <div className="flex gap-1 rounded-[14px] p-1 mt-4" style={{ background: 'var(--bg-base)' }} role="radiogroup" aria-label="How your hours are set">
        {([['every', 'Every day'], ['weekend', 'Weekend differs'], ['each', 'Each day']] as const).map(([m, t]) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} data-on={mode === m ? 'true' : undefined} data-testid={`hours-${m}`} onClick={() => { setMode(m); setWeek(w => intoMode(w, m)) }}
            className="wh-seg flex-auto px-2 rounded-[11px] text-[13px] font-bold whitespace-nowrap" style={{ minHeight: 40, color: mode === m ? undefined : 'var(--text-muted)' }}>{t}</button>
        ))}
      </div>
      <div className={each ? 'mt-3' : 'mt-1'}>
        {groups.map(g => {
          const h = week[g.days[0]]
          return (
            <div key={g.label} className={each ? 'flex items-center gap-2 py-1.5' : 'mt-4'} data-testid="hours-group">
              <div className={each ? 'w-9 shrink-0 text-[13.5px] font-extrabold' : 'flex items-center justify-between gap-3 text-[15px] font-extrabold mb-1'} style={{ color: 'var(--text-primary)' }}>
                {g.label}{!each && mode === 'weekend' && <Toggle on={!!h} label={`${g.label} open`} onClick={() => set(g.days, h ? null : { open: '07:00', close: '22:00' })} />}
              </div>
              {h ? (
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <select aria-label={`${g.label} opens`} value={h.open} className="flex-1 min-w-0 rounded-[13px] px-2 text-[14.5px] font-extrabold" style={pick}
                    onChange={e => set(g.days, { open: e.target.value, close: toMinutes(h.close) <= toMinutes(e.target.value) ? fromMinutes(Math.min(toMinutes(e.target.value) + 60, 1440)) : h.close })}>
                    {TIME_CHOICES.filter(t => t !== '24:00').map(t => <option key={t} value={t}>{clock(t)}</option>)}
                  </select>
                  <span className="text-[13px] shrink-0" style={{ color: 'var(--text-muted)' }}>to</span>
                  <select aria-label={`${g.label} closes`} value={h.close} className="flex-1 min-w-0 rounded-[13px] px-2 text-[14.5px] font-extrabold" style={pick} onChange={e => set(g.days, { open: h.open, close: e.target.value })}>
                    {TIME_CHOICES.filter(t => toMinutes(t) > toMinutes(h.open)).map(t => <option key={t} value={t}>{t === '24:00' ? 'midnight' : clock(t)}</option>)}
                  </select>
                </div>
              ) : <span className="flex-1 text-[14px] font-bold" style={{ color: 'var(--text-muted)' }}>Closed</span>}
              {each && <Toggle on={!!h} label={`${g.label} open`} onClick={() => set(g.days, h ? null : { open: '07:00', close: '22:00' })} />}
            </div>
          )
        })}
      </div>
    </Sheet>
  )
}
