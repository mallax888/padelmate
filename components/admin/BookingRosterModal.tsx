'use client'

import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import Avatar from '@/components/ui/Avatar'
import PopUp, { SheetHead } from '@/components/ui/Sheet'
import { StatusDot, type DotKind } from '@/components/ui/Icons'
import { useSlowNote } from '@/lib/slow-note'

type RosterPlayer = {
  id: string
  playerId: string | null
  rowId: string | null
  name: string
  role: 'organizer' | 'invited' | 'joined' | 'sharing'
  replacedName: string | null
  paymentStatus?: string
  amount?: number
  joinStatus?: string | null
}

type NoShow = { available: boolean; at: string | null; started: boolean }
type RosterResponse =
  | { type: 'split'; players: RosterPlayer[]; priceNzd?: number; paidTotal?: number; noShow?: NoShow }
  | { type: 'open_play'; players: RosterPlayer[]; priceNzd?: number; noShow?: NoShow }

const STATUS: Record<string, { label: string; dot: DotKind }> = {
  paid: { label: 'Paid', dot: 'paid' },
  pending: { label: 'To pay', dot: 'owe' },
  accepted: { label: 'In', dot: 'paid' },
}
const ASKED = { label: 'Asked to join', dot: 'none' as DotKind } // an Open play request the organiser hasn't answered
const ROLE: Record<string, string> = { organizer: 'Organiser', joined: 'Joined', invited: 'Sharing the cost', sharing: 'Sharing the cost' }

export default function BookingRosterModal({
  bookingId,
  title,
  subtitle,
  currency,
  onClose,
  onMove,
  onCancel,
  inline = false,
  everywhere = false,
}: {
  onMove?: () => void // left out for a game that is over
  onCancel?: () => void // asks first, then gives the money back
  bookingId: string
  title: string
  subtitle: string
  currency: CurrencyCode
  onClose: () => void
  // Rendered in the page's own flow, beside the board, rather than as an
  // overlay on top of it. No backdrop and no fixed positioning, so the
  // dashboard can make room for it instead of being covered by it.
  inline?: boolean
  /** The pop-up on a computer too, for a page with nowhere to dock it. */ everywhere?: boolean
}) {
  const [data, setData] = useState<RosterResponse | null>(null)
  const [noShowBusy, setNoShowBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [replacingRowId, setReplacingRowId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<{ id: string; full_name: string | null; nickname: string | null }[]>([])
  const [searching, setSearching] = useState(false)
  const [saving, setSaving] = useState(false)

  const setNoShow = async (value: boolean) => {
    setNoShowBusy(true)
    try {
      const res = await fetch('/api/admin/booking-no-show', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId, noShow: value }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) toast.error(d.error ?? 'Could not save.')
      else { toast.success(value ? 'Marked as a no-show' : 'No-show mark removed'); await load() }
    } catch { toast.error('Could not save. Check your connection and try again.') }
    setNoShowBusy(false)
  }

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/booking-roster?bookingId=${bookingId}`)
      const json = await res.json()
      if (json.error) setError(json.error)
      else { setData(json); setError(null) }
    } catch {
      setError('Could not load roster')
    }
  }, [bookingId])

  useEffect(() => { load() }, [load])
  // As a pop-up it comes up once, with its players in it. (Beside the Board its place is already there.)
  const waiting = !inline && !data && !error
  useSlowNote(waiting && (everywhere || !window.matchMedia('(min-width: 768px)').matches), 'Opening the booking…')

  // Searches every member rather than the admin page's own list. That list is
  // loaded with .eq('role', 'member') and narrowed by the staff member's venue
  // or country scope, so a profile whose role was never set to exactly
  // 'member' could not be found here at all -- typing a letter turned up one
  // name when it should have turned up a dozen. The seat is being handed to a
  // person, not to a role, so this asks the same endpoint the booking flow's
  // split picker uses.
  useEffect(() => {
    const term = search.trim()
    if (term.length < 2) { setResults([]); return }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        const res = await fetch(`/api/players/search?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        const body = await res.json()
        setResults(body.players ?? [])
      } catch (err) {
        if ((err as Error).name !== 'AbortError') setResults([])
      } finally {
        setSearching(false)
      }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [search])

  const replacePlayer = async (rowId: string, newPlayerId: string) => {
    if (!data) return
    setSaving(true)
    const res = await fetch('/api/admin/replace-player', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: data.type === 'split' ? 'split' : 'open_match', rowId, newPlayerId }),
    })
    const json = await res.json()
    setSaving(false)
    if (!res.ok) {
      toast.error(json.error ?? 'Could not replace that player')
      return
    }
    toast.success('Seat transferred')
    setReplacingRowId(null)
    setSearch('')
    load()
  }

  // Anyone already on this booking is excluded: giving them a second seat
  // would list them twice and double-count them in the collected total.
  const alreadyOnBooking = new Set((data?.players ?? []).map(p => p.playerId).filter(Boolean) as string[])
  const memberMatches = results.filter(m => !alreadyOnBooking.has(m.id))
  if (waiting) return null

  return (
    // Beside the board on a wide screen; on a phone, the app's usual pop-up from the bottom.
    <Shell inline={inline} everywhere={everywhere} onClose={onClose} onMove={onMove} onCancel={onCancel} title={title} sub={subtitle}>
        <div className={`rounded-[18px] ${inline ? 'px-3 mt-3 !shrink min-h-[64px] overflow-y-auto' : 'px-3.5 mt-4'}`} style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }} data-testid="roster-list">
          {error ? (
            <div className="px-3 py-6 text-sm text-center" style={{ color: 'var(--text-subtle)' }}>{error}</div>
          ) : !data ? (
            <div className="px-3 py-6 text-sm text-center" style={{ color: 'var(--text-subtle)' }}>Loading…</div>
          ) : (
            data.players.map((p, k) => {
              const badge = p.paymentStatus ? STATUS[p.paymentStatus] : p.joinStatus === 'pending' ? ASKED : STATUS[p.joinStatus ?? 'accepted']
              const isReplacing = replacingRowId !== null && replacingRowId === p.rowId
              return (
                <div key={p.rowId ?? p.id}>
                  <div className={`flex items-center ${inline ? 'gap-2.5 py-2' : 'gap-3 py-2.5'}`} style={{ borderTop: k ? '1px solid var(--border)' : 'none', minHeight: inline ? 52 : 58 }}>
                    <Avatar name={p.playerId ? p.name : '+'} size={inline ? 32 : 36} />
                    <div className="flex-1 min-w-0">
                      <div className="text-[14.5px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{inline ? p.name.replace(/, not joined yet$/, '') : p.name}</div>
                      {/* Beside the board there is less room: two lines each, so four players fit without the panel outgrowing the board. */}
                      {inline ? (
                        <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                          {badge && <span className="shrink-0"><StatusDot kind={badge.dot} text={badge.label} /></span>}
                          {(p.role === 'organizer' || p.replacedName) && <span className="text-[12px] truncate" style={{ color: 'var(--text-muted)' }}>{p.replacedName ? `took ${p.replacedName}'s seat` : ROLE[p.role]}</span>}
                        </div>
                      ) : <div className="text-[12px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {p.playerId || p.role === 'organizer' ? ROLE[p.role] : 'Spot held'}{p.replacedName ? ` · took ${p.replacedName}'s seat` : ''}
                      </div>}
                    </div>
                    {badge && !inline && <StatusDot kind={badge.dot} text={badge.label} />}
                    {p.rowId && (
                      <button type="button" onClick={() => { setReplacingRowId(isReplacing ? null : p.rowId); setSearch('') }} aria-expanded={isReplacing} aria-label={`Swap ${p.name} for someone else`} data-testid="roster-swap"
                        className="shrink-0 rounded-full px-3 text-[12px] font-extrabold" style={{ minHeight: 36, border: '1px solid var(--border)', background: isReplacing ? 'var(--bg-raised)' : 'transparent', color: 'var(--text-primary)' }}>{isReplacing ? 'Close' : 'Swap'}</button>
                    )}
                  </div>

                  {isReplacing && (
                    <div className="mb-3 p-3 rounded-[14px]" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}>
                      <div className="text-xs mb-2" style={{ color: 'var(--text-muted)' }}>Who&apos;s taking {p.name}&apos;s place?</div>
                      <input
                        autoFocus
                        className="input text-sm w-full"
                        placeholder="Search members…"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                      />
                      {memberMatches.map(m => (
                        <button key={m.id} disabled={saving}
                          onClick={() => replacePlayer(p.rowId!, m.id)}
                          className="w-full flex items-center gap-2 px-2 py-2 mt-1.5 rounded-lg text-left transition-colors"
                          style={{ background: 'transparent', color: 'var(--text-primary)' }}
                          onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-surface)')}
                          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                          <div className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                            style={{ background: 'var(--brand-primary)', color: 'var(--brand-primary-on)' }}>
                            {(((m as any).nickname ?? m.full_name ?? '—') as string).slice(0, 1).toUpperCase()}
                          </div>
                          <span className="text-xs truncate">{(m as any).nickname ?? m.full_name ?? '—'}</span>
                        </button>
                      ))}
                      {search.trim().length === 1 && (
                        <div className="text-xs mt-2" style={{ color: 'var(--text-subtle)' }}>Keep typing…</div>
                      )}
                      {search.trim().length >= 2 && memberMatches.length === 0 && (
                        <div className="text-xs mt-2" style={{ color: 'var(--text-subtle)' }}>
                          {searching ? 'Searching…' : 'No members match that name.'}
                        </div>
                      )}
                      <div className="text-[11px] mt-2 leading-relaxed" style={{ color: 'var(--text-subtle)' }}>
                        The seat keeps its payment as-is — no refund is issued and the replacement isn&apos;t charged again.
                      </div>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        {data?.noShow?.available && data.noShow.started && (
          <div className="flex items-center justify-between gap-3 px-1 pt-4" data-testid="no-show-row">
            {data.noShow.at ? (
              <>
                <span className="text-xs font-semibold" style={{ color: 'var(--brand-crimson)' }}>Didn&apos;t turn up. The payment was kept.</span>
                <button type="button" disabled={noShowBusy} onClick={() => void setNoShow(false)} className="text-xs font-bold shrink-0" style={{ color: 'var(--brand-primary-text)' }} data-testid="no-show-undo">Undo</button>
              </>
            ) : (
              <>
                <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>Nobody came?</span>
                <button type="button" disabled={noShowBusy} onClick={() => void setNoShow(true)} className="text-xs font-bold rounded-full px-3.5 py-2 shrink-0 disabled:opacity-60"
                  style={{ border: '1px solid var(--border)', color: 'var(--text-muted)' }} data-testid="no-show-mark">Didn&apos;t turn up</button>
              </>
            )}
          </div>
        )}

        {data && data.type === 'split' && data.priceNzd != null && data.paidTotal != null && (
          <div className={`flex items-center justify-between px-1 ${inline ? 'pt-3' : 'pt-4'}`}>
            <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>Total collected</span>
            <span className="text-sm font-bold" style={{ color: data.paidTotal >= data.priceNzd ? 'var(--brand-primary-text)' : '#F59E0B' }}>
              {formatPrice(data.paidTotal, currency)} of {formatPrice(data.priceNzd, currency)}
            </span>
          </div>
        )}
        {onCancel && !inline && <button type="button" onClick={onCancel} data-testid="roster-cancel" className="w-full mt-4 rounded-[14px] text-[14px] font-extrabold" style={{ minHeight: 44, border: '1px solid var(--border)', color: 'var(--brand-crimson)' }}>Cancel this booking</button>}
    </Shell>
  )
}

// Docked beside the board it is a card in the page, with its own heading; otherwise the app's pop-up.
function Shell({ inline, everywhere, onClose, onMove, onCancel, title, sub, children }: { inline: boolean; everywhere: boolean; onClose: () => void; onMove?: () => void; onCancel?: () => void; title: string; sub: string; children: React.ReactNode }) {
  if (!inline) return <PopUp title={title} sub={sub} onClose={onClose} cancelText="Done" action={onMove ? 'Move this game' : undefined} onAction={onMove} phoneOnly={!everywhere} testId="booking-details">{children}</PopUp>
  return (
    // Never taller than the board beside it: the players scroll inside it if they have to, and the buttons stay put.
    <div className="rounded-[22px] w-full p-4 max-h-full flex flex-col [&>*]:shrink-0" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }} data-testid="booking-details">
      <SheetHead title={title} sub={sub} onClose={onClose} />
      {children}
      {(onCancel || onMove) && (
        <div className={`grid gap-2 mt-3 ${onCancel && onMove ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {onCancel && <button type="button" onClick={onCancel} data-testid="roster-cancel" aria-label="Cancel this booking" className="w-full rounded-[14px] text-[14px] font-extrabold" style={{ minHeight: 46, border: '1.5px solid var(--brand-crimson)', color: 'var(--brand-crimson)' }}>{onMove ? 'Cancel' : 'Cancel this booking'}</button>}
          {onMove && <button type="button" onClick={onMove} data-testid="move-this" aria-label="Move this game" className="btn-main btn-main-lime" style={{ borderRadius: 14, minHeight: 46, fontSize: 14, padding: '0 8px' }}>{onCancel ? 'Move' : 'Move this game'}</button>}
        </div>
      )}
    </div>
  )
}
