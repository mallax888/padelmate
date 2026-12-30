'use client'
// The club's list: what people have told Ball Boy, what matters most on top. Tap one to see it, take it, answer or close it.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import Sheet, { Choice, SheetLabel } from '@/components/ui/Sheet'
import { Boy, Tile } from '@/components/ballboy/Art'
import Notes from '@/components/ballboy/Notes'
import PhotoPick from '@/components/ballboy/PhotoPick'
import { DOT, NOTE_MAX, STATUS_LABEL, cleanNote, isNow, kindLabel, type Kind } from '@/lib/ball-boy'
import type { ClubJob, ListLine } from '@/lib/ball-boy-server'

const CHIP: Record<Kind, string> = { fix: 'Broken', money: 'Money', lost: 'Lost', idea: 'Ideas', player: 'Players', else: 'Other' }
const GREY = { borderRadius: 16, background: 'var(--bg-raised)', color: 'var(--text-primary)', borderColor: 'var(--border)', boxShadow: 'none' } as const

export default function ClubList({ lines, open, club, base }: { lines: ListLine[]; /** A job to open straight away (from an alert). */ open: string | null; club: string; /** This page's address without ?job. */ base: string }) {
  const router = useRouter()
  const [tab, setTab] = useState<'all' | 'now' | Kind>('all'), [job, setJob] = useState<ClubJob | null>(null), [reply, setReply] = useState(''), [photo, setPhoto] = useState<string | null>(null), [busy, setBusy] = useState<string | null>(null)
  const todo = lines.filter(l => l.status !== 'sorted'), done = lines.filter(l => l.status === 'sorted'), now = todo.filter(isNow)
  const kinds = (Object.keys(CHIP) as Kind[]).filter(k => todo.some(l => l.kind === k)), shown = todo.filter(l => tab === 'all' || (tab === 'now' ? isNow(l) : l.kind === tab))
  const show = useCallback(async (id: string) => {
    setBusy(id)
    try {
      const r = await fetch(`/api/admin/ball-boy?job=${id}`), d = await r.json()
      if (!r.ok) { toast.error(d.error ?? 'Could not open that.'); return }
      setReply(''); setPhoto(null); setJob(d.job)
    } catch { toast.error('No connection. Try again.') } finally { setBusy(null) }
  }, [])
  useEffect(() => { if (open) show(open) }, [open, show])
  const close = useCallback(() => { setJob(null); if (open) router.replace(base); router.refresh() }, [open, base, router])
  const act = async (what: 'take' | 'sorted' | 'reply') => {
    if (!job) return
    setBusy(what)
    try {
      const r = await fetch('/api/admin/ball-boy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ job: job.id, act: what, reply: cleanNote(reply), photo }) }), d = await r.json()
      if (!r.ok) { toast.error(d.error ?? 'Could not do that. Try again.'); if (r.status === 409) show(job.id); return }
      const them = job.tellers > 1 ? 'Everyone who told us knows.' : 'They know.'
      toast.success(what === 'take' ? `It’s yours. ${them}` : what === 'sorted' ? `Sorted. ${them}` : 'Sent.')
      if (what === 'sorted') close(); else { await show(job.id); router.refresh() }
    } catch { toast.error('No connection. Try again.') } finally { setBusy(null) }
  }
  const row = (l: ListLine, i: number) => (
    <button key={l.id} type="button" onClick={() => show(l.id)} disabled={busy === l.id} data-testid="bb-line" data-status={l.status} className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left disabled:opacity-60" style={{ borderTop: i ? '1px solid var(--border)' : undefined }}>
      <Tile kind={l.kind} size={48} />
      <span className="flex-1 min-w-0"><b className="block text-[15px] font-extrabold leading-tight break-words" style={{ color: 'var(--text-primary)' }}>{l.title}</b><span className="block text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{l.about}</span></span>
      <span className="flex items-center gap-1.5 text-[13px] font-extrabold shrink-0" style={{ color: 'var(--text-primary)' }}><span aria-hidden className="rounded-full" style={{ width: 9, height: 9, background: isNow(l) && l.status !== 'on_it' ? '#d4f53c' : DOT[l.status] }} />{isNow(l) && l.status !== 'on_it' ? 'Now' : STATUS_LABEL[l.status]}</span>
    </button>
  )
  const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const, closed = job?.status === 'sorted'
  return (
    <div className="w-full" data-testid="bb-list">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>Ball Boy</div>
          <h1 className="text-[28px] font-black leading-tight mt-1" style={{ border: 'none', padding: 0, letterSpacing: '-0.02em' }}>{todo.length ? 'To sort' : 'All sorted'}</h1>
          <p className="text-[14px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{club}</p>
        </div>
        <Boy mood={todo.length ? (now.length ? 'on' : 'hi') : 'ok'} size={84} />
      </div>
      {todo.length > 0 && (kinds.length > 1 || now.length > 0) && (
        <div className="flex flex-wrap gap-2 mt-4">
          <Choice lime on={tab === 'all'} onClick={() => setTab('all')}>All {todo.length}</Choice>
          {now.length > 0 && <Choice lime on={tab === 'now'} onClick={() => setTab('now')}>Now {now.length}</Choice>}
          {kinds.length > 1 && kinds.map(k => <Choice lime key={k} on={tab === k} onClick={() => setTab(k)}>{CHIP[k]} {todo.filter(l => l.kind === k).length}</Choice>)}
        </div>
      )}
      {/* A computer: to sort on the left, sorted lately beside it. */}
      <div className={done.length ? 'lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-6 lg:items-start' : ''}>
      <div>
      {todo.length > 0 ? <div className="rounded-[20px] overflow-hidden mt-4" style={card}>{(shown.length ? shown : todo).map(row)}</div>
        : <p className="rounded-[20px] px-5 py-6 mt-4 text-[15px]" style={{ ...card, color: 'var(--text-muted)' }}>Nothing waiting. When {base.startsWith('/platform') ? 'a club asks PadelTech' : 'a player tells the club'} something, it shows here and you get an alert.</p>}
      </div>
      {done.length > 0 && (<div><h2 className="text-[11.5px] font-black uppercase mt-6 lg:mt-1 mb-2" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)', fontFamily: 'inherit' }}>Sorted lately</h2><div className="rounded-[20px] overflow-hidden" style={card} data-testid="bb-done">{done.map(row)}</div></div>)}
      </div>

      {job && (
        <Sheet title={job.title} sub={[kindLabel(job.kind), job.scope === 'padeltech' ? job.club : job.urgent && !closed ? 'people can’t play' : null].filter(Boolean).join(' · ')} onClose={close} testId="bb-sheet" cancelText="Close"
          action={closed ? undefined : busy === 'sorted' ? 'Saving…' : 'It’s sorted'} onAction={() => act('sorted')} busy={!!busy}>
          <div className="flex items-center gap-2 text-[14px] font-bold mt-3" style={{ color: 'var(--text-primary)' }} data-testid="bb-sheet-status">
            <span aria-hidden className="rounded-full" style={{ width: 9, height: 9, background: DOT[job.status] }} />
            {closed ? `Sorted by ${job.takenBy ?? 'the club'}, ${job.sorted}` : job.status === 'on_it' ? `${job.takenBy ?? 'Someone'} has it, since ${job.taken}` : 'Nobody has it yet'}
          </div>
          <div className="text-[13.5px] mt-1" style={{ color: 'var(--text-muted)' }}>
            Told by {job.people.map((p, i) => <span key={p.id}>{i ? ', ' : ''}<Link href={`/players/${p.id}`} className="font-bold underline" style={{ color: 'var(--text-primary)' }}>{p.name}</Link></span>)} · {job.told}
          </div>
          {job.facts.length > 0 && (
            <div className="rounded-[16px] px-4 py-3 mt-4" style={{ background: 'rgba(212,245,60,.1)', border: '1.5px solid var(--lime-text)' }} data-testid="bb-facts">
              <b className="block text-[14px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Ball Boy already looked</b>
              {job.facts.map(f => <span key={f} className="block text-[13.5px] mt-0.5" style={{ color: 'var(--text-primary)' }}>{f}</span>)}
            </div>
          )}
          <Notes notes={job.notes} />
          {!closed && (job.status === 'new' || job.status === 'seen') && <button type="button" onClick={() => act('take')} disabled={!!busy} className="btn-main w-full mt-4" style={GREY} data-testid="bb-take">{busy === 'take' ? 'Saving…' : 'I’ve got it'}</button>}
          <SheetLabel hint={job.tellers > 1 ? `goes to all ${job.tellers}` : 'if you like'}>Tell them something</SheetLabel>
          <textarea value={reply} onChange={e => setReply(e.target.value)} maxLength={NOTE_MAX} rows={2} aria-label="Your message" placeholder="New strap coming, fixed by tomorrow" data-testid="bb-reply" className="w-full rounded-[16px] px-4 py-3 text-[16px]" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
          <PhotoPick value={photo} onChange={setPhoto} />
          {(reply.trim().length > 1 || photo) && <button type="button" onClick={() => act('reply')} disabled={!!busy} className="btn-main w-full mt-2.5" style={GREY} data-testid="bb-reply-send">{busy === 'reply' ? 'Sending…' : 'Just send this'}</button>}
        </Sheet>
      )}
    </div>
  )
}
