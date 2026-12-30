'use client'
// "Keep it going": inside a weekly booking from the day after the run's first game, four more at the same time and court. The
// pop-up shows the four dates and what each costs, says which are taken, and takes no money.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import { fmtClock } from '@/lib/clock'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { durationLabel } from '@/lib/utils'
import { nextRunDates, weekdayPlural, type RunLite, type WeekReason } from '@/lib/regulars-rules'

type Week = { date: string; price: number | null; reason: WeekReason | null }
const dayMonth = (d: string) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(d + 'T12:00:00Z'))
const join = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`)
const WHY: Record<WeekReason, string> = { taken: 'Taken', closed: 'Closed', peak_cap: 'Peak full', past: 'Gone' }

export default function KeepGoing({ run, lastGame, endsHere = false, over = false, currency, startOpen = false }: { run: RunLite & { id: string; duration_minutes: number }; /** The last game they have. */ lastGame: string; /** The booking it's shown in is that last game. */ endsHere?: boolean; /** …and it has been played. */ over?: boolean; currency: CurrencyCode; /** They came from the alert. */ startOpen?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [offer, setOffer] = useState<{ weeks: Week[]; friends: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Opened once the page has loaded: a pop-up can't be part of what the server sends.
  useEffect(() => { if (startOpen) setOpen(true) }, [startOpen])
  useEffect(() => {
    if (!open) return
    let gone = false
    setOffer(null); setError(null)
    fetch(`/api/regulars/keep?id=${run.id}`).then(async res => {
      const body = await res.json().catch(() => ({}))
      if (gone) return
      if (res.ok) setOffer(body); else setError(body.error ?? 'Could not check those dates. Please try again.')
    }).catch(() => { if (!gone) setError('Could not check those dates. Check your connection and try again.') })
    return () => { gone = true }
  }, [open, run.id])

  const free = offer ? offer.weeks.filter(w => w.price !== null) : [], blocked = offer ? offer.weeks.filter(w => w.price === null) : []
  const weeks: Week[] = offer?.weeks ?? nextRunDates(run).map(date => ({ date, price: null, reason: null }))
  const add = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/regulars/keep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: run.id }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(body.error ?? 'Could not add those games. Please try again.'); if (res.status === 409) router.refresh(); return }
      const n = body.booked.length
      toast.success(`${n} more ${n === 1 ? 'game' : 'games'} added. Nothing to pay yet.`)
      setOpen(false); router.refresh()
    } catch { toast.error('Could not add those games. Please try again.') } finally { setBusy(false) }
  }

  return (
    <div className="mt-3" data-testid="keep-going">
      <p className="text-[13.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>{endsHere ? 'This is your last one.' : `Your last game ${over ? 'was' : 'is'} ${dayMonth(lastGame)}.`} Keep the same time and court before someone else books it.</p>
      <button type="button" onClick={() => setOpen(true)} data-testid="keep-going-open" className="w-full rounded-[13px] mt-3 text-[14.5px] font-black" style={{ minHeight: 46, background: 'rgba(212,245,60,.14)', border: '1.5px solid var(--lime-text)', color: 'var(--text-primary)' }}>Keep it going</button>
      {open && (
        <Sheet title="Keep it going" sub={`4 more ${weekdayPlural(run.start_date)} at ${fmtClock(run.start_time)}, ${durationLabel(run.duration_minutes)}`} onClose={() => { if (!busy) setOpen(false) }} cancelText={free.length || !offer ? 'Not now' : 'Close'} testId="keep-sheet"
          action={error || (offer && free.length === 0) ? undefined : busy ? 'Adding…' : offer ? `Add ${free.length} ${free.length === 1 ? 'game' : 'games'}` : 'Checking…'} busy={busy} disabled={!offer} why={!offer && 'Just checking those dates'} onAction={add}>
          {error ? <p className="text-[14px] mt-4 mb-2 leading-snug" style={{ color: 'var(--text-primary)' }} role="alert" data-testid="keep-error">{error}</p> : <>
            <div className="grid grid-cols-4 gap-1.5 mt-4" role="list" data-testid="keep-weeks">
              {weeks.map(w => {
                const off = !!offer && w.price === null
                return (
                  <div key={w.date} role="listitem" className="rounded-[12px] text-center px-0.5 pt-2 pb-1.5" style={{ border: `1px ${off ? 'dashed' : 'solid'} var(--border)`, color: off ? 'var(--text-subtle)' : 'var(--text-primary)' }} data-testid="keep-week" data-free={w.price !== null ? 'yes' : 'no'}>
                    <div className="text-[13.5px] font-extrabold leading-tight whitespace-nowrap">{dayMonth(w.date)}</div>
                    <div className="text-[11.5px] font-bold mt-0.5 leading-tight whitespace-nowrap" style={{ color: off ? 'inherit' : 'var(--text-muted)' }}>{w.price !== null ? formatPrice(w.price, currency) : w.reason ? WHY[w.reason] : '…'}</div>
                  </div>
                )
              })}
            </div>
            <div className="text-[13.5px] mt-3.5 mb-1 leading-snug space-y-2" style={{ color: 'var(--text-muted)' }}>
              {offer && free.length === 0 ? <p>None of those are free. You can still book another time.</p> : <>
                {blocked.length > 0 && <p data-testid="keep-taken">{join(blocked.map(w => dayMonth(w.date)))} {blocked.every(w => w.reason === 'closed') ? (blocked.length === 1 ? 'is a day the club is closed' : 'are days the club is closed') : blocked.length === 1 ? 'is already booked' : 'are already booked'}, so we skip {blocked.length === 1 ? 'it' : 'them'}.</p>}
                {!!offer?.friends.length && <p data-testid="keep-friends">Split with {join(offer.friends)}, like your other games.</p>}
                <p><b style={{ color: 'var(--text-primary)' }}>Nothing to pay now.</b> You pay for each game at least 2 days before, or the court goes back on sale.</p>
              </>}
            </div>
          </>}
        </Sheet>
      )}
    </div>
  )
}
