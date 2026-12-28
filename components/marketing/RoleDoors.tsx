'use client'
import Slogan from '@/components/ui/Slogan'
import Glyph, { type GlyphName } from '@/components/ui/Glyph'
import { useState } from 'react'
import Link from 'next/link'

// The front page's two doors: Player and Club owner. Tap one and it opens to show what's in it for you, the main
// button, and a peek at the screen you'll land on. Managers don't get a door: their owner invites them.
type Door = 'player' | 'owner'
const DOORS: Record<Door, {
  icon: GlyphName; label: string; one: string; colour: string; tint: string; ink: string
  title: string; lead: string; ticks: string[]; go: { text: string; href: string }; alt: { text: string; href: string }; small: string
}> = {
  player: {
    icon: 'racket', label: 'PLAYER', one: 'Book a court. Find a game.', colour: '#d4f53c', tint: 'rgba(95,160,255,.18)', ink: '#17240a',
    title: 'BOOK. PLAY. CONNECT.', lead: 'Free for players. Pay your share only, no chasing mates for money.',
    ticks: ['See every free court near you, live', 'Find a game at your level', 'Split the bill: everyone pays their bit', 'Reminders by text, so nobody forgets'],
    go: { text: 'Sign up free', href: '/auth/signup' }, alt: { text: 'Log in', href: '/auth/login' }, small: 'Takes 30 seconds. Apple Pay and Google Pay welcome.',
  },
  owner: {
    icon: 'trend', label: 'CLUB INVESTOR', one: 'Bring your club. Watch it make money.', colour: '#d4f53c', tint: 'rgba(95,160,255,.18)', ink: '#17240a',
    title: 'Know your club is making money', lead: 'One number that matters, every day. Paid straight to your bank by Stripe.',
    ticks: ['Two jobs for you: connect your bank, invite your manager', 'Your manager sets up courts, hours and prices', 'See money in today, this week, this month', 'Ideas to fill quiet hours, sent to you'],
    go: { text: 'Start your club', href: '/club' }, alt: { text: 'Investor log in', href: '/club/login' }, small: 'About 5 minutes for you. No monthly fee: we only earn when you do.',
  },
}

function Peek({ door }: { door: Door }) {
  const card = { background: '#fff', borderRadius: 16, padding: 14, marginTop: 10, border: '1px solid rgba(15,21,28,.08)' } as const
  const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13.5, padding: '6px 0' } as const
  const head = { fontSize: 11, fontWeight: 800, letterSpacing: '.1em', color: '#6b7480', textTransform: 'uppercase' } as const
  if (door === 'player') {
    const slots = [['5:00', 'x'], ['5:30', ''], ['6:00', 's'], ['6:30', ''], ['7:00', ''], ['7:30', 'x'], ['8:00', ''], ['8:30', '']]
    return (<>
      <div style={head}>Book a court · Tonight</div>
      <div style={card}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 7 }}>
          {slots.map(([t, k]) => <span key={t} style={{ textAlign: 'center', fontWeight: 800, fontSize: 13, padding: '9px 0', borderRadius: 10, ...(k === 'x' ? { background: '#eef0f3', color: '#a3aab3', textDecoration: 'line-through' } : k === 's' ? { background: '#1F5FB5', color: '#fff' } : { background: '#E8F1FD', color: '#1F5FB5' }) }}>{t}</span>)}
        </div>
      </div>
      <div style={card}>
        <div style={row}><b>Court 2 · 6:00–7:30</b><span style={{ fontSize: 12, fontWeight: 800, padding: '4px 9px', borderRadius: 99, background: '#E3F6EC', color: '#13834F' }}>4 players</span></div>
        <div style={{ ...row, borderTop: '1px solid rgba(15,21,28,.07)' }}><span>Your share</span><b>$16.00</b></div>
      </div>
    </>)
  }
  return (<>
    <div style={head}>Your money · This week</div>
    <div style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><span style={{ fontSize: 30, fontWeight: 800 }}>$4,820</span><span style={{ color: '#13834F', fontWeight: 800, fontSize: 13 }}>▲ 12% on last week</span></div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 60, marginTop: 10 }}>{[38, 52, 44, 60, 72, 95, 80].map((h, i) => <i key={i} style={{ flex: 1, height: `${h}%`, borderRadius: '6px 6px 3px 3px', background: '#1F5FB5' }} />)}</div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#6b7480', marginTop: 5 }}>{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <span key={d}>{d}</span>)}</div>
    </div>
    <div style={card}>
      <div style={row}><span>Busiest</span><b>Sat 9–11am</b></div>
      <div style={{ ...row, borderTop: '1px solid rgba(15,21,28,.07)' }}><span>Idea</span><span style={{ textAlign: 'right' }}>Tue 2pm is quiet: try 20% off</span></div>
    </div>
  </>)
}

export default function RoleDoors() {
  const [open, setOpen] = useState<Door | null>(null)
  const panel = (k: Door, phone: boolean) => {
    const d = DOORS[k]
    return (
      <div className={phone ? 'grid md:hidden' : 'hidden md:grid'} data-testid={`door-open-${k}${phone ? '-phone' : ''}`}
        style={{ textAlign: 'left', borderRadius: phone ? '0 0 22px 22px' : 24, padding: phone ? '18px 16px' : 26, marginTop: phone ? -2 : 16, gridTemplateColumns: phone ? '1fr' : '1.05fr 1fr', gap: phone ? 16 : 26,
          background: 'rgba(255,255,255,.06)', border: '2px solid rgba(95,160,255,.6)', borderTop: phone ? 'none' : undefined }}>
        <div>
          <h2 style={{ fontSize: phone ? 20 : 24, fontWeight: 800, margin: 0, color: 'var(--ink)', border: 'none', padding: 0 }}>{d.title === 'BOOK. PLAY. CONNECT.' ? <Slogan /> : d.title}</h2>
          <p style={{ opacity: 0.75, margin: '6px 0 16px', fontSize: 15 }}>{d.lead}</p>
          <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 20px', display: 'flex', flexDirection: 'column', gap: 9 }}>
            {d.ticks.map(t => <li key={t} style={{ fontSize: 15, display: 'flex', gap: 10 }}><span style={{ color: '#34D399', fontWeight: 800 }}>✓</span>{t}</li>)}
          </ul>
          <Link href={d.go.href} data-testid={`door-go-${k}`} style={{ display: 'block', textAlign: 'center', fontWeight: 800, padding: 15, borderRadius: 14, fontSize: 15.5, background: d.colour, color: d.ink }}>{d.go.text}</Link>
          <Link href={d.alt.href} style={{ display: 'block', textAlign: 'center', fontWeight: 800, padding: 15, borderRadius: 14, fontSize: 15.5, marginTop: 10, border: '1.5px solid rgba(255,255,255,.14)', color: 'var(--ink)' }}>{d.alt.text}</Link>
          <p style={{ fontSize: 13, opacity: 0.6, marginTop: 12, textAlign: 'center' }}>{d.small}</p>
          {k === 'owner' && <Link href="/club/calculator" data-testid="door-calculator" style={{ display: 'block', textAlign: 'center', fontWeight: 800, fontSize: 14, marginTop: 6, color: 'var(--lime)' }}>What could PadelTech earn your club? Try the calculator ›</Link>}
        </div>
        <div style={{ alignSelf: 'start', borderRadius: 20, background: '#F1F3F6', color: '#0F151C', padding: 16, boxShadow: '0 20px 50px rgba(0,0,0,.35)' }}><Peek door={k} /></div>
      </div>
    )
  }
  const door = (k: Door) => {
    const d = DOORS[k], on = open === k
    return (
      <button key={k} type="button" aria-expanded={on} onClick={() => setOpen(on ? null : k)} data-testid={`door-${k}`}
        className="grid md:block items-center text-left w-full"
        style={{ position: 'relative', gridTemplateColumns: '48px 1fr', columnGap: 14, borderRadius: 22, padding: '18px 18px', cursor: 'pointer', transition: 'transform .2s, opacity .2s',
          // Both doors look the same: a blue ring with a soft blue glow (a touch stronger once open).
          background: on ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.05)', border: '2px solid #5FA0FF',
          boxShadow: on ? '0 0 0 5px rgba(95,160,255,.26), 0 16px 40px -14px rgba(95,160,255,.7)' : '0 0 0 4px rgba(95,160,255,.18), 0 14px 34px -14px rgba(95,160,255,.55)',
          opacity: open && !on ? 0.6 : 1, color: 'var(--ink)' }}>
        <span aria-hidden className="md:mb-3.5" style={{ width: 48, height: 48, borderRadius: 14, display: 'grid', placeItems: 'center', fontSize: 24, background: d.tint, gridRow: 'span 2', border: '1.5px solid #5FA0FF', boxShadow: '0 0 0 4px rgba(95,160,255,.16), 0 0 18px rgba(95,160,255,.55)' }}><Glyph name={d.icon} style={{ color: '#d4f53c' }} /></span>
        <span className="block text-[20px] md:text-[26px]" style={{ fontWeight: 800, letterSpacing: '.06em' }}>{d.label}</span>
        <span className="block" style={{ opacity: 0.7, fontSize: 14.5, marginTop: 2 }}>{d.one}</span>
        <span aria-hidden style={{ position: 'absolute', right: 16, top: 22, width: 30, height: 30, borderRadius: '50%', display: 'grid', placeItems: 'center', border: '1px solid rgba(255,255,255,.14)', fontSize: 13, transform: on ? 'rotate(180deg)' : 'none' }}>▾</span>
      </button>
    )
  }
  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <div className="grid md:grid-cols-2 gap-2.5 md:gap-4">
        {(['player', 'owner'] as const).map(k => <div key={k}>{door(k)}{open === k && panel(k, true)}</div>)}
      </div>
      {open && panel(open, false)}
      <p className="note-under" style={{ color: 'inherit', opacity: 0.75 }} data-testid="staff-line">Work at a club? <Link href="/club/login" style={{ textDecoration: 'underline', fontWeight: 800 }}>Log in</Link>, or open the invite link your club sent you.</p>
    </div>
  )
}
