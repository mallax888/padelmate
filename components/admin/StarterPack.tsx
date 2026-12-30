'use client'
import { whyNot } from '@/lib/why'
import Slogan from '@/components/ui/Slogan'
import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { copyText } from '@/lib/copy-text'
import ClubPicker from '@/components/ui/ClubPicker'
import Fold from '@/components/ui/Fold'
import { BlueCard, PageHead, Rows, blueWords } from '@/components/ui/PageParts'
import { CHANNELS, launchMessage, type Channel, type Step, type StepKey } from '@/lib/starter-pack'

// The club's starter pack: launch progress, the wall poster, a launch message for players, "Your first week" and (for
// owners) how money works. Everything comes filled in with the club's name and booking link.
const MUTED = { color: 'var(--text-muted)' } as const
const TEXT = { color: 'var(--text-primary)' } as const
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

  const G = (d: ReactNode) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
  // One card of rows on a phone; on a computer each part is a card of its own.
  const part = 'lg:rounded-[18px] lg:border lg:border-[var(--border)] lg:bg-[var(--bg-surface)]'
  return (
    <div className="w-full" data-testid="starter-pack">
      <PageHead title="Your starter pack" sub={`Everything to launch ${venue.name}, ready-made`} />
      {clubs.length > 1 && <ClubPicker choices={clubs} current={venue.slug} hrefPrefix="/admin/starter?venue=" />}
      {/* On a computer: progress, steps and money on the left, poster and message on the right, both ending level. */}
      <div className="lg:grid lg:grid-cols-2 lg:gap-4">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1 lg:row-span-2 lg:flex lg:flex-col">
          <div data-testid="starter-progress" data-done={done}>
            <BlueCard>
              <p className="text-[13.5px] font-bold" style={blueWords}>Your first week</p>
              <div className="text-[28px] font-black leading-tight" style={{ letterSpacing: '-0.03em' }}>{done === steps.length ? 'All done' : `${done} of ${steps.length} done`}</div>
              <div className="h-2 rounded-full mt-2 overflow-hidden" style={{ background: 'rgba(255,255,255,.22)' }}><i className="block h-full rounded-full" style={{ width: `${(done / steps.length) * 100}%`, background: '#d4f53c' }} /></div>
              {next && <a href={next.href} className="btn-main btn-main-lime mt-3.5" style={{ borderRadius: 14, minHeight: 48 }} data-testid="starter-next">Next: {next.title.toLowerCase()}</a>}
            </BlueCard>
          </div>
          <Rows testId="starter-week" className="mt-3 lg:flex-1 lg:flex lg:flex-col lg:[&>*]:flex-auto">
            {steps.map(s => (
              <div key={s.key} className="flex items-center gap-3 pl-3.5 pr-2" style={{ minHeight: 62 }} data-testid={`step-${s.key}`} data-done={s.done ? 'yes' : 'no'}>
                <button type="button" disabled={s.auto || busy === s.key || !ready} onClick={() => tick(s.key, !s.done)} aria-pressed={s.done} aria-label={`${s.title}: ${s.done ? 'done' : 'not done yet'}`} data-testid={`tick-${s.key}`} className="shrink-0 grid place-items-center" style={{ width: 34, height: 44 }}>
                  <span className="grid place-items-center rounded-full text-[13px] font-black" style={{ width: 26, height: 26, ...(s.done ? { background: '#13834F', color: '#fff' } : { border: '2px solid var(--text-subtle)' }) }}>{s.done ? '✓' : ''}</span></button>
                {s.done
                  ? <span className="flex-1 min-w-0 py-2.5"><span className="block text-[14.5px] font-bold" style={TEXT}>{s.title}</span><span className="block text-[12.5px] mt-0.5" style={MUTED}>{s.auto ? 'Done, we spotted it' : 'Done'}</span></span>
                  : <a href={s.href} data-testid={`go-${s.key}`} className="flex-1 min-w-0 flex items-center gap-2 py-2.5"><span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold" style={TEXT}>{s.title}</span><span className="block text-[12.5px] mt-0.5" style={MUTED}>Day {s.day} · {s.sub}</span></span>
                    <span className="hidden sm:inline text-[13px] font-extrabold whitespace-nowrap" style={{ color: 'var(--label-blue)' }}>{s.action}</span><span aria-hidden className="text-[20px] leading-none px-1.5" style={{ color: 'var(--text-subtle)' }}>›</span></a>}
              </div>
            ))}
          </Rows>
        </div>

        <div className="min-w-0 lg:contents">
          <h2 className="lg:hidden text-[16px] font-black px-1 mt-5 mb-2" style={TEXT}>Ready to use</h2>
          <div className="rounded-[18px] overflow-hidden border border-[var(--border)] bg-[var(--bg-surface)] [&>*+*]:border-t [&>*]:border-[var(--border)] lg:contents" data-testid="starter-ready">
            <Fold id="poster" testId="starter-poster" className={`${part} lg:col-start-2 lg:row-start-1`} icon={G(<><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6" /></>)} title="Your poster" sub="Print it in blue, white or desk size">
          <div className="grid gap-4 items-center sm:grid-cols-[140px_1fr]">
            <div className="rounded-[8px] p-3 flex flex-col items-center justify-between text-center w-[140px] mx-auto sm:mx-0" style={{ aspectRatio: '210 / 297', background: '#1b2230', color: '#fff', border: '1px solid rgba(255,255,255,.14)', boxShadow: '0 10px 24px rgba(0,0,0,.25)' }} aria-hidden>
              <div className="text-[10.5px] font-extrabold" style={{ opacity: 0.75 }}>{venue.name}</div>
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
            </Fold>
            <Fold id="launch-message" testId="starter-message" className={`${part} lg:col-start-2 lg:row-start-2 ${money ? 'lg:row-span-2' : ''}`} icon={G(<path d="M4 5h16v11H9l-5 4z" />)} title="Your launch message" sub="For WhatsApp, text, email or Instagram">
          <div className="flex gap-1 rounded-[14px] p-1 mb-3" role="tablist" aria-label="Where you'll send it" style={{ background: 'var(--bg-base)' }}>
            {CHANNELS.map(c => (
              <button key={c.key} type="button" role="tab" aria-selected={channel === c.key} onClick={() => setChannel(c.key)} data-testid={`channel-${c.key}`}
                data-on={channel === c.key ? 'true' : undefined}
                className="wh-seg flex-auto rounded-[11px] px-1.5 text-[13px] font-extrabold whitespace-nowrap" style={{ minHeight: 40, color: 'var(--text-muted)' }}>{c.label}</button>
            ))}
          </div>
          <textarea value={message} onChange={e => setTexts(t => ({ ...t, [channel]: e.target.value }))} rows={channel === 'email' ? 11 : 6} aria-label="Launch message, you can change it"
            className="lg:flex-1 w-full rounded-[14px] p-3.5 text-[13.5px] leading-relaxed" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)', resize: 'vertical' }} data-testid="launch-text" />
          <p className="text-[12.5px] mt-1.5" style={MUTED}>Change anything you like. Tip: add a welcome treat, like a free drink with a first booking.</p>
          <div className="flex gap-2 flex-wrap mt-3">
            <button type="button" onClick={copy} className="rounded-[12px] px-4 text-[14px] font-extrabold" style={LIME} data-testid="copy-launch">Copy message</button>
            {texts[channel] !== undefined && <button type="button" onClick={() => setTexts(t => { const n = { ...t }; delete n[channel]; return n })} className="rounded-[12px] px-4 text-[14px] font-extrabold" style={GHOST}>Undo my changes</button>}
            <Link href={`/players?venue=${encodeURIComponent(venue.slug)}#news`} onClick={() => { try { sessionStorage.setItem('pt-news-draft', message.length <= 500 ? message : launchMessage('whatsapp', { club: venue.name, link })) } catch {} }} className="rounded-[12px] px-4 inline-flex items-center text-[14px] font-extrabold" style={GHOST} data-testid="send-to-players">Send to my player list</Link>
          </div>
            </Fold>
            {money && (
              <Fold id="how-money-works" testId="starter-money" className={`${part} lg:col-start-1 lg:row-start-3`} icon={G(<path d="M12 3v18M16 7H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H7" />)} title="How money works" sub="What you pay, and when it arrives. Investors only">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3 text-center">
              {([['Player pays', money.paid, false], ['PadelTech fee', money.fee, false], ['Stripe card fee*', money.stripe, false], ['Your bank', money.toClub, true]] as const).map(([l, v, mine]) => (
                <div key={l} className="rounded-[14px] px-2 py-3 min-w-0" style={mine ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' } : { background: 'var(--bg-raised)' }}>
                  <div className="text-[12px] font-bold whitespace-nowrap" style={mine ? { opacity: 0.8 } : MUTED}>{l}</div><div className="text-[19px] price-figure mt-0.5 whitespace-nowrap" style={mine ? undefined : TEXT} data-testid={mine ? 'money-to-club' : undefined}>{v}</div>
                </div>
              ))}
            </div>
            {([['Your PadelTech fee', money.feeText], ['When it arrives', 'Every few working days, straight from Stripe'], ['Refunded in full?', 'Our fee is refunded too'], ['Every month', 'A fee statement you can download'], ['Fee changes', "Always at least 30 days' notice"]] as const).map(([k, v]) => (
              <div key={k} className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-3 py-2.5 text-[13.5px]" style={{ borderTop: '1px solid var(--border)' }}><span className="sm:shrink-0 sm:whitespace-nowrap" style={MUTED}>{k}</span><b className="sm:text-right" style={TEXT}>{v}</b></div>
            ))}
            <p className="text-[12.5px] mt-2" style={MUTED}>* Stripe&apos;s fee is roughly what a standard card costs; your fee statement shows the exact amounts. <Link href={`/admin/fees?venue=${encodeURIComponent(venue.slug)}`} className="underline">Fee statement</Link></p>
              </Fold>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
