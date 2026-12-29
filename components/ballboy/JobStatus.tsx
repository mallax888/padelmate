'use client'
// What happened to the thing you told the club: Ball Boy, where it's up to, and what's been said.
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import { HERO_BG, LIME } from '@/components/ui/PageHero'
import { Boy, moodFor } from '@/components/ballboy/Art'
import Notes from '@/components/ballboy/Notes'
import PhotoPick from '@/components/ballboy/PhotoPick'
import { DOT, NOTE_MAX, cleanNote, othersText } from '@/lib/ball-boy'
import type { JobView } from '@/lib/ball-boy-server'

export default function JobStatus({ job: j }: { job: JobView }) {
  const router = useRouter()
  const [open, setOpen] = useState(false), [text, setText] = useState(''), [photo, setPhoto] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const done = j.status === 'sorted', them = j.scope === 'padeltech' ? 'PadelTech' : 'The club', by = j.scope === 'padeltech' ? 'PadelTech' : j.takenBy ?? 'Someone'
  const big = done ? 'Sorted' : j.status === 'on_it' ? `${by}’s on it` : j.status === 'seen' ? `${them}’s seen it` : 'Sent'
  const steps = [
    { text: 'You told us', when: j.told, on: true },
    { text: `${them}’s seen it`, when: j.seen, on: !!j.seen },
    { text: `${by}’s on it`, when: j.taken, on: !!j.taken },
    { text: j.kind === 'fix' ? 'Fixed' : 'Sorted', when: j.sorted, on: done },
  ].filter((s, i) => s.on || i !== 2) // nobody has it yet: say nothing about who
  const next = steps.findIndex(s => !s.on), others = othersText(j.tellers)
  const send = async () => {
    setBusy(true)
    try {
      const r = await fetch('/api/ball-boy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobId: j.id, body: cleanNote(text), photo }) }), d = await r.json()
      if (!r.ok) { toast.error(d.error ?? 'Could not send that. Try again.'); return }
      toast.success(done ? 'Sent. It’s back on the list.' : 'Sent.'); setOpen(false); setText(''); setPhoto(null)
      if (d.id !== j.id) router.replace(`/ball-boy/${d.id}`); else router.refresh()
    } catch { toast.error('No connection. Try again.') } finally { setBusy(false) }
  }
  return (
    <div className="w-full pb-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-x-6 lg:items-start" data-testid="bb-job" data-status={j.status}>
      <section className="rounded-[24px] px-5 pt-3 pb-5 text-white" style={{ background: HERO_BG, boxShadow: 'var(--shadow-float)' }}>
        <div className="flex justify-center"><Boy mood={moodFor(j.status)} size={136} /></div>
        <h1 className="text-[30px] font-black leading-tight mt-1" style={{ color: '#fff', border: 'none', padding: 0, letterSpacing: '-0.03em' }} data-testid="bb-big">{big}<span style={{ color: LIME }}>.</span></h1>
        <p className="text-[14.5px] mt-1 break-words" style={{ color: '#dbe7ff' }}>{j.title}{j.scope === 'club' ? ` · ${j.club}` : ''}</p>
      </section>
      <div className="lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:rounded-[20px] lg:p-5 lg:[background:var(--bg-surface)] lg:[border:1px_solid_var(--border)]">
      <ol className="mt-5 lg:mt-0" data-testid="bb-steps">
        {steps.map((s, i) => (
          <li key={s.text} className="flex gap-3.5">
            <span className="flex flex-col items-center" aria-hidden>
              <span className="rounded-full shrink-0 mt-1" style={{ width: 13, height: 13, background: !s.on ? DOT.new : !done && i === (next === -1 ? steps.length : next) - 1 ? '#a3c614' : DOT.sorted }} />
              {i < steps.length - 1 && <span className="flex-1 w-0.5" style={{ background: 'var(--border)' }} />}
            </span>
            <span className={i < steps.length - 1 ? 'pb-4' : ''}>
              <b className="block text-[15px] font-extrabold" style={{ color: s.on ? 'var(--text-primary)' : 'var(--text-muted)' }}>{s.text}</b>
              <span className="block text-[13.5px]" style={{ color: 'var(--text-muted)' }}>{s.when ?? 'We’ll let you know'}</span>
            </span>
          </li>
        ))}
      </ol>
      {others && <p className="rounded-[16px] px-4 py-3 mt-4 text-[14px]" style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)' }} data-testid="bb-others">{others} Thanks for the heads up.</p>}
      </div>
      <div className="lg:col-start-1">
      <Notes notes={j.notes} />
      <div className="grid grid-cols-2 gap-3 mt-5">
        <Link href="/ball-boy" className="btn-main" style={{ borderRadius: 16, background: 'var(--bg-raised)', color: 'var(--text-primary)', borderColor: 'var(--border)', boxShadow: 'none' }}>Done</Link>
        <button type="button" onClick={() => setOpen(true)} className="btn-main" style={{ borderRadius: 16, background: 'var(--bg-raised)', color: 'var(--text-primary)', borderColor: 'var(--border)', boxShadow: 'none' }} data-testid="bb-more">{done ? 'It’s not sorted' : 'Add something'}</button>
      </div>
      </div>
      {open && (
        <Sheet label="Ball Boy" title={done ? 'What’s still wrong?' : 'Add something'} onClose={() => setOpen(false)} action={busy ? 'Sending…' : 'Send it'} onAction={send} busy={busy} why={!photo && text.trim().length < 2 ? 'Write a few words or add a photo' : undefined} testId="bb-more-sheet">
          <textarea value={text} onChange={e => setText(e.target.value)} maxLength={NOTE_MAX} rows={4} aria-label="Your message" placeholder="Say it in your own words" data-testid="bb-more-text" className="w-full rounded-[16px] px-4 py-3 text-[16px] mt-4" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
          <PhotoPick value={photo} onChange={setPhoto} />
        </Sheet>
      )}
    </div>
  )
}
