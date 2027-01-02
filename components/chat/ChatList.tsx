'use client'
// The Chats page: one line per game. Who's in it, the last thing said, when the game is, and a lime count of new messages.
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import Avatar from '@/components/ui/Avatar'
import type { ChatRow } from '@/lib/chat-server'
import { namesInLine } from '@/lib/chat'

const COLOURS = ['linear-gradient(160deg,#2f6fd6,#2050ad)', 'linear-gradient(160deg,#2a9464,#1c7048)', 'linear-gradient(160deg,#8a5bd0,#6a3fae)', 'linear-gradient(160deg,#c96a34,#a54f1f)']
// The same person keeps the same colour in every chat.
const colourOf = (id: string) => COLOURS[Array.from(id).reduce((n, c) => n + c.charCodeAt(0), 0) % COLOURS.length]

function Faces({ people }: { people: ChatRow['people'] }) {
  if (people.length < 2) return <span aria-hidden className="shrink-0 grid place-items-center" style={{ width: 48, height: 48 }}><Avatar name={people[0]?.name ?? '?'} photoUrl={people[0]?.photo} size={44} bg={people[0] ? colourOf(people[0].id) : undefined} /></span>
  return (
    <span aria-hidden className="relative shrink-0" style={{ width: 48, height: 48 }}>
      <span className="absolute left-0 top-0"><Avatar name={people[0].name} photoUrl={people[0].photo} size={32} bg={colourOf(people[0].id)} /></span>
      <span className="absolute right-0 bottom-0 rounded-full" style={{ boxShadow: '0 0 0 2.5px var(--bg-surface)' }}><Avatar name={people[1].name} photoUrl={people[1].photo} size={32} bg={colourOf(people[1].id)} /></span>
    </span>
  )
}

export default function ChatList({ chats }: { chats: ChatRow[] }) {
  const router = useRouter()
  // New messages while it's open, and straight away when you come back to it.
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') router.refresh() }
    const t = setInterval(again, 20000)
    document.addEventListener('visibilitychange', again)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', again) }
  }, [router])

  if (!chats.length) return (
    <div className="rounded-[18px] px-5 py-9 text-center" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="chats-empty">
      <p className="text-[16px] font-extrabold" style={{ color: 'var(--text-primary)' }}>No chats yet</p>
      <p className="text-[14px] mt-1 mb-4" style={{ color: 'var(--text-muted)' }}>Each game you share with other players gets its own chat.</p>
      <Link href="/book" className="btn-main btn-main-lime inline-flex" style={{ width: 'auto', padding: '0 22px', borderRadius: 14 }}>Book a court</Link>
    </div>
  )
  return (
    <div className="rounded-[18px] overflow-hidden" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }} data-testid="chats">
      {chats.map((c, k) => {
        const who = namesInLine(c.people.map(p => p.name)) || c.court, fresh = c.unread > 0 && !c.muted
        const said = c.last ? `${c.last.by ? `${c.last.by}: ` : ''}${c.last.body}` : 'No messages yet'
        return (
          <Link key={c.id} href={`/chat/${c.id}`} data-testid="chat-row" data-id={c.id} className="flex items-center gap-3.5 px-4 py-3" style={{ borderTop: k ? '1px solid var(--border)' : undefined, minHeight: 76 }}
            aria-label={`${who}, ${c.day}, ${c.time}. ${said}${c.unread ? `. ${c.unread} new` : ''}`}>
            <Faces people={c.people} />
            <span className="min-w-0 flex-1">
              <span className="block text-[15.5px] font-extrabold truncate leading-snug" style={{ color: 'var(--text-primary)' }}>{who}</span>
              <span className="block text-[14px] truncate leading-snug mt-0.5" style={{ color: fresh ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: fresh ? 700 : 500 }} data-testid="chat-last">{said}</span>
              <span className="block text-[13px] font-bold truncate leading-snug mt-0.5" style={{ color: 'var(--label-blue)' }}>{c.day}, {c.time}</span>
            </span>
            <span className="shrink-0 self-stretch flex flex-col items-end justify-center gap-1.5">
              {c.last && <span className="text-[12.5px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{c.last.ago}</span>}
              {c.muted ? <span className="text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>Muted</span>
                : c.unread > 0 && <span data-testid="chat-new" className="inline-flex items-center justify-center rounded-full text-[12px] font-black" style={{ minWidth: 22, height: 22, padding: '0 6px', background: 'var(--lime)', color: '#14181d' }}>{c.unread > 9 ? '9+' : c.unread}</span>}
            </span>
          </Link>
        )
      })}
    </div>
  )
}
