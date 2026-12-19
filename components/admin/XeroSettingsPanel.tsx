'use client'

import { ask } from '@/components/ui/AskHost'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'

type Status = {
  configured: boolean
  connected: boolean
  tenantName?: string
  bankAccountId?: string | null
  bankAccountIdAud?: string | null
  bankAccountIdZar?: string | null
  revenueAccountCode?: string | null
  bankAccounts?: { id: string; name: string; currencyCode?: string | null }[]
  revenueAccounts?: { code: string; name: string }[]
}

export default function XeroSettingsPanel() {
  const [status, setStatus] = useState<Status | null>(null)
  const [loading, setLoading] = useState(true)
  const [bankAccountId, setBankAccountId] = useState('')
  // Xero won't take a bank transaction in anything but its bank account's own
  // currency, so income from Australian and South African venues needs an
  // account of its own. Left blank where the club doesn't trade there.
  const [bankAccountIdAud, setBankAccountIdAud] = useState('')
  const [bankAccountIdZar, setBankAccountIdZar] = useState('')
  const [revenueCode, setRevenueCode] = useState('')
  const [saving, setSaving] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/xero/status')
      const data = await res.json()
      setStatus(data)
      setBankAccountId(data.bankAccountId ?? '')
      setBankAccountIdAud(data.bankAccountIdAud ?? '')
      setBankAccountIdZar(data.bankAccountIdZar ?? '')
      setRevenueCode(data.revenueAccountCode ?? '')
    } catch {
      toast.error('Could not load Xero status')
    }
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const save = async () => {
    if (!bankAccountId || !revenueCode) {
      toast.error('Pick a bank account and a revenue account')
      return
    }
    setSaving(true)
    const findBank = (id: string) => status?.bankAccounts?.find(a => a.id === id)
    const bankAccount = findBank(bankAccountId)
    const revenueAccount = status?.revenueAccounts?.find(a => a.code === revenueCode)
    const res = await fetch('/api/xero/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bankAccountId,
        bankAccountName: bankAccount?.name,
        bankAccountIdAud,
        bankAccountNameAud: findBank(bankAccountIdAud)?.name,
        bankAccountIdZar,
        bankAccountNameZar: findBank(bankAccountIdZar)?.name,
        revenueAccountCode: revenueCode,
        revenueAccountName: revenueAccount?.name,
      }),
    })
    setSaving(false)
    if (!res.ok) {
      toast.error('Could not save Xero settings')
      return
    }
    const body = await res.json().catch(() => ({}))
    if (body.currencyAccountsSaved === false) {
      // The columns land with migration 021; everything else saved fine.
      toast.success('Settings saved, but the per-currency accounts need migration 021 run first')
    } else {
      toast.success('Xero settings saved — payments will now sync automatically')
    }
    load()
  }

  const disconnect = async () => {
    if (!(await ask({ label: 'Xero', title: 'Disconnect Xero?', body: 'Payments stop syncing until you reconnect.', action: 'Disconnect', keep: 'Keep connected' }))) return
    const res = await fetch('/api/xero/disconnect', { method: 'POST' })
    if (!res.ok) {
      toast.error('Could not disconnect Xero')
      return
    }
    toast.success('Xero disconnected')
    load()
  }

  const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
  const LABEL = { letterSpacing: '0.14em', color: 'var(--label-blue)' } as const
  const XeroTile = () => (
    <span aria-hidden className="inline-flex items-center justify-center rounded-[14px] text-white text-[19px] font-black" style={{ width: 46, height: 46, background: '#13b5ea' }}>X</span>
  )

  if (loading) {
    return <div className="rounded-[20px] text-center py-12 text-sm" style={{ ...card, color: 'var(--text-muted)' }}>Loading…</div>
  }

  // Owners never see setup details here: before PadelTech has switched Xero on, it just says so.
  if (!status?.configured) {
    return (
      <div className="rounded-[20px] p-6" style={card} data-testid="xero-not-ready">
        <XeroTile />
        <div className="text-[17px] font-black mt-3" style={{ color: 'var(--text-primary)' }}>Xero is coming soon</div>
        <p className="text-[13.5px] leading-relaxed mt-1.5" style={{ color: 'var(--text-muted)' }}>
          Card payments, refunds and pack sales will go straight into your books, each with the player&apos;s name. PadelTech is switching it on; chat with us if you&apos;d like it sooner.
        </p>
      </div>
    )
  }

  if (!status.connected) {
    return (
      <div className="rounded-[20px] p-6" style={card} data-testid="xero-connect">
        <XeroTile />
        <div className="text-[17px] font-black mt-3" style={{ color: 'var(--text-primary)' }}>Connect your Xero</div>
        <p className="text-[13.5px] leading-relaxed mt-1.5 mb-4" style={{ color: 'var(--text-muted)' }}>
          Every paid booking, credit pack, membership and split payment goes straight into your books as a bank transaction. Takes 2 minutes.
        </p>
        <a href="/api/xero/connect" className="btn-main btn-main-lime" style={{ borderRadius: 16 }}>Connect Xero →</a>
        <p className="text-[12px] mt-3" style={{ color: 'var(--text-subtle)' }}>Investors only. You can disconnect at any time.</p>
      </div>
    )
  }

  const nameOf = (id: string) => (status.bankAccounts ?? []).find(a => a.id === id)?.name
  const accountRow = (code: string, country: string, value: string, set: (v: string) => void, none: string) => (
    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-2 sm:items-center px-5 py-3.5" style={{ borderTop: '1px solid var(--border)' }}>
      <div className="text-[14px] font-black" style={{ color: 'var(--text-primary)' }}>{code} <span className="font-semibold text-[13px]" style={{ color: 'var(--text-muted)' }}>{country}</span></div>
      <select className="input text-sm" value={value} onChange={e => set(e.target.value)} data-testid={`xero-bank-${code}`}>
        <option value="">{none}</option>
        {(status.bankAccounts ?? []).map(a => <option key={a.id} value={a.id}>{a.name}{a.currencyCode ? ` (${a.currencyCode})` : ''}</option>)}
      </select>
    </div>
  )

  return (
    <div className="space-y-5" data-testid="xero-connected">
      <div className="rounded-[20px] p-5 md:p-6 text-white" style={{ background: 'radial-gradient(120% 120% at 100% 0%, rgba(127,176,255,.35), transparent 55%), linear-gradient(160deg, #2f6fd6, #1d3f8d)', boxShadow: '0 14px 30px rgba(29,63,141,.28)' }}>
        <div className="flex items-center justify-between gap-3">
          <span className="inline-block rounded-full px-3 py-1 text-[11px] font-black uppercase" style={{ background: '#fff', color: '#0f151c', letterSpacing: '0.08em' }}>Xero</span>
          <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-extrabold" style={{ background: 'rgba(34,176,108,.28)', color: '#c4f7dc' }}>● Connected</span>
        </div>
        <div className="text-[24px] md:text-[26px] font-black mt-3">{status.tenantName}</div>
        <div className="text-[13.5px] mt-1" style={{ color: '#dbe7ff' }}>
          {status.bankAccountId && status.revenueAccountCode ? `NZD payments go to ${nameOf(status.bankAccountId) ?? 'your bank account'}` : 'Choose where payments go below, then they start syncing'}
        </div>
      </div>

      <div>
        <div className="text-[11.5px] font-extrabold uppercase mb-2.5 ml-0.5" style={LABEL}>Bank account for each currency</div>
        <div className="rounded-[20px] overflow-hidden" style={card}>
          {accountRow('NZD', 'New Zealand', bankAccountId, setBankAccountId, 'Choose an account')}
          {accountRow('AUD', 'Australia', bankAccountIdAud, setBankAccountIdAud, "None: Australian payments aren't sent")}
          {accountRow('ZAR', 'South Africa', bankAccountIdZar, setBankAccountIdZar, "None: South African payments aren't sent")}
          <div className="px-5 py-3 text-[12px]" style={{ borderTop: '1px solid var(--border)', color: 'var(--text-muted)' }}>
            Xero only takes a payment into an account in its own currency, so each country you take bookings in needs its own account. Leave one empty and those payments are skipped, never filed in the wrong currency.
          </div>
        </div>
      </div>

      <div>
        <div className="text-[11.5px] font-extrabold uppercase mb-2.5 ml-0.5" style={LABEL}>Income is coded to</div>
        <div className="rounded-[20px] p-5" style={card}>
          <select className="input text-sm" value={revenueCode} onChange={e => setRevenueCode(e.target.value)} data-testid="xero-revenue">
            <option value="">Choose an income account</option>
            {(status.revenueAccounts ?? []).map(a => <option key={a.code} value={a.code}>{a.name} ({a.code})</option>)}
          </select>
          {(!status.bankAccountId || !status.revenueAccountCode) && (
            <p className="text-[12.5px] font-bold mt-2.5" style={{ color: 'var(--busy-amber)' }}>Payments won&apos;t sync until the NZD account and the income account are both chosen.</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button className="btn-main btn-main-lime disabled:opacity-50" style={{ width: 'auto', padding: '0 26px', borderRadius: 16 }} disabled={saving} onClick={save} data-testid="xero-save">
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="text-[13px] font-extrabold" style={{ color: 'var(--brand-crimson)' }} onClick={disconnect} data-testid="xero-disconnect">Disconnect Xero</button>
      </div>
    </div>
  )
}
