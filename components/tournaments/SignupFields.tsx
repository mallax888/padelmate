'use client'
import { REFUND_CHOICES, refundWord } from '@/lib/tournament-signup'

// The sign-up settings for a tournament: used on New tournament and from the tournament page.
export { DEFAULT_SIGNUP, signupPayload, type SignupForm } from '@/lib/tournament-signup'
import type { SignupForm } from '@/lib/tournament-signup'

const row = 'flex items-center justify-between gap-3 py-2.5'
const line = { borderBottom: '1px solid var(--border)' }
const box = 'rounded-xl px-3 text-sm text-right'
const boxStyle = { minHeight: 38, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }

function Toggle({ on, onChange, label, testId }: { on: boolean; onChange: (v: boolean) => void; label: string; testId: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} data-testid={testId}
      className="relative shrink-0 rounded-full transition-colors" style={{ width: 46, height: 28, background: on ? '#22b06c' : 'var(--bg-raised)', border: '1px solid var(--border)' }}>
      <span className="absolute top-[2px] rounded-full bg-white transition-all" style={{ width: 22, height: 22, left: on ? 20 : 2 }} />
    </button>
  )
}

export default function SignupFields({ value: f, onChange, perCourt }: { value: SignupForm; onChange: (f: SignupForm) => void; perCourt?: number }) {
  const set = (p: Partial<SignupForm>) => onChange({ ...f, ...p })
  return (
    <div className="rounded-[18px] px-4 py-2" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="signup-fields">
      <div className="text-[11px] font-extrabold uppercase pt-2" style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>Sign-ups</div>
      <div className={row} style={line}><span className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>Players can join themselves</span><Toggle on={f.signupOpen} onChange={v => set({ signupOpen: v })} label="Players can join themselves" testId="signup-open" /></div>
      {f.signupOpen && (
        <>
          <div className={row} style={line}><label htmlFor="su-fee" className="text-[14px] font-semibold">Entry fee</label>
            <span className="flex items-center gap-1"><span style={{ color: 'var(--text-muted)' }}>$</span><input id="su-fee" inputMode="decimal" className={box} style={{ ...boxStyle, width: 90 }} value={f.entryDollars} onChange={e => set({ entryDollars: e.target.value.replace(/[^\d.]/g, '').slice(0, 7) })} data-testid="signup-fee" /></span></div>
          <div className={row} style={line}><label htmlFor="su-max" className="text-[14px] font-semibold">Spots</label>
            <input id="su-max" inputMode="numeric" placeholder={perCourt ? String(perCourt) : 'No limit'} className={box} style={{ ...boxStyle, width: 110 }} value={f.maxPlayers} onChange={e => set({ maxPlayers: e.target.value.replace(/\D/g, '').slice(0, 3) })} data-testid="signup-max" /></div>
          <div className={row} style={line}><label htmlFor="su-start" className="text-[14px] font-semibold">Starts at</label>
            <input id="su-start" type="time" className={box} style={{ ...boxStyle, width: 120 }} value={f.startTime} onChange={e => set({ startTime: e.target.value })} data-testid="signup-start" /></div>
          <div className={row} style={line}><label htmlFor="su-close" className="text-[14px] font-semibold">Sign-ups close</label>
            <input id="su-close" type="datetime-local" className={box} style={{ ...boxStyle, maxWidth: 200 }} value={f.closesAt} onChange={e => set({ closesAt: e.target.value })} data-testid="signup-closes" /></div>
          <div className={row} style={line}><label htmlFor="su-refund" className="text-[14px] font-semibold">Full refund until</label>
            <select id="su-refund" className={box} style={boxStyle} value={f.refundHours} onChange={e => set({ refundHours: Number(e.target.value) })} data-testid="signup-refund">
              {REFUND_CHOICES.map(h => <option key={h} value={h}>{refundWord(h)}</option>)}
            </select></div>
          <div className={row} style={line}><span className="text-[14px] font-semibold">Who can join</span>
            <span className="flex gap-1 rounded-full p-1" style={{ background: 'var(--bg-raised)' }} role="group" aria-label="Who can join">
              {([[false, 'Anyone'], [true, 'Members only']] as const).map(([v, l]) => (
                <button key={l} type="button" aria-pressed={f.membersOnly === v} onClick={() => set({ membersOnly: v })} className="rounded-full px-3 text-[12.5px] font-bold" data-testid={`signup-${v ? 'members' : 'anyone'}`}
                  style={{ minHeight: 30, background: f.membersOnly === v ? 'var(--bg-surface)' : 'transparent', color: f.membersOnly === v ? 'var(--text-primary)' : 'var(--text-muted)' }}>{l}</button>
              ))}
            </span></div>
          <div className={row} style={line}><span className="text-[14px] font-semibold">Waiting list when full</span><Toggle on={f.waitlist} onChange={v => set({ waitlist: v })} label="Waiting list when full" testId="signup-waitlist" /></div>
          <div className={row}><label htmlFor="su-prize" className="text-[14px] font-semibold">Prizes</label>
            <input id="su-prize" placeholder="Optional, e.g. court credit for the top 3" className="rounded-xl px-3 text-sm" style={{ ...boxStyle, flex: 1, minWidth: 0, maxWidth: 240 }} value={f.prizes} onChange={e => set({ prizes: e.target.value.slice(0, 120) })} data-testid="signup-prizes" /></div>
        </>
      )}
    </div>
  )
}
