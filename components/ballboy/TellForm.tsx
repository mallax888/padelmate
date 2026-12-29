'use client'
// Telling the club: mostly taps, a few words, a photo if it helps. One screen for all six tiles.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { Choice, SheetLabel } from '@/components/ui/Sheet'
import { Tile } from '@/components/ballboy/Art'
import PhotoPick from '@/components/ballboy/PhotoPick'
import { whyNot } from '@/lib/why'
import { NOTE_MAX, WHATS, cleanNote, kindLabel, missing, type Kind } from '@/lib/ball-boy'
import type { Game, Place } from '@/lib/ball-boy-server'

const ASK: Record<Kind, string> = { fix: 'Where is it?', money: 'What’s the matter?', lost: 'Lost or found?', idea: 'What’s your idea?', player: 'What happened?', else: 'What’s up?' }
const HINT: Record<Kind, string> = { fix: 'What’s wrong with it?', money: 'Tell us what happened', lost: 'What is it, and where?', idea: 'Say it in your own words', player: 'Who was it, when, and what happened?', else: 'Say it in your own words' }
const AFTER: Record<Kind, string> = {
  fix: 'Goes to the club’s team. We’ll tell you when it’s fixed.', money: 'Goes to the club’s team. We’ll tell you when they answer.', lost: 'Goes to the front desk. We’ll tell you if it turns up.',
  idea: 'Goes to the people who run the club.', player: 'Only the person who runs the club sees this. The other player isn’t told.', else: 'Goes to the club’s team. We’ll tell you when they answer.',
}

export default function TellForm({ kind, places, games, team }: { kind: Kind; places: Place[]; games: Game[]; team: boolean }) {
  const router = useRouter()
  const [slug, setSlug] = useState(places[0]?.slug ?? ''), [court, setCourt] = useState<string | null>(null), [elsewhere, setElsewhere] = useState(false), [what, setWhat] = useState<string | null>(null)
  const [game, setGame] = useState<string | null>(null), [stop, setStop] = useState<boolean | null>(null), [padel, setPadel] = useState(team), [text, setText] = useState(''), [photo, setPhoto] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const place = places.find(p => p.slug === slug), here = games.filter(g => g.slug === slug)
  const input = { kind, what, courtId: court, bookingId: game, body: cleanNote(text), urgent: stop === true, toPadelTech: kind === 'else' && team && padel }
  const why = !place ? 'Pick a club' : kind === 'fix' && !court && !elsewhere ? 'Pick where it is' : missing(input) ?? (kind === 'fix' && court && stop === null ? 'Say if people can still play' : null)
  const setClub = (s: string) => { setSlug(s); setCourt(null); setElsewhere(false); setGame(null); setStop(null) }
  const send = async () => {
    setBusy(true)
    try {
      const r = await fetch('/api/ball-boy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: slug, ...input, photo }) }), d = await r.json()
      if (!r.ok) { toast.error(d.error ?? 'Could not send that. Try again.'); setBusy(false); return }
      toast.success(d.joined ? 'Sent. The club already knows, so we added you to it.' : 'Sent. We’ll keep you posted.')
      router.replace(`/ball-boy/${d.id}`)
    } catch { toast.error('No connection. Try again.'); setBusy(false) }
  }
  const words = kind !== 'fix' || what === 'other' || elsewhere
  // A computer: what to pick on the left, the message and Send beside it. With nothing to pick, one column as on a phone.
  const picks = places.length > 1 || kind === 'fix' || !!WHATS[kind] || (kind === 'money' && here.length > 0) || (kind === 'else' && team)
  return (
    <div className={picks ? 'w-full pb-4' : 'max-w-[640px] pb-4'} data-testid="bb-tell">
      <div className="flex items-center gap-2.5">
        <Tile kind={kind} size={58} />
        <div>
          <div className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>{kindLabel(kind)}</div>
          <h1 className="text-[24px] font-black leading-tight" style={{ border: 'none', padding: 0, letterSpacing: '-0.02em' }}>{ASK[kind]}</h1>
        </div>
      </div>

      <div className={picks ? 'lg:grid lg:grid-cols-2 lg:gap-x-10 lg:items-start' : ''}>
      <div>
      {kind === 'else' && team && (
        <><SheetLabel>Who for</SheetLabel><div className="flex flex-wrap gap-2">
          <Choice lime on={padel} onClick={() => setPadel(true)} testId="bb-to-padeltech">PadelTech (the app)</Choice><Choice lime on={!padel} onClick={() => setPadel(false)} testId="bb-to-club">The club</Choice>
        </div></>
      )}
      {places.length > 1 ? (
        <><SheetLabel>Which club</SheetLabel>
          {places.length <= 3 ? <div className="flex flex-wrap gap-2">{places.map(p => <Choice lime key={p.slug} on={p.slug === slug} onClick={() => setClub(p.slug)}>{p.name}</Choice>)}</div>
            : <select value={slug} onChange={e => setClub(e.target.value)} aria-label="Which club" className="w-full rounded-[14px] px-4 min-h-[48px] text-[15px] font-bold" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>{places.map(p => <option key={p.slug} value={p.slug}>{p.name}</option>)}</select>}
        </>
      ) : place && <p className="text-[13.5px] mt-1.5" style={{ color: 'var(--text-muted)' }}>{place.name}</p>}

      {kind === 'fix' && place && (
        <><SheetLabel>Which court</SheetLabel><div className="flex flex-wrap gap-2">
          {place.courts.map(c => <Choice lime key={c.id} on={court === c.id} onClick={() => { setCourt(c.id); setElsewhere(false) }} testId="bb-court">{c.name}</Choice>)}
          <Choice lime on={elsewhere} onClick={() => { setElsewhere(true); setCourt(null); setStop(null); setWhat('other') }} testId="bb-elsewhere">Somewhere else</Choice>
        </div></>
      )}
      {WHATS[kind] && !elsewhere && (
        <><SheetLabel>{kind === 'lost' ? 'Which one' : 'What is it'}</SheetLabel><div className="flex flex-wrap gap-2">
          {WHATS[kind]!.map(w => <Choice lime key={w.id} on={what === w.id} onClick={() => setWhat(w.id)} testId={`bb-what-${w.id}`}>{w.label}</Choice>)}
        </div></>
      )}
      {kind === 'fix' && court && (
        <><SheetLabel>Can people still play</SheetLabel><div className="flex flex-wrap gap-2">
          <Choice lime on={stop === false} onClick={() => setStop(false)} testId="bb-play-yes">Yes</Choice><Choice lime on={stop === true} onClick={() => setStop(true)} testId="bb-play-no">No, they can’t</Choice>
        </div></>
      )}
      {kind === 'money' && here.length > 0 && (
        <><SheetLabel hint="if it’s about one">Which game</SheetLabel><div className="flex flex-wrap gap-2">
          {here.map(g => <Choice lime key={g.id} on={game === g.id} onClick={() => setGame(game === g.id ? null : g.id)} testId="bb-game">{g.label}</Choice>)}
        </div></>
      )}

      </div>
      <div>
      <SheetLabel hint={words ? undefined : 'if you like'}>{kind === 'fix' ? 'Anything to add' : 'Tell us more'}</SheetLabel>
      <textarea value={text} onChange={e => setText(e.target.value)} maxLength={NOTE_MAX} rows={kind === 'fix' ? 3 : 5} placeholder={HINT[kind]} aria-label={HINT[kind]} data-testid="bb-text"
        className="w-full rounded-[16px] px-4 py-3 text-[16px] leading-snug" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)', resize: 'vertical' }} />
      {kind !== 'idea' && <PhotoPick value={photo} onChange={setPhoto} />}
      {kind === 'player' && <p className="text-[13px] mt-3" style={{ color: 'var(--text-muted)' }}>If someone is in danger, call the emergency services first.</p>}
      <p className="text-[13.5px] mt-4" style={{ color: 'var(--text-muted)' }}>{input.toPadelTech ? 'Goes straight to PadelTech. We’ll tell you when we answer.' : stop ? 'Goes to the club’s team right now, whatever the time.' : AFTER[kind]}</p>
      <div className="grid grid-cols-[1fr_2fr] gap-3 mt-4">
        <button type="button" onClick={() => router.push('/ball-boy')} className="btn-main" style={{ borderRadius: 16, background: 'var(--bg-raised)', color: 'var(--text-primary)', borderColor: 'var(--border)', boxShadow: 'none' }}>Back</button>
        <button type="button" {...whyNot(!busy && why, send)} disabled={busy} className="btn-main btn-main-lime disabled:opacity-50" style={{ borderRadius: 16 }} data-testid="bb-send">{busy ? 'Sending…' : 'Send it'}</button>
      </div>
      </div>
      </div>
    </div>
  )
}
