'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { Note, Rows } from '@/components/ui/PageParts'
import { Panel, SwitchRow } from '@/components/admin/PanelParts'
import { BRIEFING_HOURS, hourLabel, type BriefingSettings as Settings } from '@/lib/briefing'


// A club's morning briefing: on or off, the time, and phone and email. Saves as it is changed.
export default function BriefingSettings({ venueSlug, settings }: { venueSlug: string; settings: Settings | null }) {
  const router = useRouter()
  const [s, setS] = useState<Settings | null>(settings)
  const [busy, setBusy] = useState(false)

  const save = async (patch: Partial<Settings>) => {
    if (!s) return
    const before = s
    setS({ ...s, ...patch }); setBusy(true)
    try {
      const res = await fetch('/api/admin/briefing-settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, ...patch }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setS(before); toast.error(data.error ?? 'Could not save.') } else { toast.success('Saved'); router.refresh() }
    } catch { setS(before); toast.error('Could not save. Check your connection and try again.') }
    setBusy(false)
  }
  if (!s) return <Panel testId="briefing-settings"><Note>Not switched on yet. Run the 035 database change.</Note></Panel>
  return (
    <Panel testId="briefing-settings">
      <Rows>
        <SwitchRow title="Yesterday’s numbers" label="Morning briefing" sub={s.enabled ? 'Every morning, for investors' : 'Off: investors get nothing'} on={s.enabled} disabled={busy} onClick={() => void save({ enabled: !s.enabled })} testId="briefing-switch" />
        {s.enabled && (
          <div className="flex items-center justify-between gap-3 px-4 py-2" style={{ minHeight: 56 }}>
            <label htmlFor="briefing-hour" className="text-[14.5px] font-bold" style={{ color: 'var(--text-primary)' }}>Send it at</label>
            <select id="briefing-hour" value={s.hour} disabled={busy} onChange={e => void save({ hour: Number(e.target.value) })}
              className="rounded-[12px] px-3 text-[14.5px] font-extrabold" style={{ minHeight: 44, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
              {BRIEFING_HOURS.map(h => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </div>
        )}
        {s.enabled && <SwitchRow title="By phone alert" on={s.push} disabled={busy} onClick={() => void save({ push: !s.push })} />}
        {s.enabled && <SwitchRow title="By email" on={s.email} disabled={busy} onClick={() => void save({ email: !s.email })} />}
      </Rows>
      {s.enabled && <Note>It’s sent on the club’s own time and also shows in the bell. Managers never get it.</Note>}
    </Panel>
  )
}
