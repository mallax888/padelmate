'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { BlueCard, Note, Rows, Section } from '@/components/ui/PageParts'
import { BlueLine, Choices, Panel, PickRow, SwitchRow, Tick } from '@/components/admin/PanelParts'
import { FREE_HOURS, hoursWord, type CancellationRule } from '@/lib/cancellation-rules'


// A club's cancellation rule. Saves as it is changed. Players see it before they pay and when they cancel.
export default function CancellationSettings({ venueSlug, rule, rainRefund = null }: { venueSlug: string; rule: CancellationRule | null; rainRefund?: boolean | null }) {
  const router = useRouter()
  const [r, setR] = useState<CancellationRule | null>(rule)
  const [busy, setBusy] = useState(false)
  const [rain, setRain] = useState<boolean | null>(rainRefund)
  const saveRain = async (on: boolean) => {
    const before = rain
    setRain(on); setBusy(true)
    try {
      const res = await fetch('/api/admin/cancellation-rule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, rainRefund: on }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setRain(before); toast.error(data.error ?? 'Could not save.') } else { toast.success('Saved'); router.refresh() }
    } catch { setRain(before); toast.error('Could not save. Check your connection and try again.') }
    setBusy(false)
  }

  const save = async (patch: Partial<CancellationRule>) => {
    if (!r) return
    const before = r
    setR({ ...r, ...patch }); setBusy(true)
    try {
      const res = await fetch('/api/admin/cancellation-rule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, ...patch }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setR(before); toast.error(data.error ?? 'Could not save.') } else { toast.success('Saved'); router.refresh() }
    } catch { setR(before); toast.error('Could not save. Check your connection and try again.') }
    setBusy(false)
  }
  if (!r) return <Panel testId="cancellation-settings"><Note>Not switched on yet. Run the 037 database change first.</Note></Panel>
  return (
    <Panel testId="cancellation-settings">
      <BlueCard><BlueLine small="What players see" big={`Free until ${hoursWord(r.freeHours)} before`} note={r.after === 'half' ? 'After that, half comes back as credit' : 'After that, nothing comes back'} testId="cancel-now" /></BlueCard>
      <Section title="Free to cancel until">
        <Choices label="Free cancellation until" testId="cancel-hours" value={r.freeHours} disabled={busy} onPick={h => void save({ freeHours: h })} items={FREE_HOURS.map(h => ({ v: h as number, text: `${h} h`, say: `${hoursWord(h)} before` }))} />
      </Section>
      <Section title="After that">
        <div role="radiogroup" aria-label="After that, if they cancel"><Rows>
          <PickRow testId="after-half" on={r.after === 'half'} disabled={busy} title="Half back" sub="Padel Wallet credit for their next game" onClick={() => { if (r.after !== 'half') void save({ after: 'half' }) }} />
          <PickRow testId="after-keep" on={r.after === 'keep'} disabled={busy} title="Keep it all" sub="Nothing comes back" onClick={() => { if (r.after !== 'keep') void save({ after: 'keep' }) }} />
        </Rows></div>
      </Section>
      {rain !== null && (
        <Section title="Rain on an outdoor court" testId="rain-refund-setting">
          <Rows><SwitchRow title="Full refund when rain is likely" sub={rain ? 'Or move indoors or to a drier time' : 'They can still move the game for free'} on={rain} disabled={busy} onClick={() => void saveRain(!rain)} testId="rain-full" /></Rows>
        </Section>
      )}
      <Section title="Always">
        <Rows>
          <Tick testId="cancel-new-only">Games already booked keep the rule they were booked under</Tick>
          <Tick>If you cancel, everyone gets all of it back</Tick>
          <Tick>Friends who paid a share always get it back</Tick>
        </Rows>
      </Section>
    </Panel>
  )
}
