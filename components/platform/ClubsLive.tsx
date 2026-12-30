'use client'
// Clubs on PadelTech: every club in the app's list, grouped by country and city, each with an on/off switch. Only
// clubs that are on can be found and booked by players. The platform admin only (Clubs and fees).
import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { clubTree } from '@/lib/club-tree'
import Sheet from '@/components/ui/Sheet'

export type ClubState = 'off' | 'soon' | 'live'
export type LiveClub = { slug: string; name: string; state: ClubState; courts: number; stripe: string | null; waiting: number }

const PILL = { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const

const WORD: Record<ClubState, string> = { off: 'Off', soon: 'Coming soon', live: 'Live' }
const DOT: Record<ClubState, string> = { off: 'var(--text-subtle)', soon: '#3b82f6', live: '#1f9a5f' }
const SAYS: Record<ClubState, string> = {
  live: 'Players can find it and book.',
  soon: 'Players see it, and can ask to be told when it opens.',
  off: 'Players can’t find or book it, and its link stops working. Bookings already made stay, and its own team can still use the app.',
}

// Off, Coming soon or Live for one club. Nothing changes until the button at the bottom is pressed, so a slip can't open one.
function StateSheet({ club, busy, soonReady, onSave, onClose }: { club: LiveClub; busy: boolean; soonReady: boolean; onSave: (s: ClubState) => void; onClose: () => void }) {
  const [pick, setPick] = useState<ClubState>(club.state)
  const does = pick === 'live' ? 'Make it live' : pick === 'soon' ? 'Show as coming soon' : 'Switch it off'
  return (
    <Sheet label="Club" title={club.name} sub={`It's ${club.state === 'live' ? 'live' : club.state === 'soon' ? 'coming soon' : 'off'} now.`} onClose={onClose} testId="club-sheet" busy={busy}
      action={busy ? 'Saving…' : pick === club.state ? 'Change' : does} why={pick === club.state ? 'Pick something different first' : undefined} onAction={() => onSave(pick)}>
      <div role="radiogroup" aria-label={`${club.name}: off, coming soon or live`} className="grid gap-2 mt-4" data-testid={`club-state-${club.slug}`}>
        {(['live', 'soon', 'off'] as const).filter(k => k !== 'soon' || soonReady || club.state === 'soon').map(k => (
          <button key={k} type="button" role="radio" aria-checked={pick === k} onClick={() => setPick(k)} data-testid={`club-set-${k}-${club.slug}`} className="flex items-start gap-3 rounded-[16px] px-4 py-3 text-left"
            style={pick === k ? { background: 'rgba(212,245,60,.12)', border: '1.5px solid var(--lime-text)' } : { background: 'var(--bg-base)', border: '1.5px solid var(--border)' }}>
            <span aria-hidden className="rounded-full shrink-0 mt-[6px]" style={{ width: 10, height: 10, background: DOT[k] }} />
            <span><span className="block text-[15px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{WORD[k]}</span><span className="block text-[13px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{SAYS[k]}{k === 'live' && club.waiting > 0 ? ` ${club.waiting} waiting ${club.waiting === 1 ? 'person gets' : 'people get'} an email and an alert.` : ''}</span></span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}

export default function ClubsLive({ clubs: initial, ready, soonReady = true }: { clubs: LiveClub[]; ready: boolean; soonReady?: boolean }) {
  const [clubs, setClubs] = useState(initial)
  // Fresh from the server after anything else on the page changes a club (approving a request lists it as coming soon).
  useEffect(() => { setClubs(initial) }, [initial])
  const [show, setShow] = useState<'all' | ClubState>('all')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [picked, setPicked] = useState<string | null>(null) // the club whose pop-up is open
  const byslug = useMemo(() => new Map(clubs.map(c => [c.slug, c])), [clubs])
  const tree = useMemo(() => clubTree(clubs.map(c => ({ slug: c.slug, name: c.name }))), [clubs])
  const count = (st: ClubState) => clubs.filter(c => c.state === st).length
  // A country starts open when it has a live club (or when it is the only one).
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(tree.map(c => [c.name, tree.length === 1 || c.cities.some(t => t.clubs.some(k => initial.find(x => x.slug === k.slug)?.state !== 'off'))])))

  const needle = q.trim().toLowerCase()
  const keep = (slug: string, city: string, country: string) => {
    const c = byslug.get(slug)!
    if (show !== 'all' && c.state !== show) return false
    return !needle || [c.name, city, country].some(x => x.toLowerCase().includes(needle))
  }

  async function setState(c: LiveClub, state: ClubState) {
    setBusy(c.slug)
    const res = await fetch('/api/platform/club-live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c.slug, state }) }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    if (!res?.ok) { toast.error(d.error ?? 'Could not save that. Please try again.') }
    else {
      setClubs(cs => cs.map(x => (x.slug === c.slug ? { ...x, state, ...(state === 'live' ? { waiting: 0 } : {}) } : x)))
      toast.success(state === 'live' ? `${c.name} is live.${d.told ? ` ${d.told} waiting ${d.told === 1 ? 'person was' : 'people were'} told.` : ''}` : state === 'soon' ? `${c.name} shows as coming soon.` : `${c.name} is off. Players can no longer find it.`)
    }
    setBusy(null); setPicked(null)
  }

  return (
    <section data-testid="clubs-live" className="min-w-0 mt-5 lg:mt-0 lg:order-1">
      <h2 className="text-[16px] font-black px-1 mb-2" style={{ color: 'var(--text-primary)' }}>Clubs</h2>
      {!ready && (
        <p className="text-sm mb-3 rounded-2xl px-4 py-3" style={{ ...PILL, color: 'var(--text-muted)' }} data-testid="clubs-live-not-ready">
          The on/off switch needs the database update 048. Until it is run, every club in the list counts as live.
        </p>
      )}
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a club, city or country" aria-label="Find a club, city or country" data-testid="clubs-search" className="input w-full" style={{ minHeight: 46, borderRadius: 14 }} />
      <div className="flex gap-1 rounded-[15px] p-1 my-2.5" style={{ background: 'var(--bg-raised)' }}>
        {([['all', 'All', clubs.length], ['live', 'Live', count('live')], ...(soonReady || count('soon') ? [['soon', 'Coming soon', count('soon')] as const] : []), ['off', 'Off', count('off')]] as const).map(([k, t, n]) => (
          <button key={k} type="button" onClick={() => setShow(k)} aria-pressed={show === k} data-on={show === k ? 'true' : undefined} data-testid={`clubs-show-${k}`}
            className="wh-seg flex-auto rounded-[11px] px-1.5 text-[13px] font-extrabold whitespace-nowrap" style={{ minHeight: 42, color: 'var(--text-muted)' }}>{t} {n}</button>
        ))}
      </div>

      <div className="rounded-[18px] overflow-hidden" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        {tree.map((country, ci) => {
          const cities = country.cities.map(t => ({ ...t, clubs: t.clubs.filter(k => keep(k.slug, t.name, country.name)) })).filter(t => t.clubs.length)
          if (!cities.length) return null
          const live = country.cities.reduce((n, t) => n + t.clubs.filter(k => byslug.get(k.slug)?.state === 'live').length, 0)
          const isOpen = open[country.name] || !!needle || show !== 'all'
          return (
            <div key={country.name} style={ci ? { borderTop: '1px solid var(--border)' } : undefined}>
              <button type="button" onClick={() => setOpen(o => ({ ...o, [country.name]: !isOpen }))} aria-expanded={isOpen} data-testid={`clubs-country-${country.name}`}
                className="flex items-center gap-2.5 w-full px-4 text-left" style={{ minHeight: 52, background: isOpen ? 'var(--bg-raised)' : undefined }}>
                {country.flag && /* eslint-disable-next-line @next/next/no-img-element */ <img src={country.flag} alt="" aria-hidden className="rounded-[3px]" style={{ width: 24, height: 16, objectFit: 'cover' }} />}
                <span className="text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>{country.name}</span>
                <span className="ml-auto text-[13px] font-bold" style={{ color: 'var(--text-muted)' }}>{live} live of {country.count}</span><span aria-hidden className="text-[20px] leading-none" style={{ color: 'var(--text-subtle)', transform: isOpen ? 'rotate(90deg)' : undefined }}>›</span>
              </button>
              {isOpen && cities.map(city => (
                <div key={city.name}>
                  {city.clubs.map(k => {
                    const c = byslug.get(k.slug)!
                    const detail = c.state === 'soon' ? `${c.waiting} waiting to hear` : [c.courts ? `${c.courts} court${c.courts === 1 ? '' : 's'}` : 'No courts yet', c.stripe].filter(Boolean).join(' · ')
                    return (
                      <button key={k.slug} type="button" onClick={() => setPicked(k.slug)} disabled={!ready} className="w-full flex items-center gap-3 px-4 py-2.5 text-left" style={{ minHeight: 58, borderTop: '1px solid var(--border)' }} data-testid={`club-live-row-${k.slug}`}>
                        <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold" style={{ color: 'var(--text-primary)' }}>{c.name}</span><span className="block text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{city.name} · {detail}</span></span>
                        <span className="shrink-0 inline-flex items-center gap-1.5 text-[13px] font-bold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}><span aria-hidden className="rounded-full" style={{ width: 8, height: 8, background: DOT[c.state] }} /><span data-testid={`club-live-state-${k.slug}`}>{WORD[c.state]}</span></span>
                        <span aria-hidden className="text-[20px] leading-none shrink-0" style={{ color: 'var(--text-subtle)' }}>›</span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          )
        })}
      </div>
      {picked && byslug.get(picked) && <StateSheet key={picked} club={byslug.get(picked)!} busy={busy === picked} soonReady={soonReady} onSave={st => setState(byslug.get(picked)!, st)} onClose={() => setPicked(null)} />}
    </section>
  )
}
