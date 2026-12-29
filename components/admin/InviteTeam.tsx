'use client'
import { useState } from 'react'
import Glyph from '@/components/ui/Glyph'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { copyText } from '@/lib/copy-text'
import ClubPicker from '@/components/ui/ClubPicker'
import { SheetLabel } from '@/components/ui/Sheet'

export type PendingInvite = { id: string; email: string; role: 'admin' | 'staff'; scopeLabel: string; expiresAt: string }
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const PICKED = { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)', border: '1px solid transparent' } as const
const PLAIN = { background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border)' } as const

// Invite a new team member by email. The invite link is the only way to get a club account.
export default function InviteTeam({ clubs, canGrantAll, defaultClub, invites, ready, asManager = false }: {
  clubs: { slug: string; name: string }[]; canGrantAll: boolean; defaultClub: string; invites: PendingInvite[]; ready: boolean; asManager?: boolean
}) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'staff' | 'admin'>('staff')
  const [club, setClub] = useState(defaultClub || clubs[0]?.slug || '')
  const [allClubs, setAllClubs] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<{ email: string; emailed: boolean; link: string } | null>(null)

  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setSent(null)
    const scope = allClubs ? { kind: 'all' } : { kind: 'club', venueSlug: club }
    try {
      const res = await fetch('/api/admin/team/invite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, role, scope }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) setError(d.error ?? 'Could not send that invite.')
      else { setSent({ email, emailed: !!d.emailed, link: d.link }); setEmail(''); router.refresh() }
    } catch { setError('Could not send that invite. Check your connection.') } finally { setBusy(false) }
  }
  async function cancel(id: string) {
    await fetch('/api/admin/team/invite/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    router.refresh()
  }

  async function copyLink(id: string) {
    const res = await fetch('/api/admin/team/invite/resend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, email: false }) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { toast.error(d.error ?? 'Could not make a link.'); return }
    if (await copyText(d.link)) toast.success('New link copied. The link in the earlier email no longer works.')
    else window.prompt('Copy this link and send it to them (the earlier link no longer works):', d.link)
    router.refresh()
  }
  async function resend(id: string, to: string) {
    const res = await fetch('/api/admin/team/invite/resend', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { toast.error(d.error ?? 'Could not send that again.'); return }
    toast.success(d.emailed ? `Invite sent again to ${to}` : 'We could not email them. Send them the new link yourself.')
    router.refresh()
  }

  return (
    <section className="rounded-2xl p-5 mb-5 lg:mb-0" style={card} data-testid="invite-team">
      <h2 className="text-[17px] font-black" style={{ color: 'var(--text-primary)', border: 0, padding: 0 }}>{asManager ? 'Invite a manager' : 'Invite a team member'}</h2>
      <p className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>No account yet? They get an email, set a password and go straight to the club dashboard. No player sign-up.</p>
      {!ready ? (
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Inviting by email isn&apos;t switched on yet: the database change 033 has not been run.</p>
      ) : (
        <form onSubmit={send} className="flex flex-col">
          <SheetLabel>Their email</SheetLabel>
          <input id="invite-email" type="email" className="input" value={email} onChange={e => setEmail(e.target.value)} required placeholder="name@yourclub.com" />
          {!asManager && <><SheetLabel>Invite as</SheetLabel>
          {/* Two equal choices, each saying what it allows, instead of a squashed switch. */}
          <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Invite as">
            {([['staff', 'Manager', 'Runs the club and sees the money. You can turn that off.'], ['admin', 'Investor', 'Everything, with profit and settings too.']] as const).map(([v, l, sub]) => (
              <button key={v} type="button" aria-pressed={role === v} data-testid={`invite-role-${v}`} onClick={() => setRole(v)}
                className="rounded-[16px] px-3.5 py-3 text-left flex flex-col justify-start" style={role === v ? PICKED : PLAIN}>
                <span className="block text-[14.5px] font-black">{l}</span>
                <span className="block text-[12px] mt-0.5 leading-snug" style={{ opacity: role === v ? 0.85 : 0.7 }}>{sub}</span>
              </button>
            ))}
          </div></>}
          {!(asManager && clubs.length <= 1) && <SheetLabel>Their club</SheetLabel>}
          {canGrantAll && (
            <div className="flex gap-2 mb-2.5">
              {([[false, 'One club'], [true, 'All clubs']] as const).map(([v, l]) => (
                <button key={l} type="button" aria-pressed={allClubs === v} onClick={() => setAllClubs(v)} data-testid={`invite-scope-${v ? 'all' : 'one'}`}
                  className="rounded-full px-4 min-h-[40px] text-[13.5px] font-extrabold" style={allClubs === v ? PICKED : PLAIN}>{l}</button>
              ))}
            </div>
          )}
          {!allClubs && clubs.length > (asManager ? 1 : 0) && <ClubPicker choices={clubs} current={club} onPick={setClub} className="mb-0" testId="invite-club" />}
          {asManager && <p className="text-[12.5px] mt-3" style={{ color: 'var(--text-muted)' }} data-testid="invite-money-note"><Glyph name="lock" /> New managers see the club&apos;s takings, never its profit. Only the investor can turn that off.</p>}
          <button type="submit" disabled={busy || (!allClubs && !club)} className="btn-main btn-main-lime mt-5 disabled:opacity-50" style={{ borderRadius: 16 }} data-testid="invite-send">{busy ? 'Sending…' : 'Send invite'}</button>
        </form>
      )}
      {error && <p role="alert" className="text-sm mt-3" style={{ color: 'var(--brand-crimson)' }} data-testid="invite-error">{error}</p>}
      {sent && (
        <div className="mt-3 text-sm rounded-xl p-3" style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)' }} data-testid="invite-sent">
          {sent.emailed ? <>Invite emailed to <b>{sent.email}</b>.</> : <>We could not send the email to <b>{sent.email}</b>. Send them this link yourself (it works once):<div className="mt-2 break-all text-xs select-all" style={{ color: 'var(--brand-primary-text)' }} data-testid="invite-link">{sent.link}</div></>}
        </div>
      )}
      {invites.length > 0 && (
        <div className="mt-4 lg:hidden" style={{ borderTop: '1px solid var(--border)' }}>
          {invites.map(i => (
            <div key={i.id} className="flex items-center justify-between gap-3 py-2.5" style={{ borderBottom: '1px solid var(--border)' }} data-testid="pending-invite">
              <div className="min-w-0"><div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{i.email}</div><div className="text-xs" style={{ color: 'var(--text-muted)' }}>{i.role === 'admin' ? 'Investor' : 'Manager'} · {i.scopeLabel}</div></div>
              <div className="flex items-center gap-2 shrink-0"><span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ background: 'rgba(255,212,0,.15)', color: 'var(--busy-amber)' }}>Invite sent</span>
                <button type="button" onClick={() => copyLink(i.id)} className="text-xs font-bold" style={{ color: 'var(--brand-primary-text)' }} data-testid="copy-invite-link-phone">Copy link</button>
                <button type="button" onClick={() => resend(i.id, i.email)} className="text-xs font-bold" style={{ color: 'var(--brand-primary-text)' }} data-testid="resend-invite-phone">Resend</button>
                <button type="button" onClick={() => cancel(i.id)} className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }} data-testid="cancel-invite">Cancel</button></div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
