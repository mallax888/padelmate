'use client'

import { ask } from '@/components/ui/AskHost'
import Sheet, { SheetLabel } from '@/components/ui/Sheet'
import { BigFigure, BlueCard, FigureRow, LinkRow, Note, Rows, Section, blueWords } from '@/components/ui/PageParts'
import { Choices, GreyButton, OpenRow, Panel, SwitchRow } from '@/components/admin/PanelParts'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { DISCOUNT_CHOICES, MAX_PERKS, MAX_PLANS, type Plan } from '@/lib/plan-rules'
import type { PlanStats } from '@/lib/club-plans'

const field = { minHeight: 50, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const

const NEW = '__new__'

// The owner's plan editor: this club's plans, what each costs and gives, and what a
// discount costs the club. Saving goes through /api/admin/plans, which checks it all again.
export default function MembershipPlans({ venueSlug, currency, plans, stats, examplePrice }: {
  venueSlug: string
  currency: CurrencyCode
  plans: Plan[]
  stats: PlanStats
  // A real peak court price at this club, for "what a discount costs you".
  examplePrice: number | null
}) {
  const router = useRouter()
  // The plan being changed, in a pop-up; null when none is open.
  const [sel, setSel] = useState<string | null>(null)
  const current = sel === NEW || sel === null ? null : plans.find(p => p.key === sel) ?? null

  const [name, setName] = useState(current?.name ?? '')
  const [price, setPrice] = useState(current ? String(current.price) : '')
  const [discount, setDiscount] = useState<number>(current?.discountPercent ?? 10)
  const [windowDays, setWindowDays] = useState(current ? String(current.windowDays) : '21')
  const [perks, setPerks] = useState((current?.perks ?? []).join('\n'))
  const [active, setActive] = useState(current?.active ?? true)
  const [busy, setBusy] = useState(false)

  const load = (key: string) => {
    setSel(key)
    const p = key === NEW ? null : plans.find(x => x.key === key) ?? null
    setName(p?.name ?? ''); setPrice(p ? String(p.price) : ''); setDiscount(p?.discountPercent ?? 10)
    setWindowDays(p ? String(p.windowDays) : '21'); setPerks((p?.perks ?? []).join('\n')); setActive(p?.active ?? true)
  }

  const isCasual = sel === 'casual'
  const members = current ? (stats.counts[current.key] ?? 0) : 0
  const given = current ? (stats.granted[current.key] ?? 0) : 0
  const priceNum = Number(price)
  const eff = isCasual ? 0 : discount

  async function post(url: string, body: object, okText: string): Promise<boolean> {
    setBusy(true)
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(data.error ?? 'Could not save.'); return false }
      toast.success(okText)
      router.refresh()
      return data.key ?? true
    } catch {
      toast.error('Could not save. Check your connection and try again.')
      return false
    } finally { setBusy(false) }
  }

  async function save() {
    const out = await post('/api/admin/plans', {
      venueSlug, key: sel === NEW ? null : sel, name, price: isCasual ? 0 : priceNum, discountPercent: eff,
      windowDays: Number(windowDays), perks: perks.split('\n').map(s => s.trim()).filter(Boolean), active: isCasual ? true : active,
    }, 'Plan saved')
    if (out) setSel(null)
  }

  async function remove() {
    if (!current || !(await ask({ label: 'Plans', title: `Remove the ${current.name} plan?`, action: 'Remove the plan', keep: 'Keep it' }))) return
    if (await post('/api/admin/plans/remove', { venueSlug, key: current.key }, 'Plan removed')) setSel(null)
  }

  const canRemove = !!current && !current.builtIn && members === 0

  const input = 'w-full rounded-[14px] px-3.5 text-[15px] font-semibold disabled:opacity-60'
  return (
    <Panel testId="membership-plans">
      <BlueCard>
        <p className="text-[13px] font-semibold" style={blueWords}>Coming in each month</p>
        <BigFigure testId="plans-income">{formatPrice(stats.income, currency)}</BigFigure>
        <p className="text-[13px] font-semibold mt-1" style={blueWords}>{stats.paidMembers === 0 ? 'Nobody is on a paid plan yet' : `From ${stats.paidMembers} ${stats.paidMembers === 1 ? 'member' : 'members'} on a paid plan`}</p>
      </BlueCard>
      <Section title="Your plans">
        <Rows>
          {plans.map(p => { const n = stats.counts[p.key] ?? 0; return (
            <OpenRow key={p.key} onClick={() => load(p.key)} testId={`plan-${p.key}`} title={p.name} value={p.price === 0 ? 'Free' : formatPrice(p.price, currency)}
              sub={<>{p.key !== 'casual' && <span aria-hidden className="inline-block rounded-full mr-1.5" style={{ width: 8, height: 8, background: p.active ? '#22b06c' : 'var(--text-subtle)' }} />}{[p.key === 'casual' ? 'Normal prices' : p.active ? 'On sale' : 'Off', p.key === 'casual' ? null : p.discountPercent > 0 ? `${p.discountPercent}% off` : 'normal prices', n > 0 ? `${n} ${n === 1 ? 'member' : 'members'}` : 'no members yet'].filter(Boolean).join(', ')}</>} />
          ) })}
        </Rows>
        {plans.length < MAX_PLANS && <div className="mt-3"><GreyButton onClick={() => load(NEW)} testId="plan-add">Add a plan</GreyButton></div>}
        <Note>Tap a plan to change its price or what it gives.</Note>
      </Section>
      <Section title="What it costs you"><Rows><FigureRow label="Given in discounts" sub="Last 30 days" value={formatPrice(stats.givenAway, currency)} /></Rows></Section>

      {sel !== null && (
        <Sheet label="Memberships" title={current ? `Edit ${current.name}` : 'New plan'} sub={isCasual ? 'Everyone without a paid plan is on this one.' : undefined} onClose={() => setSel(null)} action={busy ? 'Saving…' : 'Save changes'} onAction={() => void save()} busy={busy} testId="plan-editor">
          <SheetLabel>Name</SheetLabel>
          <input id="plan-name" aria-label="Plan name" value={name} onChange={e => setName(e.target.value.slice(0, 40))} className={input} style={field} />
          {!isCasual && (<>
            <SheetLabel>Price a month</SheetLabel>
            <div className="relative"><span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] font-bold" style={{ color: 'var(--text-muted)' }}>{currency === 'zar' ? 'R' : '$'}</span>
              <input id="plan-price" aria-label="Price a month" inputMode="numeric" value={price} onChange={e => setPrice(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))} className={input} style={{ ...field, paddingLeft: 30 }} /></div>
            <SheetLabel>Discount on courts</SheetLabel>
            <Choices<number> label="Discount" cols={DISCOUNT_CHOICES.length > 4 ? 3 : DISCOUNT_CHOICES.length} value={discount} onPick={setDiscount} testId="plan-discount" items={DISCOUNT_CHOICES.map(d => ({ v: d as number, text: d === 0 ? 'None' : `${d}%` }))} />
          </>)}
          <SheetLabel hint={`one a line, up to ${MAX_PERKS}`}>Extras you promise</SheetLabel>
          <textarea id="plan-perks" aria-label="Extras you promise" rows={3} value={perks} onChange={e => setPerks(e.target.value)} placeholder="Free towel hire" className={`${input} py-3 leading-relaxed`} style={{ ...field, minHeight: 0, resize: 'none' }} />
          <Note>Players see these with the discount. Delivering them is up to you.</Note>
          {examplePrice !== null && (
            <p className="rounded-[14px] px-4 py-3 mt-4 text-[13.5px] leading-relaxed" data-testid="plan-effect" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
              A {formatPrice(examplePrice, currency)} peak court costs them <b style={{ color: 'var(--text-primary)' }}>{formatPrice(Math.round(examplePrice * (1 - eff / 100)), currency)}</b>.
              {eff > 0 && <> You give up <b style={{ color: 'var(--text-primary)' }}>{formatPrice(examplePrice - Math.round(examplePrice * (1 - eff / 100)), currency)}</b> each time.</>}
            </p>
          )}
          <div className="mt-4"><Rows>
            {!isCasual && <SwitchRow title="Sell this plan" label="Offer this plan" sub={active ? 'Players can buy it' : 'Nobody new can buy it. Members keep it'} on={active} onClick={() => setActive(a => !a)} />}
            {members > 0 && current && <LinkRow testId={`plan-members-${current.key}`} href={`/players?venue=${encodeURIComponent(venueSlug)}${current.key === 'casual' ? '' : '&seg=members'}&plan=${encodeURIComponent(current.key)}`} title="Who’s on it" sub={given > 0 ? `${given} of them free, given by you` : undefined} value={`${members} ${members === 1 ? 'member' : 'members'}`} />}
            {canRemove && <button type="button" onClick={() => void remove()} disabled={busy} data-testid="plan-remove" className="w-full text-left px-4 text-[14.5px] font-bold disabled:opacity-50" style={{ minHeight: 52, color: 'var(--brand-crimson)' }}>Remove this plan</button>}
          </Rows></div>
          {!isCasual && <Note>A plan lasts a month and players buy it again. A new price is for the next month they buy, never one already paid. It works at your club only.</Note>}
        </Sheet>
      )}
    </Panel>
  )
}
