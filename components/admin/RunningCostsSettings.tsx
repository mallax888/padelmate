'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { Note, Rows, Section } from '@/components/ui/PageParts'
import { Panel, Tick } from '@/components/admin/PanelParts'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { dailyBreakeven, perDayText, type RunningCosts } from '@/lib/running-costs'

const muted = { color: 'var(--text-muted)' } as const
const whole = (n: number, currency: CurrencyCode) => formatPrice(n, currency)

// A club's running costs. They turn into the dashed breakeven line on the Reports chart. Owners only (front desk never sees money).
// The amount saves with the Save button. Showing or hiding the breakeven line is a switch on the Reports chart itself.
export default function RunningCostsSettings({ venueSlug, costs, currency }: { venueSlug: string; costs: RunningCosts | null; currency: CurrencyCode }) {
  const router = useRouter()
  const [c, setC] = useState<RunningCosts | null>(costs)
  const [text, setText] = useState(costs && costs.monthly > 0 ? String(costs.monthly) : '')
  const [busy, setBusy] = useState(false)

  const post = async (patch: { monthly?: number; show?: boolean }, after: (saved: boolean) => void) => {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/running-costs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, ...patch }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(data.error ?? 'Could not save.'); after(false) } else { toast.success('Saved'); after(true); router.refresh() }
    } catch { toast.error('Could not save. Check your connection and try again.'); after(false) }
    setBusy(false)
  }
  const typed = text.trim() === '' ? 0 : Number(text.replace(/[, ]/g, ''))
  const valid = Number.isFinite(typed) && typed >= 0 && typed <= 1_000_000
  const changed = c ? typed !== c.monthly : false
  const saveAmount = () => { if (!c || !valid) return; const next = Math.round(typed * 100) / 100; void post({ monthly: next }, ok => { if (ok) setC({ ...c, monthly: next }) }) }
  const daily = valid && typed > 0 ? dailyBreakeven(typed) : 0

  if (!c) return <Panel testId="running-costs-settings" id="running-costs"><Note>Not switched on yet. Run the 042 database change first.</Note></Panel>
  return (
    <Panel testId="running-costs-settings" id="running-costs">
      <p className="text-[14px] leading-relaxed" style={muted}>Rent, staff, power, balls: what it costs to open the doors.</p>
      <Section title="Each month">
        <label className="flex items-center gap-2 rounded-[14px] px-4 mb-3" style={{ minHeight: 52, background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <span className="text-[19px] font-bold" style={muted}>{currency === 'zar' ? 'R' : '$'}</span>
          <input id="running-costs-monthly" data-testid="running-costs-input" aria-label="Monthly running costs" inputMode="decimal" value={text} placeholder="0" disabled={busy}
            onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && valid && changed) saveAmount() }}
            className="price-figure w-full min-w-0 bg-transparent text-[19px] outline-none" style={{ color: 'var(--text-primary)' }} />
        </label>
        <button type="button" data-testid="running-costs-save" className="btn-main btn-main-lime w-full disabled:opacity-60" style={{ borderRadius: 16 }} disabled={busy || !valid || !changed} onClick={saveAmount}>{busy ? 'Saving…' : 'Save'}</button>
        <Note testId="running-costs-daily">{!valid ? 'Enter a number, like 9000.' : daily > 0 ? <>That works out at {perDayText(whole(daily, currency))}. PadelTech&apos;s 3% fee is already taken off your takings, so leave it out.</> : 'Leave it empty if you would rather not use the breakeven line.'}</Note>
      </Section>
      <div className="mt-4"><Rows><Tick>Reports shows which days made money</Tick><Tick>Only investors see this</Tick></Rows></div>
    </Panel>
  )
}
