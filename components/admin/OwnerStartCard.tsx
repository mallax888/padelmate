import Link from 'next/link'
import type { StartPlan } from '@/lib/owner-start'

// On the owner's Money page until the club is up and running: the owner's own part (two or three ticks) and what their
// manager is doing, so the owner can watch without lifting a finger.
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const

function Tick({ done, waiting }: { done: boolean; waiting?: boolean }) {
  return <span aria-hidden className="w-[26px] h-[26px] rounded-full grid place-items-center text-[13px] font-extrabold shrink-0"
    style={waiting ? { background: 'var(--amber-muted)', color: 'var(--busy-amber)' } : done ? { background: '#13834F', color: '#fff' } : { border: '2px solid var(--border)' }}>{waiting ? '…' : done ? '✓' : ''}</span>
}

export default function OwnerStartCard({ plan, links }: { plan: StartPlan; links: Record<string, string> }) {
  const Row = ({ s, href }: { s: StartPlan['yours'][number]; href?: string }) => {
    const inner = <>
      <Tick done={s.done && !s.waiting} waiting={s.waiting} />
      <span className="min-w-0"><span className="block text-[14.5px] font-bold" style={{ color: 'var(--text-primary)' }}>{s.label}</span><span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{s.sub}</span></span>
      {href && !s.done && <span className="ml-auto text-[13px] font-extrabold shrink-0" style={{ color: 'var(--brand-primary-text)' }}>Do it ›</span>}
    </>
    const cls = 'flex items-center gap-3 py-2.5'
    return href && !s.done ? <Link href={href} className={cls} data-testid={`start-${s.key}`}>{inner}</Link> : <div className={cls} data-testid={`start-${s.key}`} data-done={s.done ? 'yes' : 'no'}>{inner}</div>
  }
  return (
    <section className="grid md:grid-cols-2 gap-4 mb-4" data-testid="owner-start">
      <div className="rounded-[20px] px-5 py-4" style={CARD}>
        <div className="text-[16px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Your part</div>
        <div className="flex flex-col" style={{ borderTop: '1px solid var(--border)', marginTop: 8 }}>{plan.yours.map(s => <Row key={s.key} s={s} href={links[s.key]} />)}</div>
        {plan.yoursDone && <p className="text-[13.5px] font-extrabold mt-1" style={{ color: '#13834F' }} data-testid="start-yours-done">That&apos;s it, you&apos;re done. 🎉</p>}
      </div>
      <div className="rounded-[20px] px-5 py-4" style={CARD}>
        <div className="text-[16px] font-extrabold" style={{ color: 'var(--text-primary)' }} data-testid="start-theirs-title">{plan.theirsTitle}</div>
        <div className="flex flex-col" style={{ borderTop: '1px solid var(--border)', marginTop: 8 }}>{plan.theirs.map(s => <Row key={s.key} s={s} />)}</div>
        {links.starter && <Link href={links.starter} className="inline-block mt-1.5 text-[13px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }} data-testid="start-starter-pack">Get your starter pack: poster, launch message, first week ›</Link>}
      </div>
    </section>
  )
}
