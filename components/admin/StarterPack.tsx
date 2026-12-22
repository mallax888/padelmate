'use client'
import { whyNot } from '@/lib/why'
import Slogan from '@/components/ui/Slogan'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { copyText } from '@/lib/copy-text'
import ClubPicker from '@/components/ui/ClubPicker'
import { CHANNELS, launchMessage, progressLine, type Channel, type Step, type StepKey } from '@/lib/starter-pack'

// The club's starter pack: launch progress, the wall poster, a launch message for players, "Your first week" and (for
// owners) how money works. Everything comes filled in with the club's name and booking link.
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const MUTED = { color: 'var(--text-muted)' } as const
const TEXT = { color: 'var(--text-primary)' } as const
const KICK = { letterSpacing: '0.12em', color: 'var(--text-subtle)' } as const
const GHOST = { minHeight: 42, border: '1.5px solid var(--border)', color: 'var(--text-primary)' } as const
const LIME = { minHeight: 42, background: '#d4f53c', color: '#17240a' } as const

export type MoneyExample = { paid: string; fee: string; stripe: string; toClub: string; feeText: string }

export default function StarterPack({ clubs, venue, link, short, qrSvg, live, posters, steps, money, ready }: {
  clubs: { slug: string; name: string }[]; venue: { slug: string; name: string }; link: string; short: string; qrSvg: string; live: boolean
  posters: { dark: string; light: string; a5: string; desk: string }; steps: Step[]; money: MoneyExample | null; ready: boolean
}) {
  const router = useRouter()
  const [channel, setChannel] = useState<Channel>('whatsapp')
  const [texts, setTexts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<StepKey | null>(null)
  const message = texts[channel] ?? launchMessage(channel, { club: venue.name, link })
  const done = steps.filter(s => s.done).length
  const next = steps.find(s => !s.done)

  async function tick(step: StepKey, isDone = true, quiet = false) {
    if (!ready) return
    setBusy(step)
    try {
      const res = await fetch('/api/admin/starter-pack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: venue.slug, step, done: isDone }) })
      if (!res.ok && !quiet) toast.error((await res.json().catch(() => ({}))).error ?? 'Could not save.')
      router.refresh()
    } finally { setBusy(null) }
  }
  const copy = async () => {
    if (await copyText(message)) toast.success('Copied. Paste it into your group chat.')
    else window.prompt('Copy this message:', message)
    void tick('message', true, true)
  }
  const open = (href: string, step: StepKey) => { window.open(href, '_blank', 'noopener'); void tick(step, true, true) }

  return (
    <div className="w-full" data-testid="starter-pack">
      <h1 className="text-2xl font-semibold">Your starter pack</h1>
      <p className="text-sm mt-1 mb-4" style={MUTED}>Everything to launch {venue.name}, ready-made with your club&apos;s name and booking link.</p>
      {clubs.length > 1 && <ClubPicker choices={clubs} current={venue.slug} hrefPrefix="/admin/starter?venue=" />}

      <section className="rounded-[20px] p-5 mb-4 flex items-center gap-4 flex-wrap" style={CARD} data-testid="starter-progress" data-done={done}>
        <div className="flex-1 min-w-[220px]">
          <div className="text-[11px] font-extrabold uppercase" style={KICK}>Launch progress</div>
          <div className="text-[18px] font-extrabold mt-1" style={TEXT}>{progressLine(done, steps.length)}</div>
          <div className="h-2 rounded-full mt-2.5 overflow-hidden" style={{ background: 'var(--bg-raised)' }}><i className="block h-full rounded-full" style={{ width: `${(done / steps.length) * 100}%`, background: 'var(--brand-primary)' }} /></div>
        </div>
        {next && <a href={next.href} className="rounded-[12px] px-4 inline-flex items-center text-[14px] font-extrabold" style={LIME} data-testid="starter-next">Next: {next.title.toLowerCase()}</a>}
      </section>

      <div className="grid lg:grid-cols-2 gap-4">
        <section id="poster" className="rounded-[20px] p-5 scroll-mt-24" style={CARD} data-testid="starter-poster">
          <div className="text-[11px] font-extrabold uppercase" style={KICK}>1 · For the club wall</div>
          <h2 className="text-[18px] font-extrabold mt-1" style={{ ...TEXT, border: 0, padding: 0 }}>Your poster</h2>
          <div className="grid gap-4 mt-3 items-center sm:grid-cols-[140px_1fr]">
            <div className="rounded-[8px] p-3 flex flex-col items-center justify-between text-center w-[140px] mx-auto sm:mx-0" style={{ aspectRatio: '210 / 297', background: '#1b2230', color: '#fff', border: '1px solid rgba(255,255,255,.14)', boxShadow: '0 10px 24px rgba(0,0,0,.25)' }} aria-hidden>
              <div className="text-[9px] font-extrabold" style={{ letterSpacing: '.1em', opacity: 0.75 }}>{venue.name.toUpperCase()}</div>
              <div className="text-[10px] font-black leading-tight whitespace-nowrap" style={{ letterSpacing: '-0.02em' }}><Slogan /></div>
              <div className="bg-white rounded-[6px] p-1.5 w-[70px] h-[70px]" dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <div className="text-[7.5px]" style={{ opacity: 0.7 }}>{short}</div>
            </div>
            <div>
              <p className="text-[13.5px] leading-relaxed" style={MUTED}>Players scan the code, pick a time and pay their share. Put one by the desk, one on the court gate and one in the changing rooms.</p>
              {!live && <p className="text-[12.5px] mt-2 font-bold" style={{ color: 'var(--busy-amber)' }} data-testid="poster-not-live">Your poster prints once your club is switched on for bookings.</p>}
              <div className="flex gap-2 flex-wrap mt-3">
                <button type="button" {...whyNot(!live && 'Your poster prints once your club is switched on for bookings', () => open(posters.dark, 'poster'))} className="rounded-[12px] px-4 text-[14px] font-extrabold" style={LIME} data-testid="print-poster">Print A4 poster</button>
                <button type="button" {...whyNot(!live && 'Your poster prints once your club is switched on for bookings', () => open(posters.light, 'poster'))} className="rounded-[12px] px-4 text-[14px] font-extrabold" style={GHOST} data-testid="print-poster-light">White poster</button>
                <button type="button" {...whyNot(!live && 'Your poster prints once your club is switched on for bookings', () => open(posters.a5, 'poster'))} className="rounded-[12px] px-4 text-[14px] font-extrabold" style={GHOST} data-testid="print-desk-card">Desk card (A5)</button>
                <a href={posters.desk} target="_blank" rel="noreferrer" className="rounded-[12px] px-4 inline-flex items-center text-[14px] font-extrabold" style={GHOST} data-testid="print-desk-guide">Desk guide</a>
              </div>
            </div>
          </div>
        </section>

        <section id="launch-message" className="rounded-[20px] p-5 scroll-mt-24" style={CARD} data-testid="starter-message">
          <div className="text-[11px] font-extrabold uppercase" style={KICK}>2 · Tell your players</div>
          <h2 className="text-[18px] font-extrabold mt-1" style={{ ...TEXT, border: 0, padding: 0 }}>Your launch message</h2>
          <div className="flex gap-1.5 flex-wrap my-3" role="tablist" aria-label="Where you'll send it">
            {CHANNELS.map(c => (
              <button key={c.key} type="button" role="tab" aria-selected={channel === c.key} onClick={() => setChannel(c.key)} data-testid={`channel-${c.key}`}
                className="rounded-full px-3 py-1.5 text-[12.5px] font-extrabold" style={channel === c.key ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)' } : { background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>{c.label}</button>
            ))}
          </div>
          <textarea value={message} onChange={e => setTexts(t => ({ ...t, [channel]: e.target.value }))} rows={channel === 'email' ? 11 : 6} aria-label="Launch message, you can change it"
            className="w-full rounded-[14px] p-3.5 text-[13.5px] leading-relaxed" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)', resize: 'vertical' }} data-testid="launch-text" />
          <p className="text-[12px] mt-1.5" style={{ color: 'var(--text-subtle)' }}>Change anything you like. Tip: add a welcome treat, like a free drink with a first booking.</p>
          <div className="flex gap-2 flex-wrap mt-3">
            <button type="button" onClick={copy} className="rounded-[12px] px-4 text-[14px] font-extrabold" style={LIME} data-testid="copy-launch">Copy message</button>
            {texts[channel] !== undefined && <button type="button" onClick={() => setTexts(t => { const n = { ...t }; delete n[channel]; return n })} className="rounded-[12px] px-4 text-[14px] font-extrabold" style={GHOST}>Undo my changes</button>}
            <Link href="/players" className="rounded-[12px] px-4 inline-flex items-center text-[14px] font-extrabold" style={GHOST} data-testid="send-to-players">Send to my player list</Link>
          </div>
        </section>

        <section className="rounded-[20px] p-5" style={CARD} data-testid="starter-week">
          <div className="text-[11px] font-extrabold uppercase" style={KICK}>3 · The plan</div>
          <h2 className="text-[18px] font-extrabold mt-1" style={{ ...TEXT, border: 0, padding: 0 }}>Your first week</h2>
          <div className="mt-2">
            {steps.map(s => (
              <div key={s.key} className="grid items-center gap-3 py-2.5 grid-cols-[40px_28px_1fr] sm:grid-cols-[48px_30px_1fr_auto]" style={{ borderTop: '1px solid var(--border)' }} data-testid={`step-${s.key}`} data-done={s.done ? 'yes' : 'no'}>
                <span className="text-[11.5px] font-extrabold" style={{ color: 'var(--text-subtle)' }}>DAY {s.day}</span>
                <button type="button" disabled={s.auto || busy === s.key || !ready} onClick={() => tick(s.key, !s.done)} aria-pressed={s.done} aria-label={`${s.title}: ${s.done ? 'done' : 'not done yet'}`} data-testid={`tick-${s.key}`}
                  className="w-[26px] h-[26px] rounded-full grid place-items-center text-[13px] font-extrabold" style={s.done ? { background: '#13834F', color: '#fff' } : { border: '2px solid var(--text-subtle)' }}>{s.done ? '✓' : ''}</button>
                <span className="min-w-0"><span className="block text-[14.5px] font-bold" style={TEXT}>{s.title}</span><span className="block text-[12.5px]" style={MUTED}>{s.auto ? 'Done, we spotted it' : s.sub}</span>
                  {!s.done && <a href={s.href} className="sm:hidden inline-block mt-1 text-[12.5px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>{s.action} ›</a>}</span>
                {!s.done && <a href={s.href} className="hidden sm:inline text-[12.5px] font-extrabold whitespace-nowrap" style={{ color: 'var(--brand-primary-text)' }} data-testid={`go-${s.key}`}>{s.action} ›</a>}
              </div>
            ))}
          </div>
        </section>

        {money && (
          <section className="rounded-[20px] p-5" style={CARD} data-testid="starter-money">
            <div className="flex items-center gap-2"><span className="text-[11px] font-extrabold uppercase" style={KICK}>4 · For the investor</span><span className="text-[10.5px] font-extrabold rounded-full px-2 py-0.5" style={{ background: 'var(--amber-muted)', color: 'var(--busy-amber)' }}>Investors only</span></div>
            <h2 className="text-[18px] font-extrabold mt-1" style={{ ...TEXT, border: 0, padding: 0 }}>How money works</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-3 text-center">
              {([['Player pays', money.paid, false], ['PadelTech fee', money.fee, false], ['Stripe card fee*', money.stripe, false], ['Your bank', money.toClub, true]] as const).map(([l, v, mine]) => (
                <div key={l} className="rounded-[14px] px-2 py-3 min-w-0" style={mine ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' } : { background: 'var(--bg-raised)' }}>
                  <div className="text-[12px] font-bold whitespace-nowrap" style={mine ? { opacity: 0.8 } : MUTED}>{l}</div><div className="text-[19px] price-figure mt-0.5 whitespace-nowrap" style={mine ? undefined : TEXT} data-testid={mine ? 'money-to-club' : undefined}>{v}</div>
                </div>
              ))}
            </div>
            {([['Your PadelTech fee', money.feeText], ['When it arrives', 'Every few working days, straight from Stripe'], ['Refunded in full?', 'Our fee is refunded too'], ['Every month', 'A fee statement you can download'], ['Fee changes', "Always at least 30 days' notice"]] as const).map(([k, v]) => (
              <div key={k} className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-3 py-2.5 text-[13.5px]" style={{ borderTop: '1px solid var(--border)' }}><span className="sm:shrink-0 sm:whitespace-nowrap" style={MUTED}>{k}</span><b className="sm:text-right" style={TEXT}>{v}</b></div>
            ))}
            <p className="text-[11.5px] mt-2" style={{ color: 'var(--text-subtle)' }}>* Stripe&apos;s fee is roughly what a standard card costs; your fee statement shows the exact amounts. <Link href={`/admin/fees?venue=${encodeURIComponent(venue.slug)}`} className="underline">Fee statement</Link></p>
          </section>
        )}
      </div>
    </div>
  )
}
