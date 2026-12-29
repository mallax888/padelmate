'use client'
// Clubs on PadelTech: every club in the app's list, grouped by country and city, each with an on/off switch. Only
// clubs that are on can be found and booked by players. The platform admin only (Clubs and fees).
import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { clubTree } from '@/lib/club-tree'

export type ClubState = 'off' | 'soon' | 'live'
export type LiveClub = { slug: string; name: string; state: ClubState; courts: number; stripe: string | null; waiting: number }

const PICKED = { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)', border: '1px solid transparent' } as const
const PILL = { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const
const LABEL = { letterSpacing: '0.14em', color: 'var(--label-blue)' } as const

// Off, Coming soon or Live for one club. The picked one is coloured: grey off, blue coming soon, green live.
function Segment({ state, busy, onPick, name, slug, soonReady }: { state: ClubState; busy: boolean; onPick: (s: ClubState) => void; name: string; slug: string; soonReady: boolean }) {
  const ON: Record<ClubState, React.CSSProperties> = { off: { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)' }, soon: { background: 'var(--brand-primary)', color: '#fff' }, live: { background: '#22b06c', color: '#fff' } }
  return (
    <div role="radiogroup" aria-label={`${name}: off, coming soon or live`} className="inline-flex shrink-0 p-[3px] rounded-full" style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }} data-testid={`club-state-${slug}`}>
      {([['off', 'Off'], ['soon', 'Coming soon'], ['live', 'Live']] as const).filter(([k]) => k !== 'soon' || soonReady || state === 'soon').map(([k, t]) => (
        <button key={k} type="button" role="radio" aria-checked={state === k} disabled={busy} onClick={() => state !== k && onPick(k)} data-testid={`club-set-${k}-${slug}`}
          className="rounded-full px-3 py-1.5 text-[12px] font-extrabold whitespace-nowrap disabled:opacity-60" style={state === k ? ON[k] : { color: 'var(--text-muted)' }}>{t}</button>
      ))}
    </div>
  )
}

export default function ClubsLive({ clubs: initial, ready, soonReady = true }: { clubs: LiveClub[]; ready: boolean; soonReady?: boolean }) {
  const [clubs, setClubs] = useState(initial)
  // Fresh from the server after anything else on the page changes a club (approving a request lists it as coming soon).
  useEffect(() => { setClubs(initial) }, [initial])
  const [show, setShow] = useState<'all' | ClubState>('all')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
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
    const before = c.state
    setBusy(c.slug); setClubs(cs => cs.map(x => (x.slug === c.slug ? { ...x, state } : x)))
    const res = await fetch('/api/platform/club-live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c.slug, state }) }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    if (!res?.ok) { setClubs(cs => cs.map(x => (x.slug === c.slug ? { ...x, state: before } : x))); toast.error(d.error ?? 'Could not save that. Please try again.') }
    else {
      if (state === 'live') setClubs(cs => cs.map(x => (x.slug === c.slug ? { ...x, waiting: 0 } : x)))
      toast.success(state === 'live' ? `${c.name} is live.${d.told ? ` ${d.told} waiting ${d.told === 1 ? 'person was' : 'people were'} told.` : ''}` : state === 'soon' ? `${c.name} shows as coming soon.` : `${c.name} is off. Players can no longer find it.`)
    }
    setBusy(null)
  }

  return (
    <section data-testid="clubs-live">
      <div className="text-[11.5px] font-extrabold uppercase mb-2.5 ml-0.5" style={LABEL}>Clubs on PadelTech</div>
      {!ready && (
        <p className="text-sm mb-3 rounded-2xl px-4 py-3" style={{ ...PILL, color: 'var(--text-muted)' }} data-testid="clubs-live-not-ready">
          The on/off switch needs the database update 048. Until it is run, every club in the list counts as live.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2.5 mb-3.5">
        {([['all', 'All', clubs.length], ['live', 'Live', count('live')], ...(soonReady || count('soon') ? [['soon', 'Coming soon', count('soon')] as const] : []), ['off', 'Off', count('off')]] as const).map(([k, t, n]) => (
          <button key={k} type="button" onClick={() => setShow(k)} aria-pressed={show === k} data-testid={`clubs-show-${k}`}
            className="rounded-full px-4 py-2.5 text-[13px] font-extrabold" style={show === k ? PICKED : PILL}>
            {t} <b className="ml-1" style={{ color: show === k ? 'var(--today-block-fg)' : 'var(--label-blue)' }}>{n}</b>
          </button>
        ))}
        <label className="flex items-center gap-2 flex-1 min-w-[200px] rounded-full px-4 py-2.5" style={PILL}>
          <span aria-hidden style={{ color: 'var(--text-subtle)' }}>⌕</span>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a club, city or country" data-testid="clubs-search"
            className="w-full bg-transparent border-0 outline-none p-0 text-[13.5px]" style={{ color: 'var(--text-primary)' }} />
        </label>
      </div>

      <div className="rounded-[20px] overflow-hidden" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
        {tree.map((country, ci) => {
          const cities = country.cities.map(t => ({ ...t, clubs: t.clubs.filter(k => keep(k.slug, t.name, country.name)) })).filter(t => t.clubs.length)
          if (!cities.length) return null
          const live = country.cities.reduce((n, t) => n + t.clubs.filter(k => byslug.get(k.slug)?.state === 'live').length, 0)
          const isOpen = open[country.name] || !!needle || show !== 'all'
          return (
            <div key={country.name} style={ci ? { borderTop: '1px solid var(--border)' } : undefined}>
              <button type="button" onClick={() => setOpen(o => ({ ...o, [country.name]: !isOpen }))} aria-expanded={isOpen} data-testid={`clubs-country-${country.name}`}
                className="flex items-center gap-2.5 w-full px-5 py-4 text-left">
                {country.flag && /* eslint-disable-next-line @next/next/no-img-element */ <img src={country.flag} alt="" aria-hidden className="rounded-[3px]" style={{ width: 24, height: 16, objectFit: 'cover' }} />}
                <span className="text-[16px] font-black" style={{ color: 'var(--text-primary)' }}>{country.name}</span>
                <span className="ml-auto text-[13px] font-black" style={{ color: 'var(--label-blue)' }}>{live} live of {country.count} {isOpen ? '▾' : '›'}</span>
              </button>
              {isOpen && cities.map(city => (
                <div key={city.name}>
                  <div className="px-5 pt-2 pb-2 text-[11.5px] font-black uppercase" style={LABEL}>{city.name}</div>
                  {city.clubs.map(k => {
                    const c = byslug.get(k.slug)!
                    const detail = c.state === 'soon' ? `${c.waiting} waiting to hear` : [c.courts ? `${c.courts} court${c.courts === 1 ? '' : 's'}` : 'No courts yet', c.stripe].filter(Boolean).join(' · ')
                    return (
                      // On a phone the name and its detail sit on their own line above the switch, so every club can be told apart.
                      <div key={k.slug} className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5 px-5 min-h-[56px] py-2.5" style={{ borderTop: '1px solid var(--border)' }} data-testid={`club-live-row-${k.slug}`}>
                        <span className="basis-full sm:basis-auto flex-1 min-w-0">
                          <span className="block text-[14px] font-extrabold sm:truncate" style={{ color: 'var(--text-primary)' }}>{c.name}</span>
                          <span className="block sm:hidden text-[12px]" style={{ color: 'var(--text-muted)' }}>{detail}</span>
                        </span>
                        <span className="hidden sm:inline text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{detail}</span>
                        <span className="sr-only" data-testid={`club-live-state-${k.slug}`}>{c.state === 'live' ? 'Live' : c.state === 'soon' ? 'Coming soon' : 'Off'}</span>
                        <Segment state={c.state} busy={busy === k.slug || !ready} onPick={st => setState(c, st)} name={c.name} slug={k.slug} soonReady={soonReady} />
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </section>
  )
}
