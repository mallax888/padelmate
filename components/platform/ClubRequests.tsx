'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

export type ClubRequest = {
  id: string; clubName: string; country: string; city: string; address: string | null; courts: number | null; phone: string | null
  contactName: string; email: string; status: 'pending' | 'approved' | 'declined'; venueSlug: string | null; createdAt: string; suggestedSlug: string
  existing?: boolean; copyFrom?: string | null // "Add another club" from an investor already on PadelTech (072)
}
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const

export default function ClubRequests({ requests, venues }: { requests: ClubRequest[]; venues: { slug: string; name: string }[] }) {
  const router = useRouter()
  const waiting = requests.filter(r => r.status === 'pending')
  const decided = requests.filter(r => r.status !== 'pending')
  return (
    <div data-testid="club-requests">
      <div className="flex items-center gap-2 mb-2.5 ml-0.5">
        <span className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>Club sign-up requests</span>
        {waiting.length > 0 && <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full" style={{ background: 'rgba(245,158,11,.18)', color: 'var(--busy-amber)' }} data-testid="waiting-count">{waiting.length} waiting</span>}
      </div>
      {waiting.length === 0 && <p className="text-sm rounded-[20px] px-5 py-4" style={{ ...card, color: 'var(--text-muted)' }} data-testid="none-waiting">No requests waiting. Clubs ask to join from the Start your club page.</p>}
      <div className="space-y-3">{waiting.map(r => <Row key={r.id} r={r} venues={venues} onDone={() => router.refresh()} />)}</div>
      {decided.length > 0 && (
        <>
          <div className="text-[11.5px] font-extrabold uppercase mt-5 mb-2.5 ml-0.5" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>Decided</div>
          <div className="rounded-[20px] overflow-hidden" style={card}>
            {decided.map(r => (
              <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm" style={{ borderBottom: '1px solid var(--border)' }} data-testid="decided-row">
                <div className="min-w-0"><div className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>{r.clubName}</div><div className="text-xs" style={{ color: 'var(--text-muted)' }}>{r.contactName} · {r.email}</div></div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ background: r.status === 'approved' ? 'rgba(52,211,153,.16)' : 'var(--bg-raised)', color: r.status === 'approved' ? '#34D399' : 'var(--text-muted)' }}>{r.status === 'approved' ? 'Approved' : 'Declined'}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function Row({ r, venues, onDone }: { r: ClubRequest; venues: { slug: string; name: string }[]; onDone: () => void }) {
  const [slug, setSlug] = useState(r.suggestedSlug)
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  async function act(action: 'approve' | 'decline') {
    setBusy(action); setError(null)
    try {
      const res = await fetch('/api/platform/club-requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, action, venueSlug: slug }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) setError(d.error ?? 'Something went wrong.')
      else if (action === 'approve' && !d.emailed) setLink(d.link)
      else onDone()
    } catch { setError('Something went wrong. Check your connection.') } finally { setBusy(null) }
  }
  return (
    <div className="rounded-[20px] p-5" style={card} data-testid="request-row">
      <div className="text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>{r.clubName}</div>
      <div className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{r.city}, {r.country}</div>
      {r.existing && <div className="text-[12px] font-extrabold mt-1" data-testid="request-existing" style={{ color: 'var(--label-blue)' }}>Existing investor adding another club{r.copyFrom ? ` · copy ${r.copyFrom}'s set-up` : ''}. Approving adds it to their account, no invite needed.</div>}
      <div className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>{r.contactName} · {r.email}{r.phone ? ` · ${r.phone}` : ''}{r.courts ? ` · ${r.courts} courts` : ''} · asked {new Date(r.createdAt).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</div>
      {r.address && <div className="text-xs mt-0.5" style={{ color: 'var(--text-subtle)' }}>{r.address}</div>}
      {link ? (
        <div className="mt-3 text-sm rounded-xl p-3" style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)' }} data-testid="approve-link">
          Approved. We could not send the email, so send {r.email} this link (it works once):
          <div className="mt-2 break-all text-xs select-all" style={{ color: 'var(--brand-primary-text)' }}>{link}</div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-2.5">
          <label className="sr-only" htmlFor={`club-${r.id}`}>Which club is this</label>
          <select id={`club-${r.id}`} className="input w-full" value={slug} onChange={e => setSlug(e.target.value)} data-testid="pick-club">
            <option value="">Which club is this?</option>
            <option value="new">New club: {r.clubName} ({r.city})</option>
            <optgroup label="Already on PadelTech">
              {venues.map(v => <option key={v.slug} value={v.slug}>{v.name}</option>)}
            </optgroup>
          </select>
          <button type="button" disabled={busy !== null || !slug} onClick={() => act('approve')} className="btn-main btn-main-lime disabled:opacity-50" style={{ borderRadius: 16 }} data-testid="approve">{busy === 'approve' ? 'Approving…' : 'Approve: list as coming soon →'}</button>
          <p className="text-[12px] leading-snug" style={{ color: 'var(--text-muted)' }}>{slug === 'new' ? <>Adds <b>{r.clubName}</b> in {r.city} to PadelTech{r.courts ? ` with ${r.courts} courts` : ''}. </> : null}Approving emails their investor a team invite and lists the club as coming soon. Players can find it and ask to hear when it opens; the investor opens it once their hours, courts and prices are in.</p>
          <button type="button" disabled={busy !== null} onClick={() => act('decline')} className="self-start text-[13px] font-extrabold px-1 disabled:opacity-50" style={{ color: 'var(--text-muted)' }} data-testid="decline">Decline</button>
        </div>
      )}
      {error && <p role="alert" className="text-xs mt-2" style={{ color: 'var(--brand-crimson)' }} data-testid="request-action-error">{error}</p>}
    </div>
  )
}
