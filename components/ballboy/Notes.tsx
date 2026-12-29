// What's been said about a job, oldest first: the person, their words and their photo.
import type { Note } from '@/lib/ball-boy-server'

export default function Notes({ notes }: { notes: Note[] }) {
  if (!notes.length) return null
  return (
    <div className="flex flex-col gap-2.5 mt-4" data-testid="bb-notes">
      {notes.map(n => (
        <div key={n.id} className="rounded-[16px] px-4 py-3" style={n.fromClub ? { background: 'rgba(59,130,246,.14)', border: '1px solid rgba(91,155,255,.45)' } : { background: 'var(--bg-raised)', border: '1px solid var(--border)' }}>
          <div className="flex items-baseline justify-between gap-3"><b className="text-[13.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{n.who}</b><span className="text-[12px] shrink-0" style={{ color: 'var(--text-muted)' }}>{n.when}</span></div>
          {n.body && <p className="text-[14.5px] mt-0.5 leading-snug whitespace-pre-line break-words" style={{ color: 'var(--text-primary)' }}>{n.body}</p>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {n.photo && <a href={`/api/ball-boy/photo/${n.id}`} target="_blank" rel="noreferrer"><img src={`/api/ball-boy/photo/${n.id}`} alt={`Photo from ${n.who}`} className="rounded-[12px] mt-2 max-h-[220px] w-auto max-w-full" data-testid="bb-note-photo" /></a>}
        </div>
      ))}
    </div>
  )
}
