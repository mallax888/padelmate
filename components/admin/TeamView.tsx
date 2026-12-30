'use client'

import { whyNot } from '@/lib/why'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { getInitials } from '@/lib/utils'
import { copyText } from '@/lib/copy-text'
import type { TeamScope } from '@/lib/team'
import Sheet, { SheetLabel } from '@/components/ui/Sheet'
import Avatar from '@/components/ui/Avatar'
import Glyph from '@/components/ui/Glyph'
import InviteTeam, { type PendingInvite } from './InviteTeam'
import { clubTint, clubShort, initials } from '@/components/club/ClubSwitcher'

const display = { fontFamily: 'var(--font-display), Manrope, sans-serif' } as const
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const sectionLabel = { color: 'var(--text-subtle)' } as const

type Role = 'admin' | 'staff'
type Member = { id: string; name: string; email: string; role: Role; scope: TeamScope; scopeLabel: string; isMe: boolean; seesMoney?: boolean; clubs?: string[] }
type Club = { slug: string; name: string }
type Found = { id: string; name: string; email: string; role: string; isMe: boolean }

const ROLE_TEXT: Record<Role, { title: string; text: string; pill: string }> = {
  admin: { title: 'Investor', text: 'Everything, including profit and settings', pill: 'Investor' },
  staff: { title: 'Manager', text: 'Runs the club: bookings, players, courts, prices, coaches and the takings. Never profit', pill: 'Manager' },
}

function Radio({ selected }: { selected: boolean }) {
  return <span aria-hidden className="ml-auto shrink-0 rounded-full" style={{ width: 22, height: 22, border: selected ? '7px solid var(--lime)' : '2px solid var(--text-subtle)' }} />
}

function Option({ selected, onClick, title, text, children }: { selected: boolean; onClick: () => void; title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div role="radio" aria-checked={selected} tabIndex={0} onClick={onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}
      className="rounded-[14px] px-3.5 py-3 mt-2 cursor-pointer"
      style={{ minHeight: 64, background: selected ? 'rgba(212,245,60,.12)' : 'var(--bg-base)', border: `1.5px solid ${selected ? 'var(--lime-text)' : 'var(--border)'}` }}>
      <div className="flex items-center gap-3">
        <div className="min-w-0">
          <div className="text-sm font-extrabold" style={{ color: 'var(--text-primary)' }}>{title}</div>
          {text && <div className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{text}</div>}
        </div>
        <Radio selected={selected} />
      </div>
      {children}
    </div>
  )
}

// "Sees the money": one switch per manager, saved as soon as it is flipped.
// Several clubs (072, C2): one switch per club the investor runs. On means this manager runs it. Saved as you tap.
function ManagerClubs({ userId, name, clubs, initial, onSaved }: { userId: string; name: string; clubs: Club[]; initial: string[]; onSaved: () => void }) {
  const [on, setOn] = useState<string[]>(initial)
  const [busy, setBusy] = useState<string | null>(null)
  const flip = async (slug: string) => {
    const next = on.includes(slug) ? on.filter(s => s !== slug) : [...on, slug]
    if (!next.length) { toast.error(`${name} needs at least one club. To take away all of them, use Remove from team.`); return }
    setBusy(slug)
    const res = await fetch('/api/admin/team/clubs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, clubs: next }) })
    const d = await res.json().catch(() => ({}))
    setBusy(null)
    if (!res.ok) { toast.error(d.error ?? 'Could not save that.'); return }
    setOn(next); onSaved()
  }
  return (
    <div data-testid="manager-clubs">
      <SheetLabel>Runs</SheetLabel>
      <div className="rounded-[16px] overflow-hidden" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}>
        {clubs.map((c, i) => {
          const active = on.includes(c.slug)
          return (
            <div key={c.slug} className="flex items-center gap-3 px-3.5 py-3" style={{ borderTop: i ? '1px solid var(--border)' : 'none' }}>
              <span aria-hidden className="shrink-0 rounded-[11px] inline-flex items-center justify-center text-[11px] font-black text-white" style={{ width: 34, height: 34, background: clubTint(c.slug) }}>{initials(c.name)}</span>
              <span className="min-w-0 flex-1 text-[14.5px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{clubShort(c.name)}</span>
              <button type="button" role="switch" aria-checked={active} aria-label={`${name} runs ${clubShort(c.name)}`} disabled={!!busy} onClick={() => flip(c.slug)} data-testid="manager-club-switch" data-slug={c.slug}
                className="shrink-0 relative rounded-full disabled:opacity-60" style={{ width: 50, height: 30, background: active ? 'var(--brand-primary)' : 'var(--border)' }}>
                <span aria-hidden className="absolute rounded-full" style={{ top: 3, left: active ? 23 : 3, width: 24, height: 24, background: '#ffffff', transition: 'left .15s' }} />
              </button>
            </div>
          )
        })}
      </div>
      <p className="text-[11.5px] mt-2" style={{ color: 'var(--text-muted)' }}>{name} only sees the clubs switched on. Changes save straight away.</p>
    </div>
  )
}

function MoneySwitch({ userId, name, initial, onChanged }: { userId: string; name: string; initial: boolean; onChanged: (on: boolean) => void }) {
  const [on, setOn] = useState(initial)
  const [busy, setBusy] = useState(false)
  const flip = async () => {
    setBusy(true)
    const res = await fetch('/api/admin/team/money', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, on: !on }) })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { toast.error(d.error ?? 'Could not save that.'); return }
    setOn(!on); onChanged(!on)
    toast.success(!on ? `${name} now sees the money` : `${name} no longer sees money`)
  }
  return (
    <div className="rounded-[14px] px-3.5 py-3 mt-4 flex items-center gap-3" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }} data-testid="money-switch-row">
      <div className="min-w-0">
        <div className="text-sm font-extrabold" style={{ color: 'var(--text-primary)' }}>Sees the money</div>
        <div className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{on ? 'Takings, budget, who owes and busy times. Never profit, running costs, payback, bank payouts or PadelTech’s fee.' : `Off. No dollar amounts anywhere for ${name}.`}</div>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label="Sees the money" disabled={busy} onClick={flip} data-testid="money-switch"
        className="ml-auto shrink-0 relative rounded-full disabled:opacity-60" style={{ width: 50, height: 30, background: on ? 'var(--brand-primary)' : 'var(--border)' }}>
        <span aria-hidden className="absolute rounded-full" style={{ top: 3, left: on ? 23 : 3, width: 24, height: 24, background: '#ffffff', transition: 'left .15s' }} />
      </button>
    </div>
  )
}

// Who the person covers: one club, a whole country, or everything -- only the
// choices the current owner may themselves give.
function ScopePicker({ scope, setScope, clubs, countries, canGrantAll }: {
  scope: TeamScope; setScope: (s: TeamScope) => void; clubs: Club[]; countries: string[]; canGrantAll: boolean
}) {
  const clubSel = scope.kind === 'club' ? scope.venueSlug : clubs[0]?.slug ?? ''
  const countrySel = scope.kind === 'country' ? scope.country : countries[0] ?? ''
  const selectStyle = { minHeight: 44, background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const
  return (
    <div role="radiogroup" aria-label="Which clubs">
      <Option selected={scope.kind === 'club'} onClick={() => setScope({ kind: 'club', venueSlug: clubSel })} title="One club" text="Only the club chosen below">
        {scope.kind === 'club' && (
          <select aria-label="Club" value={clubSel} onClick={e => e.stopPropagation()} onChange={e => setScope({ kind: 'club', venueSlug: e.target.value })}
            className="w-full rounded-xl px-3 mt-2.5 text-sm font-semibold" style={selectStyle}>
            {clubs.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        )}
      </Option>
      {countries.length > 0 && (
        <Option selected={scope.kind === 'country'} onClick={() => setScope({ kind: 'country', country: countrySel })} title="All clubs in a country" text="Every club in the country chosen below">
          {scope.kind === 'country' && (
            <select aria-label="Country" value={countrySel} onClick={e => e.stopPropagation()} onChange={e => setScope({ kind: 'country', country: e.target.value })}
              className="w-full rounded-xl px-3 mt-2.5 text-sm font-semibold" style={selectStyle}>
              {countries.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </Option>
      )}
      {canGrantAll && <Option selected={scope.kind === 'all'} onClick={() => setScope({ kind: 'all' })} title="All clubs" text="Every club on PadelTech" />}
    </div>
  )
}

const RolePicker = ({ role, setRole }: { role: Role; setRole: (r: Role) => void }) => (
  <div role="radiogroup" aria-label="Their role">
    {(['admin', 'staff'] as const).map(r => <Option key={r} selected={role === r} onClick={() => setRole(r)} title={ROLE_TEXT[r].title} text={ROLE_TEXT[r].text} />)}
  </div>
)

async function send(body: object): Promise<string | null> {
  try {
    const res = await fetch('/api/admin/team', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    return res.ok ? null : (data.error ?? 'Could not save that change.')
  } catch {
    return 'Could not save that change. Check your connection and try again.'
  }
}

// `asManager`: a manager's view. They add, invite and remove other managers at their club; owners are locked, and
// only an owner can switch money on.
export default function TeamView({ members, myClubs = [], clubs, countries, canGrantAll, defaultClub, invites, invitesOn, startAdd = false, aside, asManager = false }: {
  members: Member[]; myClubs?: Club[]; clubs: Club[]; countries: string[]; canGrantAll: boolean; defaultClub: string; invites: PendingInvite[]; /** Inviting by email is switched on (033). */ invitesOn: boolean; /** They came to add someone (a checklist): ask how straight away, on a phone. */ startAdd?: boolean; aside: React.ReactNode; asManager?: boolean
}) {
  const router = useRouter()
  const defaultScope: TeamScope = clubs.length > 0 ? { kind: 'club', venueSlug: defaultClub } : canGrantAll ? { kind: 'all' } : { kind: 'country', country: countries[0] ?? '' }

  // On a phone "+ Add someone" asks how first: email an invite, or find someone who already has an account.
  const [way, setWay] = useState<'ask' | 'invite' | null>(null)
  useEffect(() => { if (startAdd && window.matchMedia('(max-width: 1023px)').matches) setWay('ask') }, [startAdd])
  // add
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Found[]>([])
  const [searching, setSearching] = useState(false)
  const [picked, setPicked] = useState<Found | null>(null)
  const [role, setRole] = useState<Role>('staff')
  const [scope, setScope] = useState<TeamScope>(defaultScope)
  // change / remove
  const [editing, setEditing] = useState<Member | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)

  useEffect(() => {
    if (!adding || picked || query.trim().length < 2) { setResults([]); return }
    const mine = ++seq.current
    setSearching(true)
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/team/search?q=${encodeURIComponent(query.trim())}`)
        const data = await res.json().catch(() => ({}))
        if (mine === seq.current) setResults(res.ok ? data.results ?? [] : [])
      } finally {
        if (mine === seq.current) setSearching(false)
      }
    }, 250)
    return () => clearTimeout(t)
  }, [query, adding, picked])

  const closeAll = () => { setAdding(false); setEditing(null); setConfirmRemove(false); setQuery(''); setResults([]); setPicked(null); setRole('staff'); setScope(defaultScope) }

  const finish = async (body: object, done: string) => {
    setBusy(true)
    const error = await send(body)
    setBusy(false)
    if (error) { toast.error(error); return }
    toast.success(done)
    closeAll()
    router.refresh()
  }

  const openAdd = (r: Role) => { closeAll(); setRole(r); setAdding(true) }
  const cancelInvite = async (id: string) => {
    await fetch('/api/admin/team/invite/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    router.refresh()
  }
  const resendInvite = async (id: string, email: string) => {
    const res = await fetch('/api/admin/team/invite/resend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { toast.error(d.error ?? 'Could not send that again.'); return }
    toast.success(d.emailed ? `Invite sent again to ${email}` : 'We could not email them. Copy the new link from the invite box instead.')
    router.refresh()
  }
  const copyInviteLink = async (id: string) => {
    const res = await fetch('/api/admin/team/invite/resend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, email: false }) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { toast.error(d.error ?? 'Could not make a link.'); return }
    if (await copyText(d.link)) toast.success('New link copied. The link in the earlier email no longer works.')
    else window.prompt('Copy this link and send it to them (the earlier link no longer works):', d.link)
    router.refresh()
  }
  const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000))
  const expires = (iso: string) => (daysLeft(iso) === 0 ? 'expires today' : `expires in ${daysLeft(iso)} ${daysLeft(iso) === 1 ? 'day' : 'days'}`)
  const owners = members.filter(m => m.role === 'admin')
  const desk = members.filter(m => m.role === 'staff')

  const Row = ({ m }: { m: Member }) => {
    const inner = (
      <>
        <span aria-hidden className="inline-flex items-center justify-center rounded-full text-[13px] font-extrabold shrink-0"
          style={{ width: 40, height: 40, background: m.isMe ? 'var(--brand-primary)' : 'var(--bg-raised)', color: m.isMe ? 'var(--brand-primary-on)' : 'var(--text-primary)', border: m.isMe ? 'none' : '1px solid var(--border)' }}>
          {getInitials(m.name)}
        </span>
        <span className="min-w-0 text-left">
          <span className="block text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
            {m.name}{m.isMe && <span className="ml-1.5 text-[10.5px] font-semibold" style={{ color: 'var(--text-subtle)' }}>you</span>}
          </span>
          <span className="block text-[12px] mt-0.5 leading-snug lg:truncate" style={{ color: 'var(--text-muted)' }}>{m.scopeLabel}{m.role === 'staff' && <><span className="hidden lg:inline"> · </span><span className="block lg:inline">{m.seesMoney ? 'Sees the money' : 'No money'}</span></>}</span>
        </span>
        <span className="ml-auto shrink-0 text-[12px] font-extrabold px-2.5 py-1 rounded-full whitespace-nowrap"
          style={{ ...(m.role === 'admin'
            ? { background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)', border: '1px solid var(--brand-primary)' }
            : { background: 'var(--bg-raised)', color: 'var(--text-muted)', border: '1px solid var(--border)' }) }}>{ROLE_TEXT[m.role].pill}</span>
        <span aria-hidden className="text-lg" style={{ color: 'var(--text-subtle)', visibility: m.isMe || (asManager && m.role === 'admin') ? 'hidden' : 'visible' }}>›</span>
      </>
    )
    const cls = 'flex items-center gap-3 px-3.5 py-3 w-full'
    const style = { minHeight: 68, borderBottom: '1px solid var(--border)' } as const
    return m.isMe || (asManager && m.role === 'admin')
      ? <div className={cls} style={style} data-testid={asManager && m.role === 'admin' ? 'owner-locked' : undefined}>{inner}</div>
      : <button type="button" className={cls} style={style} onClick={() => { setEditing(m); setRole(m.role); setScope(m.scope); setConfirmRemove(false) }}>{inner}</button>
  }

  const tile = 'rounded-[20px] p-5 flex items-center justify-between gap-4'
  const addBtn = 'shrink-0 rounded-full px-4 py-2.5 text-[13px] font-extrabold whitespace-nowrap'
  return (
    <div className="w-full">
      {/* on a computer: the two roles first, as tiles with a count and their own add button */}
      <div className="hidden lg:grid grid-cols-[minmax(0,1fr)_380px] gap-4 mb-4">
        <div className={`${tile} text-white`} style={{ background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)' }} data-testid="role-owners">
          <div className="min-w-0">
            <div className="text-[12.5px] font-extrabold" style={{ opacity: 0.8 }}>Investors</div>
            <div className="flex items-baseline gap-2 mt-1"><span className="text-[44px] font-extrabold leading-none">{owners.length}</span><span className="text-base font-bold" style={{ color: '#ffffff', opacity: 0.9 }}>{owners.length === 1 ? 'person' : 'people'}</span></div>
            <div className="text-[13px] mt-1.5" style={{ opacity: 0.85 }}>Everything, including profit and settings</div>
          </div>
          {!asManager && <button type="button" className={addBtn} style={{ background: '#ffffff', color: '#1d3f8d' }} onClick={() => openAdd('admin')}>+ Add investor</button>}
        </div>
        <div className={tile} style={{ background: 'linear-gradient(160deg, var(--bg-raised), var(--bg-surface))', border: '1px solid var(--border)' }} data-testid="role-desk">
          <div className="min-w-0">
            <div className="text-[12.5px] font-extrabold" style={{ color: 'var(--text-muted)' }}>Managers</div>
            <div className="flex items-baseline gap-2 mt-1"><span className="text-[44px] font-extrabold leading-none" style={{ color: 'var(--text-primary)' }}>{desk.length}</span><span className="text-base font-bold" style={{ color: 'var(--text-muted)' }}>{desk.length === 1 ? 'person' : 'people'}</span></div>
            <div className="text-[13px] mt-1.5" style={{ color: 'var(--text-muted)' }}>{asManager ? 'Add the people who work the desk' : 'Runs the club and sees the takings'}</div>
          </div>
          <button type="button" className={addBtn} style={{ background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' }} onClick={() => openAdd('staff')}>+ Add manager</button>
        </div>
      </div>

      {/* On a computer both columns end level: the shorter side's last card grows to meet the other. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-4 lg:items-stretch">
      <div className="hidden lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col lg:[&>*:last-child]:flex-1">{aside}</div>
      <div className="lg:col-start-1 lg:row-start-1 min-w-0 lg:flex lg:flex-col">

      {/* computer: everyone in one card */}
      <div className="hidden lg:flex lg:flex-col lg:flex-1 rounded-[20px] overflow-hidden" style={card} data-testid="team-everyone">
        <div className="text-[12.5px] font-extrabold px-5 pt-5 pb-1" style={sectionLabel}>Everyone on your team</div>
        {[...owners, ...desk].map(m => <Row key={m.id} m={m} />)}
        {desk.length === 0 && <div className="px-5 py-4 text-sm" style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border)' }}>No managers yet. They run the club and see the takings.</div>}
        {invites.map(i => (
          <div key={i.id} className="flex items-center gap-3 px-3.5 py-3" style={{ minHeight: 68, borderBottom: '1px solid var(--border)' }} data-testid="team-invite-row">
            <span aria-hidden className="inline-flex items-center justify-center rounded-full text-[13px] font-extrabold shrink-0" style={{ width: 40, height: 40, border: '1.5px solid var(--border)', color: 'var(--text-subtle)' }}>{getInitials(i.email)}</span>
            <span className="min-w-0 text-left">
              <span className="block text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>{i.email}</span>
              <span className="block text-[11.5px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>{ROLE_TEXT[i.role].title} · {i.scopeLabel} · {expires(i.expiresAt)}</span>
            </span>
            <span className="ml-auto shrink-0 text-[12px] font-extrabold px-2.5 py-1 rounded-full whitespace-nowrap" style={{ background: 'var(--brand-yellow-muted)', color: 'var(--text-primary)' }}>Invite sent</span>
            <button type="button" onClick={() => copyInviteLink(i.id)} className="shrink-0 text-xs font-bold px-1" style={{ color: 'var(--brand-primary-text)' }} data-testid="copy-invite-link">Copy link</button>
            <button type="button" onClick={() => resendInvite(i.id, i.email)} className="shrink-0 text-xs font-bold px-1" style={{ color: 'var(--brand-primary-text)' }} data-testid="resend-invite">Resend</button>
            <button type="button" onClick={() => cancelInvite(i.id)} className="shrink-0 text-xs font-semibold px-1" style={{ color: 'var(--text-muted)' }} data-testid="cancel-invite-row">Cancel</button>
          </div>
        ))}
        <p className="text-xs px-5 py-3.5 leading-relaxed mt-auto" style={{ color: 'var(--text-subtle)' }}>{asManager ? 'Already have a PadelTech account? Use Add manager and search by name. No account yet? Send an invite by email.' : 'Already have a PadelTech account? Use Add investor or Add manager and search by name. No account yet? Send an invite by email.'}</p>
      </div>

      {/* A phone: the people first, then one way in to add someone. */}
      <div className="lg:hidden" data-testid="team-phone">
        {([['Investors', owners, 'Only investors can see the other investors.'], ['Managers', desk, 'No managers yet. They run the club and see the takings.']] as const).map(([title, list, none], n) => (
          <div key={title} className={n ? 'mt-6' : ''}>
            <div className="text-[13px] font-extrabold mb-2 px-0.5" style={sectionLabel}>{title}</div>
            <div className="rounded-[20px] overflow-hidden [&>*:last-child]:!border-b-0" style={card}>{list.length > 0 ? list.map(m => <Row key={m.id} m={m} />) : <div className="px-3.5 py-4 text-sm" style={{ color: 'var(--text-muted)' }}>{none}</div>}</div>
          </div>
        ))}

        {invites.length > 0 && (
          <div className="mt-6">
            <div className="text-[13px] font-extrabold mb-2 px-0.5" style={sectionLabel}>Invited, not joined yet</div>
            <div className="rounded-[20px] overflow-hidden" style={card}>
              {invites.map((i, n) => (
                <div key={i.id} className="px-3.5 pt-3 pb-1" style={n ? { borderTop: '1px solid var(--border)' } : undefined} data-testid="pending-invite">
                  <div className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>{i.email}</div>
                  <div className="text-[12px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{ROLE_TEXT[i.role].title} · {i.scopeLabel} · {expires(i.expiresAt)}</div>
                  <div className="flex gap-5 -ml-1">
                    {([['Copy link', () => copyInviteLink(i.id), 'copy-invite-link-phone'], ['Resend', () => resendInvite(i.id, i.email), 'resend-invite-phone'], ['Cancel', () => cancelInvite(i.id), 'cancel-invite']] as const).map(([t, go, id]) => (
                      <button key={id} type="button" onClick={go} data-testid={id} className="px-1 text-[13px] font-extrabold" style={{ minHeight: 44, color: id === 'cancel-invite' ? 'var(--text-muted)' : 'var(--brand-primary-text)' }}>{t}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="text-[12.5px] mt-3 px-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>Investors see everything, including profit and settings. Managers run the club and see the takings, never the profit.</p>
        <button type="button" onClick={() => { closeAll(); setWay('ask') }} className="btn-main btn-main-lime mt-5" style={{ borderRadius: 16 }} data-testid="team-add-someone">{asManager ? '+ Add a manager' : '+ Add someone'}</button>
      </div>
      </div>
      </div>

      {way === 'ask' && (
        <Sheet title={asManager ? 'Add a manager' : 'Add someone'} onClose={() => setWay(null)} testId="team-way">
          <div className="rounded-[20px] overflow-hidden mt-4" style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }}>
            {([['mail', 'Email them an invite', 'New to PadelTech. They set a password and go straight in', () => setWay('invite'), 'way-invite'], ['search', 'Find them by name', 'They already have a PadelTech account', () => { setWay(null); openAdd('staff') }, 'way-find']] as const).map(([icon, title, sub, go, id], n) => (
              <button key={id} type="button" onClick={go} data-testid={id} className="w-full flex items-center gap-3 px-3.5 py-3 text-left" style={{ minHeight: 70, borderTop: n ? '1px solid var(--border)' : undefined }}>
                <span aria-hidden className="shrink-0 grid place-items-center rounded-[13px] text-[21px]" style={{ width: 42, height: 42, background: 'var(--bg-raised)', color: 'var(--text-primary)' }}><Glyph name={icon} /></span>
                <span className="min-w-0 flex-1"><span className="block text-[15.5px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>{title}</span><span className="block text-[12.5px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{sub}</span></span>
                <span aria-hidden className="text-lg" style={{ color: 'var(--text-subtle)' }}>›</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {way === 'invite' && <InviteTeam clubs={clubs} canGrantAll={canGrantAll} defaultClub={defaultClub} ready={invitesOn} asManager={asManager} onClose={() => setWay(null)} />}

      {adding && (
        <Sheet title="Add a team member" sub="They need a PadelTech account first." onClose={closeAll} testId="team-add" busy={busy}
          action={picked ? (busy ? 'Adding…' : `Add ${picked.name.split(' ')[0]} as ${ROLE_TEXT[role].title}`) : undefined}
          onAction={() => { if (picked) finish({ action: 'add', userId: picked.id, role, scope }, `${picked.name} added as ${ROLE_TEXT[role].title}`) }}>
          {!picked ? (
            <>
              <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Name or email" aria-label="Find a person"
                className="w-full rounded-[16px] px-4 mt-4 text-[14.5px]" style={{ minHeight: 50, background: 'var(--bg-base)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
              {results.length > 0 && <div className="mt-3 rounded-[18px] px-3.5" style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }}>
                {results.map((r, k) => {
                  const onTeam = r.role === 'admin' || r.role === 'staff'
                  return (
                    <button key={r.id} type="button" {...whyNot(onTeam && 'Already on your team', () => setPicked(r))} data-testid="team-found"
                      className="flex items-center gap-3 py-2.5 w-full text-left aria-disabled:!opacity-60" style={{ minHeight: 60, borderTop: k ? '1px solid var(--border)' : 'none' }}>
                      <Avatar name={r.name} size={36} />
                      <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{r.name}</span><span className="block text-[12px] truncate" style={{ color: 'var(--text-muted)' }}>{r.email}</span></span>
                      <span className="shrink-0 rounded-full px-3.5 py-2 text-[12px] font-extrabold whitespace-nowrap" style={onTeam ? { color: 'var(--text-muted)', border: '1px solid var(--border)' } : { background: '#d4f53c', color: '#17240a' }}>{onTeam ? (r.isMe ? 'You' : 'On the team') : 'Add'}</span>
                    </button>
                  )
                })}
              </div>}
              {query.trim().length >= 2 && !searching && results.length === 0 && (
                <p className="text-xs mt-3 px-1" style={{ color: 'var(--text-muted)' }}>No one found. They need to sign up to PadelTech first, and their home club needs to be one you cover.</p>
              )}
            </>
          ) : (
            <div className="flex items-center gap-3 mt-4 rounded-[14px] px-3 py-2" style={{ background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)', minHeight: 60 }}>
              <span aria-hidden className="inline-flex items-center justify-center rounded-full text-xs font-extrabold shrink-0" style={{ width: 36, height: 36, background: 'var(--brand-primary)', color: 'var(--brand-primary-on)' }}>{getInitials(picked.name)}</span>
              <span className="min-w-0"><span className="block text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>{picked.name}</span><span className="block text-[11.5px] truncate" style={{ color: 'var(--text-muted)' }}>{picked.email}</span></span>
              <button type="button" onClick={() => setPicked(null)} className="ml-auto text-xs font-bold px-2" style={{ minHeight: 40, color: 'var(--link-change)' }}>Change</button>
            </div>
          )}
          {picked && (
            <>
              {!asManager && <><SheetLabel>Their role</SheetLabel><RolePicker role={role} setRole={setRole} />
              <SheetLabel>Which clubs</SheetLabel><ScopePicker scope={scope} setScope={setScope} clubs={clubs} countries={countries} canGrantAll={canGrantAll} /></>}
            </>
          )}
        </Sheet>
      )}

      {editing && (
        <Sheet title={editing.name} sub={editing.email} onClose={closeAll} testId="team-edit" busy={busy}
          action={asManager || (myClubs.length > 1 && editing.role === 'staff' && role === 'staff') ? undefined : busy ? 'Saving…' : 'Save'} cancelText={asManager || (myClubs.length > 1 && editing.role === 'staff' && role === 'staff') ? 'Done' : 'Cancel'}
          onAction={() => finish({ action: 'update', userId: editing.id, role, scope }, 'Saved')}>
          {asManager ? (
            <p className="text-[13px] mt-3" style={{ color: 'var(--text-muted)' }}>Manager · {editing.scopeLabel}{editing.seesMoney ? ' · Sees the money' : ' · No money'}. Only the investor can change who sees money.</p>
          ) : <>
          <SheetLabel>Role</SheetLabel><RolePicker role={role} setRole={setRole} />
          {myClubs.length > 1 && editing.role === 'staff' && role === 'staff'
            ? <ManagerClubs userId={editing.id} name={editing.name.split(' ')[0]} clubs={myClubs} initial={editing.clubs ?? []} onSaved={() => router.refresh()} />
            : <><SheetLabel>Which clubs</SheetLabel><ScopePicker scope={scope} setScope={setScope} clubs={clubs} countries={countries} canGrantAll={canGrantAll} /></>}
          {editing.role === 'staff' && role === 'staff' && (
            <MoneySwitch userId={editing.id} name={editing.name.split(' ')[0]} initial={!!editing.seesMoney} onChanged={on => { setEditing({ ...editing, seesMoney: on }); router.refresh() }} />
          )}
          </>}
          {!confirmRemove ? (
            <button type="button" onClick={() => setConfirmRemove(true)} className="flex items-center justify-center w-full mt-3 text-[13.5px] font-extrabold" style={{ minHeight: 44, color: 'var(--brand-crimson)' }}>Remove from team</button>
          ) : (
            <div className="rounded-2xl mt-2.5 p-3.5" style={{ background: 'var(--brand-crimson-muted)', border: '1px solid var(--brand-crimson)' }}>
              <p className="text-[13px]" style={{ color: 'var(--text-primary)' }}>Remove {editing.name.split(' ')[0]} from the team? They become a regular player. Their bookings and history stay.</p>
              <div className="flex gap-2 mt-3">
                <button type="button" onClick={() => setConfirmRemove(false)} className="flex-1 rounded-xl text-sm font-bold" style={{ minHeight: 46, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>Keep</button>
                <button type="button" disabled={busy} onClick={() => finish({ action: 'remove', userId: editing.id }, `${editing.name.split(' ')[0]} removed from the team`)}
                  className="flex-1 rounded-xl text-sm font-extrabold disabled:opacity-60" style={{ minHeight: 46, background: 'var(--brand-crimson)', color: 'var(--brand-primary-on)' }}>{busy ? 'Removing…' : 'Remove'}</button>
              </div>
            </div>
          )}
        </Sheet>
      )}
    </div>
  )
}
