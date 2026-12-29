'use client'
// Club settings → Packs: what a player pays and what they get to spend, up to five, each with its own switch.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { HERO_BG } from '@/components/ui/PageHero'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { MAX_PACKS, STARTER_PACKS, shortMoney, type PackInput } from '@/lib/wallet'
import type { PackStats } from '@/lib/wallet-server'

const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const, muted = { color: 'var(--text-muted)' } as const
type Row = { pay: string; get: string; on: boolean }
export default function PacksSettings({ venueSlug, packs, stats, currency }: { venueSlug: string; packs: PackInput[]; stats: PackStats; currency: CurrencyCode }) {
  const router = useRouter(), [busy, setBusy] = useState(false)
  const [rows, setRows] = useState<Row[]>((packs.length ? packs : STARTER_PACKS).map(p => ({ pay: String(p.pay), get: String(p.get), on: p.on })))
  const set = (i: number, x: Partial<Row>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...x } : r))), money = (c: number) => shortMoney(formatPrice(c / 100, currency)), sign = currency === 'zar' ? 'R' : '$'
  const save = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/packs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, packs: rows.map(r => ({ pay: Number(r.pay), get: Number(r.get), on: r.on })) }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) toast.error(d.error ?? 'Could not save.')
      else { toast.success(rows.some(r => r.on) ? 'Packs saved. They’re on sale now' : 'Packs saved. None are on sale'); router.refresh() }
    } catch { toast.error('Could not save. Check your connection and try again.') }
    setBusy(false)
  }
  const field = (i: number, k: 'pay' | 'get', label: string) => (
    <label className="flex-1 min-w-0"><span className="block text-[12px] mb-1" style={muted}>{label}</span>
      <span className="relative block"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>{sign}</span>
        <input inputMode="numeric" value={rows[i][k]} onChange={e => set(i, { [k]: e.target.value.replace(/[^\d]/g, '').slice(0, 4) })} data-testid={`pack-${k}`} className="w-full rounded-[11px] text-[16px] font-black" style={{ minHeight: 44, paddingLeft: 24, paddingRight: 6, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} /></span></label>
  )
  return (
    <div className="flex flex-col gap-2.5" data-testid="packs-settings">
      <p className="text-[13px] leading-relaxed" style={muted}>Players pay up front and get a little extra to play with. You choose what each pack gives. The credit goes in their Padel Wallet for this club and lasts 3 years.</p>
      {rows.map((r, i) => (
        <div key={i} className="rounded-[18px] p-3.5" style={card} data-testid="pack-setting">
          <div className="flex items-end gap-2.5">
            {field(i, 'pay', 'Player pays')}{field(i, 'get', 'They get')}
            <button type="button" role="switch" aria-checked={r.on} aria-label={`Sell the ${sign}${r.pay} pack`} onClick={() => set(i, { on: !r.on })} data-testid="pack-switch" className="shrink-0 grid place-items-center" style={{ width: 52, height: 44 }}>
              <span aria-hidden className="relative block rounded-full" style={{ width: 48, height: 28, background: r.on ? '#d4f53c' : 'var(--bg-raised)', border: '1px solid var(--border)' }}><span className="absolute rounded-full" style={{ width: 20, height: 20, top: 3, left: r.on ? 23 : 3, background: r.on ? '#17240a' : 'var(--text-muted)' }} /></span></button>
          </div>
          <div className="flex items-center justify-between mt-1.5"><span className="text-[12px]" style={muted}>{r.on ? 'On sale' : 'Not on sale'}{Number(r.get) > Number(r.pay) && Number(r.pay) > 0 ? ` · ${Math.round((Number(r.get) / Number(r.pay) - 1) * 100)}% extra` : ''}</span>
            <button type="button" onClick={() => setRows(rows.filter((_, k) => k !== i))} className="text-[12.5px] font-bold" style={{ minHeight: 32, ...muted }}>Remove</button></div>
        </div>
      ))}
      {rows.length < MAX_PACKS && <button type="button" onClick={() => setRows([...rows, { pay: '', get: '', on: true }])} data-testid="pack-add" className="rounded-[18px] text-[14.5px] font-extrabold" style={{ minHeight: 48, border: '1px dashed var(--border)', color: 'var(--label-blue)' }}>+ Add a pack</button>}
      <div className="rounded-[18px] px-4 py-3.5 text-white" style={{ background: HERO_BG }} data-testid="pack-stats">
        <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: '#cfe0ff' }}>This month</div>
        <div className="text-[21px] font-black mt-1">{money(stats.paidCents)} paid up front</div>
        <div className="text-[13px] mt-0.5" style={{ color: '#dbe7ff' }}>{stats.sold} {stats.sold === 1 ? 'pack' : 'packs'} sold · {money(stats.owedCents)} of credit still to play</div>
      </div>
      <button type="button" disabled={busy} onClick={() => void save()} className="btn-main btn-main-lime disabled:opacity-60" style={{ borderRadius: 16 }} data-testid="packs-save">{busy ? 'Saving…' : 'Save packs'}</button>
    </div>
  )
}
