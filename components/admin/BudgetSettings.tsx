'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'

const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const muted = { color: 'var(--text-muted)' } as const
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const addMonths = (m: string, n: number) => { const [y, mm] = m.split('-').map(Number); const t = new Date(Date.UTC(y, mm - 1 + n, 1)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}` }

// Club settings → Budget: the revenue the club plans to take each month, for "revenue against budget" on Numbers and
// in the monthly investor email. Twelve months from this one; "Same every month" fills them in one go.
// What the club cost to set up, and profit made before PadelTech: for "Paying back the club" on Numbers. Owners only.
function SetupCost({ venueSlug, setupCost, sign }: { venueSlug: string; setupCost: { cost: number; before: number } | null | 'off'; sign: string }) {
  const router = useRouter()
  const [cost, setCost] = useState(setupCost && setupCost !== 'off' ? String(setupCost.cost) : '')
  const [before, setBefore] = useState(setupCost && setupCost !== 'off' && setupCost.before ? String(setupCost.before) : '')
  const [busy, setBusy] = useState(false)
  if (setupCost === 'off') return <div className="rounded-[20px] p-5 text-sm" style={{ ...card, ...muted }}>Paying back the club needs the 082 database change. Run it, then come back here.</div>
  const save = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/setup-cost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, setupCost: cost, profitBefore: before }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) toast.error(data.error ?? 'Could not save.')
      else { toast.success('Set-up cost saved'); router.refresh() }
    } catch { toast.error('Could not save. Check your connection and try again.') }
    setBusy(false)
  }
  const field = (id: string, label: React.ReactNode, value: string, set: (v: string) => void, hint: string, placeholder: string) => (
    <div className="mt-3 first:mt-0">
      <label className="text-sm font-black" style={{ color: 'var(--text-primary)' }} htmlFor={id}>{label}</label>
      <div className="relative mt-2"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm" style={muted}>{sign}</span>
        <input id={id} inputMode="numeric" value={value} onChange={e => set(e.target.value.replace(/[^\d]/g, ''))} placeholder={placeholder}
          className="w-full rounded-xl px-3 text-sm" style={{ minHeight: 44, paddingLeft: 26, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid={id} /></div>
      <p className="text-[12px] mt-1.5" style={muted}>{hint}</p>
    </div>
  )
  return (
    <div className="rounded-[20px] p-5" style={card} data-testid="setup-cost-box">
      {field('setup-cost', 'What the club cost to set up', cost, setCost, 'Courts, building, fit-out. Numbers shows how much is paid back and when it will all be back. Owners only.', '640000')}
      {field('profit-before', <>Profit before PadelTech <span className="font-semibold" style={muted}>(optional)</span></>, before, setBefore, 'If the club was open before it joined, what it had already earned back.', '0')}
      <button type="button" disabled={busy} onClick={() => void save()} className="btn-main rounded-full mt-4 disabled:opacity-60" data-testid="setup-save">{busy ? 'Saving…' : 'Save set-up cost'}</button>
    </div>
  )
}

export default function BudgetSettings({ venueSlug, budget, thisMonth, sign, setupCost }: { venueSlug: string; budget: Record<string, number> | null; thisMonth: string; sign: string; setupCost?: { cost: number; before: number } | null | 'off' }) {
  const router = useRouter()
  const months = Array.from({ length: 12 }, (_, k) => addMonths(thisMonth, k))
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(months.map(m => [m, budget?.[m] ? String(budget[m]) : ''])))
  const [same, setSame] = useState('')
  const [busy, setBusy] = useState(false)
  if (budget === null) return <div className="rounded-[20px] p-5 text-sm" style={{ ...card, ...muted }}>Budgets need the 081 database change. Run it, then come back here.</div>
  const save = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/budget', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, budget: vals }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) toast.error(data.error ?? 'Could not save.')
      else { toast.success('Budget saved'); router.refresh() }
    } catch { toast.error('Could not save. Check your connection and try again.') }
    setBusy(false)
  }
  const input = 'w-full rounded-xl px-3 text-sm text-right'
  const inputStyle = { minHeight: 40, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const
  return (
    <div className="flex flex-col gap-3" data-testid="budget-settings">
      {setupCost !== undefined && <SetupCost venueSlug={venueSlug} setupCost={setupCost} sign={sign} />}
      <p className="text-xs leading-relaxed" style={muted}>The revenue you plan to take each month. Numbers and the monthly investor email show how the club is doing against it.</p>
      <div className="rounded-[20px] p-5" style={card}>
        <label className="text-sm font-black" style={{ color: 'var(--text-primary)' }} htmlFor="budget-same">Same every month</label>
        <div className="flex gap-2 mt-2">
          <div className="relative flex-1"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm" style={muted}>{sign}</span>
            <input id="budget-same" inputMode="numeric" value={same} onChange={e => setSame(e.target.value.replace(/[^\d]/g, ''))} placeholder="85000" className={input} style={{ ...inputStyle, paddingLeft: 26 }} data-testid="budget-same" /></div>
          <button type="button" disabled={!same} onClick={() => setVals(Object.fromEntries(months.map(m => [m, same])))} className="rounded-full px-4 text-sm font-bold disabled:opacity-50" style={{ minHeight: 40, border: '1.5px solid var(--border)', color: 'var(--text-primary)' }} data-testid="budget-fill">Fill all</button>
        </div>
      </div>
      <div className="rounded-[20px] p-5 grid grid-cols-2 gap-x-4 gap-y-2" style={card}>
        {months.map(m => (
          <label key={m} className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-primary)' }}>
            <span className="w-16 shrink-0 font-bold">{MONTHS[Number(m.slice(5, 7)) - 1]} {m.slice(2, 4)}</span>
            <input inputMode="numeric" value={vals[m]} onChange={e => setVals({ ...vals, [m]: e.target.value.replace(/[^\d]/g, '') })} className={input} style={inputStyle} aria-label={`Budget for ${m}`} data-testid={`budget-${m}`} />
          </label>
        ))}
      </div>
      <button type="button" disabled={busy} onClick={() => void save()} className="btn-main disabled:opacity-60" data-testid="budget-save">{busy ? 'Saving…' : 'Save budget'}</button>
    </div>
  )
}
