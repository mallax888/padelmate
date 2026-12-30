'use client'
// Padel Wallet (look A): one big balance, Book and Send to a mate, packs if the club sells them, then what happened.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import Avatar from '@/components/ui/Avatar'
import PayButton from '@/components/ui/PayButton'
import PickRow from '@/components/wallet/PickRow'
import Sheet, { SheetLabel } from '@/components/ui/Sheet'
import { HERO_BG, LIME } from '@/components/ui/PageHero'
import { AddGiftCode } from '@/components/gift/GiftWallet'
import { BallIcon, GiftIcon, SendIcon, SwapIcon, WalletIcon } from '@/components/ui/Icons'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { shortMoney, type Pack } from '@/lib/wallet'
import type { WalletEntry } from '@/lib/wallet-server'

type Club = { slug: string; name: string; cents: number; expiresOn: string | null; currency: CurrencyCode; packs: Pack[] }
type Mate = { id: string; name: string }
const ICON: Record<WalletEntry['kind'], (p: { size?: number }) => JSX.Element> = { gift: GiftIcon, reward: GiftIcon, mate: GiftIcon, pack: WalletIcon, cancel: SwapIcon, change: SwapIcon, sent: SendIcon, game: BallIcon, expired: WalletIcon }
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const, MUTED = { color: 'var(--text-muted)' } as const
const nice = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NZ', { timeZone: iso.length === 10 ? 'UTC' : 'Pacific/Auckland', ...o }).format(new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso))
// "Dec 2029", or the day itself once it is close.
const until = (iso: string) => nice(iso, Date.parse(iso) - Date.now() < 60 * 86400000 ? { day: 'numeric', month: 'short' } : { month: 'short', year: 'numeric' })
const head = 'text-[13px] font-extrabold'

export default function WalletView({ clubs, history, mates }: { clubs: Club[]; history: WalletEntry[]; mates: Mate[] }) {
  const router = useRouter(), params = useSearchParams()
  const [slug, setSlug] = useState(clubs[0]?.slug ?? ''), [open, setOpen] = useState<'pack' | 'send' | null>(null)
  const club = clubs.find(c => c.slug === slug) ?? clubs[0], others = clubs.filter(c => c !== club)
  const money = (cents: number, c: CurrencyCode) => shortMoney(formatPrice(cents / 100, c))
  // Back from paying for a pack. The credit lands a moment after the payment, so the page looks again.
  useEffect(() => {
    if (params.get('pack') !== 'done') return
    toast.success('Paid. Your pack is in your wallet.', { id: 'pack-done' })
    router.replace('/wallet'); const t = setTimeout(() => router.refresh(), 1500)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (!club) return (
    <div data-testid="wallet-empty">
      <section className="rounded-[24px] p-5 text-white" style={{ background: HERO_BG }}><h1 className="text-[30px] font-black" style={{ letterSpacing: '-0.03em', color: '#fff', border: 'none', padding: 0 }}>Padel Wallet<span style={{ color: LIME }}>.</span></h1><p className="text-[14px] mt-2" style={{ color: '#d6e4ff' }}>Credit to play with. Gift cards and money back from bookings show up here.</p></section>
      <CodeBox />
    </div>
  )
  const best = club.packs.reduce<Pack | null>((b, p) => (!b || p.creditCents - p.payCents > b.creditCents - b.payCents ? p : b), null)
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:gap-x-6 lg:gap-y-4 lg:grid-rows-[auto_1fr] lg:items-start">
      <div>
        <section className="rounded-[24px] p-5 text-white" style={{ background: HERO_BG, boxShadow: 'var(--shadow-float)' }} data-testid="wallet-hero">
          <h1 className={head} style={{ color: '#cfe0ff', border: 'none', padding: 0, fontFamily: 'inherit' }}>Padel Wallet</h1>
          <div className="text-[56px] font-black leading-none mt-2" style={{ letterSpacing: '-0.03em' }} data-testid="wallet-balance">{money(club.cents, club.currency)}<span style={{ color: LIME }}>.</span></div>
          <div className="text-[14px] mt-1.5" style={{ color: '#dbe7ff' }}>{club.name}{club.cents > 0 && club.expiresOn ? ` · good until ${until(club.expiresOn)}` : ''}</div>
          <div className={`grid gap-2.5 mt-4 ${club.cents >= 100 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <Link href={`/book?club=${club.slug}`} className="btn-main btn-main-lime" style={{ borderRadius: 14, minHeight: 48 }} data-testid="wallet-book"><BallIcon size={18} />Book</Link>
            {club.cents >= 100 && <button type="button" onClick={() => setOpen('send')} data-testid="wallet-send" className="rounded-[14px] inline-flex items-center justify-center gap-1.5 min-[350px]:gap-2 text-[13px] min-[350px]:text-[14.5px] font-extrabold whitespace-nowrap" style={{ minHeight: 48, background: 'rgba(255,255,255,.16)', color: '#ffffff' }}><SendIcon size={17} />Send to a mate</button>}
          </div>
        </section>
        {best && (
          <button type="button" onClick={() => setOpen('pack')} data-testid="wallet-packs" className="w-full flex items-center gap-3 rounded-[18px] p-3.5 mt-3 text-left" style={{ background: 'rgba(212,245,60,.1)', border: '1.5px solid var(--lime-text)' }}>
            <span aria-hidden className="shrink-0 grid place-items-center rounded-[13px] text-white" style={{ width: 42, height: 42, background: 'linear-gradient(165deg,#2f6fd6,#1d3f8d)' }}><WalletIcon size={21} /></span>
            <span className="flex-1 min-w-0"><span className="block text-[15.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Get a pack</span><span className="block text-[12.5px] mt-0.5" style={MUTED}>Pay {money(best.payCents, club.currency)}, play with {money(best.creditCents, club.currency)}</span></span>
            <span aria-hidden className="text-[22px] font-extrabold" style={{ color: 'var(--lime-text)' }}>›</span>
          </button>
        )}
        {others.length > 0 && (
          <div className="mt-5" data-testid="wallet-others">
            <div className={head} style={{ ...MUTED }}>Other clubs</div>
            {others.map(c => (
              <button key={c.slug} type="button" onClick={() => { setSlug(c.slug); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className="w-full flex items-center justify-between gap-3 rounded-[16px] px-4 py-3 mt-2 text-left" style={CARD}>
                <span className="min-w-0"><span className="block text-[15px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{c.name}</span>{c.cents > 0 && c.expiresOn && <span className="block text-[12.5px]" style={MUTED}>Good until {until(c.expiresOn)}</span>}</span>
                <span className="text-[22px] font-black shrink-0" style={{ color: 'var(--text-primary)' }}>{money(c.cents, c.currency)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {/* On a computer the code box sits under the blue card, so a long list of what happened never pushes it down. */}
      <div className="lg:col-start-2 lg:row-start-1 lg:row-span-2">
        <div className={`${head} mt-6 lg:mt-1 mb-1`} style={{ ...MUTED }}>What happened</div>
        {history.length === 0
          ? <p className="text-[13.5px] leading-relaxed" style={MUTED}>Nothing yet. Gift cards, packs and money back from bookings show here, and so does every game you spend them on.</p>
          : <div data-testid="wallet-history">{history.map((h, k) => {
              const Icon = ICON[h.kind], c = clubs.find(x => x.slug === h.slug), cur = c?.currency ?? club.currency
              return (
                <div key={h.id} className="flex items-center gap-3 py-2.5" style={k ? { borderTop: '1px solid var(--border)' } : undefined} data-testid="wallet-row" data-kind={h.kind}>
                  <span aria-hidden className="shrink-0 grid place-items-center rounded-[11px]" style={{ width: 36, height: 36, background: 'var(--bg-raised)', color: 'var(--text-primary)' }}><Icon size={17} /></span>
                  <span className="flex-1 min-w-0"><span className="block text-[14px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{h.title}</span><span className="block text-[12px] truncate" style={MUTED}>{nice(h.at, { weekday: 'short', day: 'numeric', month: 'short' })}{clubs.length > 1 && c ? ` · ${c.name}` : ''}</span></span>
                  <span className="text-[15px] font-black shrink-0" style={{ color: h.cents > 0 ? 'var(--go-text)' : 'var(--text-primary)' }}>{h.cents > 0 ? '+' : '−'}{money(Math.abs(h.cents), cur)}</span>
                </div>
              )
            })}</div>}
      </div>
      <div className="lg:col-start-1 lg:row-start-2"><CodeBox /></div>
      {open === 'pack' && <PackSheet club={club} onClose={() => setOpen(null)} />}
      {open === 'send' && <SendSheet club={club} mates={mates} onClose={() => setOpen(null)} />}
    </div>
  )
}

function CodeBox() {
  return (
    <div className="rounded-[18px] p-4 mt-6 lg:mt-0" style={CARD} data-testid="wallet-code">
      <div className="text-[14.5px] font-extrabold mb-2.5" style={{ color: 'var(--text-primary)' }}>Have a gift card code?</div>
      <AddGiftCode />
      <Link href="/gift" className="inline-block text-[13px] font-extrabold mt-3" style={{ color: 'var(--label-blue)' }}>Give someone a gift card ›</Link>
    </div>
  )
}

function PackSheet({ club, onClose }: { club: Club; onClose: () => void }) {
  const [id, setId] = useState((club.packs[Math.floor(club.packs.length / 2)] ?? club.packs[0])?.id), [busy, setBusy] = useState(false)
  const pack = club.packs.find(p => p.id === id), money = (c: number) => shortMoney(formatPrice(c / 100, club.currency))
  async function pay() {
    setBusy(true)
    const res = await fetch('/api/wallet/packs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ packId: id }) }).catch(() => null), d = res ? await res.json().catch(() => ({})) : {}
    if (d.url) { window.location.href = d.url; return }
    setBusy(false); toast.error(d.error ?? 'Could not open the payment. Check your connection and try again.')
  }
  return (
    <Sheet title="Pay less, play more" sub={`For any court, any time, at ${club.name}.`} onClose={onClose} testId="pack-sheet">
      <div role="radiogroup" aria-label="Pick a pack" className="mt-3">
        {club.packs.map(p => <PickRow key={p.id} on={p.id === id} onClick={() => setId(p.id)} testId="pack-row"
          title={<><span className="text-[22px] font-black" style={{ letterSpacing: '-0.02em' }}>{money(p.creditCents)}</span> <span className="text-[13px] font-bold" style={MUTED}>to spend</span></>} sub={`You pay ${money(p.payCents)}`}
          extra={p.creditCents > p.payCents ? <span className="text-[13px] font-black shrink-0" style={{ color: 'var(--lime-text)' }}>+{money(p.creditCents - p.payCents)}</span> : undefined} />)}
      </div>
      <p className="text-[13px] mt-4 mb-4" style={MUTED}>Comes off your bookings by itself. Lasts 3 years. It&apos;s for playing, so it can&apos;t be turned back into money unless something goes wrong.</p>
      {pack && <PayButton amount={formatPrice(pack.payCents / 100, club.currency)} onClick={() => void pay()} busy={busy} testId="pack-pay" />}
    </Sheet>
  )
}

function SendSheet({ club, mates, onClose }: { club: Club; mates: Mate[]; onClose: () => void }) {
  const router = useRouter(), money = (c: number) => shortMoney(formatPrice(c / 100, club.currency))
  const quick = [1000, 2000, 5000].filter(c => c < club.cents).slice(0, 2)
  const [to, setTo] = useState<Mate | null>(mates[0] ?? null), [finding, setFinding] = useState(mates.length === 0), [q, setQ] = useState(''), [found, setFound] = useState<Mate[] | null>(null)
  const [cents, setCents] = useState(quick[quick.length - 1] ?? club.cents), [message, setMessage] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => {
    if (q.trim().length < 2) { setFound(null); return }
    let on = true
    const t = setTimeout(() => { fetch(`/api/players/search?q=${encodeURIComponent(q.trim())}`).then(r => r.json()).then(d => { if (on) setFound(((d.players ?? []) as any[]).map(p => ({ id: p.id, name: p.full_name || p.nickname || 'Player' }))) }).catch(() => { if (on) setFound([]) }) }, 250)
    return () => { on = false; clearTimeout(t) }
  }, [q])
  const first = (n: string) => n.trim().split(/\s+/)[0], shown = to && !mates.some(m => m.id === to.id) ? [to, ...mates.slice(0, 3)] : mates
  async function send() {
    if (!to) return
    setBusy(true)
    const res = await fetch('/api/wallet/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: club.slug, toId: to.id, cents, message }) }).catch(() => null), d = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res?.ok) return toast.error(d.error ?? 'Could not send it. Check your connection and try again.')
    toast.success(`${money(cents)} sent to ${d.name}`); onClose(); router.refresh()
  }
  const face = 'flex flex-col items-center gap-1.5 text-[12px] font-bold min-w-0'
  return (
    <Sheet title="Who gets it?" sub={`They spend it on a court at ${club.name}.`} onClose={onClose} testId="send-sheet" busy={busy}
      action={busy ? 'Sending…' : to ? `Send ${first(to.name)} ${money(cents)}` : 'Send'} disabled={!to} why={!to && 'Pick who gets it first'} onAction={() => void send()}>
      <div className="grid grid-cols-5 gap-1.5 mt-5" role="radiogroup" aria-label="Who gets it?">
        {shown.map(m => (
          <button key={m.id} type="button" role="radio" aria-checked={to?.id === m.id} aria-label={m.name} onClick={() => { setTo(m); setFinding(false) }} data-testid="send-mate" className={face} style={{ color: to?.id === m.id ? 'var(--text-primary)' : 'var(--text-muted)' }}>
            <span className="rounded-full" style={{ padding: 2, border: `3px solid ${to?.id === m.id ? 'var(--lime-text)' : 'transparent'}` }}><Avatar name={m.name} size={44} /></span><span className="w-full truncate text-center">{first(m.name)}</span>
          </button>
        ))}
        <button type="button" onClick={() => setFinding(true)} data-testid="send-find" className={face} style={MUTED}>
          <span className="rounded-full" style={{ padding: 2, border: '3px solid transparent' }}><span className="grid place-items-center rounded-full text-[22px] font-black" style={{ width: 44, height: 44, background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>+</span></span>Search
        </button>
      </div>
      {finding && (
        <div className="mt-3">
          <input className="input w-full" value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name" aria-label="Search for a player" data-testid="send-search" autoFocus style={{ minHeight: 44, fontSize: 16 }} />
          {found && (found.length === 0 ? <p className="text-[13px] mt-2" style={MUTED}>Nobody by that name. They need a PadelTech account first.</p>
            : <div className="mt-2 rounded-[14px] overflow-hidden" style={{ border: '1px solid var(--border)' }}>{found.map((p, k) => <button key={p.id} type="button" onClick={() => { setTo(p); setFinding(false); setQ('') }} data-testid="send-found" className="w-full flex items-center gap-3 px-3 py-2 text-left text-[14.5px] font-bold" style={{ minHeight: 48, color: 'var(--text-primary)', borderTop: k ? '1px solid var(--border)' : 'none' }}><Avatar name={p.name} size={32} />{p.name}</button>)}</div>)}
        </div>
      )}
      <div className="text-center mt-6"><div className="text-[48px] font-black leading-none" style={{ letterSpacing: '-0.03em', color: 'var(--text-primary)' }} data-testid="send-amount">{money(cents)}</div><div className="text-[13px] mt-1.5" style={MUTED}>of your {money(club.cents)}</div></div>
      <div className="flex justify-center flex-wrap gap-2 mt-3">
        {[...quick, club.cents].map(c => <button key={c} type="button" aria-pressed={c === cents} onClick={() => setCents(c)} data-testid="send-pick" className="rounded-full px-4 text-[13px] font-extrabold" style={{ minHeight: 40, ...(c === cents ? { background: '#d4f53c', color: '#17240a', border: '1px solid #d4f53c' } : { color: 'var(--text-primary)', border: '1px solid var(--border)' }) }}>{money(c)}{c === club.cents && quick.length > 0 ? ', all of it' : ''}</button>)}
      </div>
      <SheetLabel hint="(optional)">Message</SheetLabel>
      <input className="input w-full" value={message} onChange={e => setMessage(e.target.value)} maxLength={140} placeholder="First one's on me" aria-label="Message" data-testid="send-message" style={{ minHeight: 44, fontSize: 16 }} />
      <p className="text-[12.5px] mt-3" style={MUTED}>It&apos;s theirs straight away, and can&apos;t be turned back into money.</p>
    </Sheet>
  )
}
