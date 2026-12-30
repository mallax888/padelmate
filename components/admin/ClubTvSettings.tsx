'use client'

import { useEffect, useState } from 'react'
import { BlueCard, Note, Rows, Section, blueWords } from '@/components/ui/PageParts'
import { GreyButton, LimeButton, OpenRow, Panel, SwitchRow } from '@/components/admin/PanelParts'
import toast from 'react-hot-toast'
import { DEFAULT_SHOW, type TvShow } from '@/lib/club-tv'


// Club settings → Club TV: the club's own TV address (set it on the club TV once and leave it), how to set it up,
// and what the screen shows between tournaments.
export default function ClubTvSettings({ venueSlug }: { venueSlug: string }) {
  const [origin, setOrigin] = useState('')
  const [show, setShow] = useState<TvShow>(DEFAULT_SHOW)
  const [ready, setReady] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setOrigin(window.location.origin)
    fetch(`/api/admin/club-tv?venue=${encodeURIComponent(venueSlug)}`, { cache: 'no-store' })
      .then(r => r.json()).then(d => { if (d.show) setShow(d.show); setReady(d.ready !== false) }).catch(() => setReady(false))
  }, [venueSlug])
  const address = `${origin}/tv/${venueSlug}`
  const shown = address.replace(/^https?:\/\//, '')

  const copy = async () => {
    try { await navigator.clipboard.writeText(address); toast.success('Address copied') } catch { toast.error(`Couldn't copy. The address is ${shown}`) }
  }
  const share = async () => {
    const nav = navigator as Navigator & { share?: (d: { title: string; text: string; url: string }) => Promise<void> }
    if (nav.share) { try { await nav.share({ title: 'Club TV address', text: 'Open this on the club TV:', url: address }) } catch { /* closed */ } return }
    void copy()
  }
  const save = async (patch: Partial<TvShow>) => {
    const before = show, next = { ...show, ...patch }
    setShow(next); setBusy(true)
    try {
      const res = await fetch('/api/admin/club-tv', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, show: next }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setShow(before); toast.error(data.error ?? 'Could not save.') } else toast.success('Saved')
    } catch { setShow(before); toast.error('Could not save. Check your connection and try again.') }
    setBusy(false)
  }
  const Show = ({ k, label, sub }: { k: keyof TvShow; label: string; sub: string }) => <SwitchRow title={label} sub={sub} on={show[k]} disabled={busy || ready === false} onClick={() => void save({ [k]: !show[k] })} testId={`tv-show-${k}`} />

  return (
    <Panel testId="club-tv-settings">
      <BlueCard>
        <p className="text-[13px] font-semibold" style={blueWords}>Your club TV address</p>
        <p className="text-[17px] font-extrabold leading-snug mt-0.5" style={{ overflowWrap: 'anywhere' }} data-testid="club-tv-address">{origin ? <>{origin.replace(/^https?:\/\//, '')}/tv/<wbr />{venueSlug}</> : '…'}</p>
      </BlueCard>
      <div className="grid grid-cols-2 gap-2 mt-2.5"><LimeButton onClick={() => void copy()} testId="club-tv-copy">Copy address</LimeButton><GreyButton onClick={() => void share()}>Send it</GreyButton></div>
      <Note>Put it on your club TV once and leave it on. It switches to a tournament by itself 30 minutes before it starts, then goes back.</Note>
      <Section title="How to set it up">
        <Rows>
          {['On the club TV, open the web browser', 'Type the address above', 'Press the full-screen button and leave it on'].map((t, k) => (
            <div key={t} className="flex items-center gap-3 px-4 py-2 text-[14px] font-semibold" style={{ minHeight: 48, color: 'var(--text-primary)' }}><span className="shrink-0 w-6 text-[15px] font-black" style={{ color: 'var(--lime-text)' }}>{k + 1}</span>{t}</div>
          ))}
          <OpenRow href={`/tv/${venueSlug}`} testId="club-tv-preview" title="See what it shows now" />
        </Rows>
        <Note>No smart TV? A streaming stick (about $70–100) does the job.</Note>
      </Section>
      <Section title="Between tournaments, show">
        <Rows>
          <Show k="events" label="Upcoming events" sub="With spots left, so the last ones sell" />
          <Show k="courts" label="Free courts today" sub="The next few hours with a court free" />
          <Show k="qr" label="QR code to book" sub="Opens tonight's event if it has spots, or court booking" />
        </Rows>
        {ready === false && <Note>These choices need the 080 database change. Until then everything shows.</Note>}
        <Note>Showing a tournament on another screen? Use Show on a screen on the tournament page.</Note>
      </Section>
    </Panel>
  )
}
