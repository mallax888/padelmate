'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import BackLink from '@/components/ui/BackLink'
import { whyNot } from '@/lib/why'
import { BigFigure, BlueCard, FigureRow, Note, PageHead, Rows, Section, SURFACE, blueWords } from '@/components/ui/PageParts'
import { INTRO_MAX, emailCopy, cleanIntro, FOOTER_TEXT } from '@/lib/contact-rules'
import { MAX_FILE_BYTES, MAX_ROWS, classify, guessMapping, isEmail, mapRows, normEmail, parseCsv, type Cell, type Mapping, type MappedRow, type RawRow } from '@/lib/contact-import'

type Step = 'file' | 'check' | 'invite' | 'done'
type Result = { added: number; linked: number; alreadyImported: number; duplicates: number; invalid: number }
const field = { background: 'var(--bg-base)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const
const quiet = { color: 'var(--text-muted)' } as const, main = { color: 'var(--text-primary)' } as const, blue = { color: 'var(--label-blue)' } as const
const SHOWN = 6, MOST = 300 // rows of the list on screen at first, and at most

async function readFile(file: File): Promise<{ headers: string[]; rows: RawRow[] }> {
  if (file.size > MAX_FILE_BYTES) throw new Error('That file is over 5 MB. Try a smaller one.')
  const name = file.name.toLowerCase()
  let table: Cell[][]
  if (name.endsWith('.xlsx')) { const mod = await import('read-excel-file'); table = (await mod.default(file)) as Cell[][] }
  else if (name.endsWith('.csv') || name.endsWith('.txt')) table = parseCsv(await file.text())
  else throw new Error('Please choose an Excel (.xlsx) or CSV file.')
  const clean = table.filter(r => r.some(c => String(c ?? '').trim() !== ''))
  if (clean.length < 2) throw new Error('That file has no players in it. The first row should be the headings.')
  const headers = clean[0].map(c => String(c ?? '').trim())
  const rows = clean.slice(1)
  if (rows.length > MAX_ROWS) throw new Error(`That file has ${rows.length.toLocaleString()} rows. Up to ${MAX_ROWS.toLocaleString()} at a time, please split it.`)
  return { headers, rows }
}

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || '?'

export default function ImportPlayers({ venueSlug, club, pending, startAtInvite, emailReady }: { venueSlug: string; club: string; pending: number; startAtInvite: boolean; emailReady: boolean }) {
  const router = useRouter()
  // How many were already saved when this page opened. Fixed on purpose: the page refreshes after saving, and the new
  // people must not be counted twice.
  const [pendingAtStart] = useState(pending)
  const [step, setStep] = useState<Step>(startAtInvite && pending > 0 ? 'invite' : 'file')
  const [fileName, setFileName] = useState('')
  const [raw, setRaw] = useState<{ headers: string[]; rows: RawRow[] } | null>(null)
  const [mapping, setMapping] = useState<Mapping>({ name: null, nameLast: null, email: null, phone: null, lastPlayed: null })
  const [fixes, setFixes] = useState<Record<number, string>>({})
  const [onPm, setOnPm] = useState<Set<string>>(new Set())
  const [imported, setImported] = useState<Set<string>>(new Set())
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [intro, setIntro] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [progress, setProgress] = useState<{ sent: number; total: number } | null>(null)
  const [sentTotal, setSentTotal] = useState(0)
  const [drag, setDrag] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const [all, setAll] = useState(false), [columns, setColumns] = useState(false) // the whole list; the column choices

  const mapped = useMemo(() => (raw ? mapRows(raw.rows, mapping) : { rows: [] as MappedRow[], blank: 0 }), [raw, mapping])
  const effective = useMemo<MappedRow[]>(() => mapped.rows.map(r => (fixes[r.line] != null ? { ...r, email: normEmail(fixes[r.line]) } : r)), [mapped, fixes])
  const validEmails = useMemo(() => Array.from(new Set(effective.map(r => r.email).filter(isEmail))), [effective])
  const cls = useMemo(() => classify(effective, { profiles: new Map(Array.from(onPm).map(e => [e, 'x'])), contacts: imported }), [effective, onPm, imported])

  // Each step starts at its top, not wherever the last one was scrolled to.
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } window.scrollTo({ top: 0 }) }, [step])

  // The rows that came in wrong stay on screen while they're being typed: "jo@example.co" is already an email on the way to
  // "jo@example.co.nz", and the box must not vanish under the person's fingers.
  const toFix = useMemo(() => mapped.rows.filter(r => !isEmail(r.email)), [mapped])

  // Ask the server which of these emails are already on PadelTech or already imported, after the owner stops changing things.
  useEffect(() => {
    if (step !== 'check' || validEmails.length === 0) return
    let live = true; setChecking(true)
    const t = setTimeout(async () => {
      try {
        const res = await fetch('/api/admin/contacts/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ venueSlug, emails: validEmails }) })
        const j = await res.json().catch(() => ({}))
        if (!live) return
        if (!res.ok) { setError(j.error ?? 'Could not check the list.'); setChecking(false); return }
        setOnPm(new Set(j.onPadelmate ?? [])); setImported(new Set(j.imported ?? [])); setError(null); setChecking(false)
      } catch { if (live) { setError('Could not check the list. Please try again.'); setChecking(false) } }
    }, 350)
    return () => { live = false; clearTimeout(t) }
  }, [step, validEmails, venueSlug])

  async function take(file: File | undefined) {
    if (!file) return
    setError(null)
    try {
      const r = await readFile(file)
      setFileName(file.name); setRaw(r); setMapping(guessMapping(r.headers)); setFixes({}); setOnPm(new Set()); setImported(new Set()); setAll(false); setColumns(false); setStep('check')
    } catch (e: any) { setError(e?.message ?? 'Could not read that file.') }
  }

  async function save() {
    setBusy(true); setError(null)
    try {
      const rows = [...cls.ready, ...cls.onPadelmate].map(r => ({ name: r.name, email: r.email, phone: r.phone, lastPlayed: r.lastPlayed }))
      if (rows.length === 0 && pendingAtStart === 0) { setError('There is nobody new to import from that file.'); setBusy(false); return }
      let j: any = { added: 0, linked: 0, alreadyImported: 0, duplicates: 0, invalid: 0 }
      if (rows.length > 0) {
        const res = await fetch('/api/admin/contacts/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ venueSlug, rows }) })
        j = await res.json().catch(() => ({}))
        if (!res.ok) { setError(j.error ?? 'Could not save the players.'); setBusy(false); return }
      }
      setResult(j as Result); setStep(j.added > 0 || pendingAtStart > 0 ? 'invite' : 'done')
    } catch { setError('Could not save the players. Please try again.') }
    setBusy(false)
  }

  const inviteCount = (result?.added ?? 0) + pendingAtStart
  async function sendAll() {
    setBusy(true); setError(null); setProgress({ sent: 0, total: inviteCount })
    let done = 0
    try {
      for (let guard = 0; guard < 200; guard++) {
        const res = await fetch('/api/admin/contacts/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ venueSlug, mode: 'invite', intro, confirmed: true }) })
        const j = await res.json().catch(() => ({}))
        if (!res.ok) { setError(j.error ?? 'Could not send the invites.'); break }
        done += j.sent ?? 0; setProgress({ sent: done, total: inviteCount })
        if ((j.remaining ?? 0) === 0) { setSentTotal(done); setStep('done'); router.refresh(); break }
        if ((j.sent ?? 0) + (j.joined ?? 0) === 0) { setError(`Sent ${done}. Some could not be sent. Try again from Players.`); break }
      }
    } catch { setError('Could not send the invites. Please try again.') }
    setBusy(false)
  }

  // Where you are: a bar for each step, lime up to this one.
  const bar = (on: number) => (
    <div className="grid grid-cols-3 gap-1.5 mb-3.5" data-testid="import-steps">
      {['Your list', 'Check it', 'Invite'].map((t, i) => (
        <div key={t} aria-current={i === on ? 'step' : undefined} className="text-[13px] font-bold" style={i === on ? main : quiet}>
          <span aria-hidden className="block rounded-full mb-1.5" style={{ height: 5, background: i <= on ? '#d4f53c' : 'var(--bg-raised)', border: i <= on ? undefined : '1px solid var(--border)' }} />{t}
        </div>
      ))}
    </div>
  )
  const head = (on: number | null) => <>
    <div className="mb-3 hidden md:block"><BackLink fallback={`/players?venue=${venueSlug}`} label="Players" /></div>
    <PageHead title="Import players" sub={club} />
    {on !== null && bar(on)}
  </>
  const failed = error && <p role="alert" data-testid="import-error" className="text-[14px] mt-3 px-1" style={{ color: 'var(--brand-crimson)' }}>{error}</p>
  const under = (text: string, onClick: () => void, testId?: string) => <button type="button" onClick={onClick} disabled={busy} data-testid={testId} className="block mx-auto mt-2 px-4 text-[14.5px] font-extrabold" style={{ minHeight: 46, ...blue }}>{text}</button>
  const copy = emailCopy('invite', club, intro)

  if (step === 'file') return (
    <div className="w-full" data-testid="import-players">
      {head(0)}
      <div className="lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-5 items-start" data-testid="import-step-file">
        <div onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); void take(e.dataTransfer.files?.[0]) }} style={drag ? { outline: '3px dashed #d4f53c', outlineOffset: 4, borderRadius: 20 } : undefined}>
          <BlueCard>
            <p className="text-[13.5px] font-bold" style={blueWords}>Bring your old list across</p>
            <h2 className="text-[21px] lg:text-[25px] font-bold leading-tight mt-1" style={{ color: '#fff', border: 0, padding: 0 }}>Any spreadsheet with names and emails</h2>
            <button type="button" onClick={() => inputRef.current?.click()} className="btn-main btn-main-lime mt-4" style={{ borderRadius: 16, minHeight: 52 }} data-testid="import-choose">Choose a file</button>
            <input ref={inputRef} type="file" accept=".xlsx,.csv,.txt" className="hidden" data-testid="import-file" onChange={e => { void take(e.target.files?.[0]); e.target.value = '' }} />
            <p className="text-[13px] font-semibold text-center mt-2.5" style={blueWords}><span className="hidden lg:inline">Or drop it here. </span>Excel or CSV, up to {MAX_ROWS.toLocaleString()} people</p>
          </BlueCard>
          {failed}
        </div>
        <div>
          <Rows className="mt-3 lg:mt-0">
            <a href={`data:text/csv;charset=utf-8,${encodeURIComponent('Name,Email,Mobile,Last played\nAroha Ngata,aroha@example.com,021 555 0142,12/11/2025\n')}`} download="players-template.csv" className="flex items-center gap-3 px-4 py-2.5" style={{ minHeight: 60 }} data-testid="import-template">
              <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold" style={main}>No file yet?</span><span className="block text-[12.5px] mt-0.5" style={quiet}>Download a blank one to fill in</span></span><span aria-hidden className="text-[20px] leading-none" style={{ color: 'var(--text-subtle)' }}>›</span>
            </a>
            {pendingAtStart > 0 && <button type="button" onClick={() => setStep('invite')} data-testid="import-skip-to-invite" className="w-full text-left flex items-center gap-3 px-4 py-2.5" style={{ minHeight: 60 }}>
              <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold" style={main}>{pendingAtStart} {pendingAtStart === 1 ? 'person' : 'people'} saved, not invited</span><span className="block text-[12.5px] mt-0.5" style={quiet}>From last time</span></span><span className="text-[14px] font-extrabold whitespace-nowrap" style={blue}>Invite them ›</span>
            </button>}
          </Rows>
          <Note>Only import people who gave you their details: customers, members and people who have played at your club. Not a bought or copied list.</Note>
        </div>
      </div>
    </div>
  )

  if (step === 'check' && raw) {
    const nobody = cls.ready.length + cls.onPadelmate.length === 0 && pendingAtStart === 0
    const why = busy ? null : checking ? 'Still checking your list. One moment' : mapping.email == null ? 'Pick the column with the emails first' : nobody && 'There’s nobody new to save from this file'
    const said = (r: MappedRow): { text: string; color: string } =>
      !isEmail(r.email) ? { text: 'Fix the email', color: 'var(--label-blue)' }
        : cls.duplicateRows.some(d => d.line === r.line) ? { text: 'In twice', color: 'var(--text-muted)' }
        : cls.onPadelmate.some(d => d.line === r.line) ? { text: 'Has an account', color: 'var(--text-muted)' }
        : cls.alreadyImported.some(d => d.line === r.line) ? { text: 'Already on your list', color: 'var(--text-muted)' }
        : { text: 'Ready', color: 'var(--go-text)' }
    const used = [mapping.nameLast != null ? 'First and last name' : mapping.name != null ? 'Name' : null, mapping.email != null ? 'email' : null, mapping.phone != null ? 'phone' : null, mapping.lastPlayed != null ? 'last played' : null].filter(Boolean).join(', ')
    const pick = (key: keyof Mapping, title: string) => (
      <label key={key} className="block">
        <span className="block text-[12.5px] font-bold mb-1" style={quiet}>{title}</span>
        <select value={mapping[key] ?? ''} onChange={e => setMapping(m => ({ ...m, [key]: e.target.value === '' ? null : Number(e.target.value) }))} data-testid={`map-${key}`} className="w-full rounded-[13px] px-3 text-[14.5px] font-bold" style={{ ...field, minHeight: 46 }}>
          <option value="">Not in my file</option>
          {raw.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
        </select>
      </label>
    )
    const rows = effective.slice(0, all ? MOST : SHOWN)
    return (
      <div className="w-full" data-testid="import-players">
        {head(1)}
        <div className="lg:grid lg:grid-cols-2 lg:gap-x-5 items-start" data-testid="import-step-check">
          <div className="min-w-0">
            <BlueCard>
              <p className="text-[13.5px] font-bold" style={blueWords}>Ready to invite</p>
              <BigFigure testId="sum-ready">{checking ? '…' : `${cls.ready.length.toLocaleString()} ${cls.ready.length === 1 ? 'person' : 'people'}`}</BigFigure>
              <p className="text-[14px] font-semibold mt-1.5 break-words" style={blueWords}>From {fileName}, {mapped.rows.length.toLocaleString()} {mapped.rows.length === 1 ? 'row' : 'rows'}</p>
            </BlueCard>
            <Rows className="mt-3">
              {cls.onPadelmate.length > 0 && <FigureRow label="Already on PadelTech" sub="We link them, no invite" value={cls.onPadelmate.length} valueId="sum-onpm" />}
              {cls.alreadyImported.length > 0 && <FigureRow label="Already on your list" sub="Skipped" value={cls.alreadyImported.length} valueId="sum-already" />}
              {cls.duplicates > 0 && <FigureRow label="In your file twice" sub="Counted once" value={cls.duplicates} valueId="sum-dupes" />}
              {cls.invalid.length > 0 && <FigureRow label="Emails that don’t look right" sub="Left out unless you fix them" value={cls.invalid.length} valueId="sum-invalid" />}
              <button type="button" onClick={() => setColumns(c => !c)} aria-expanded={columns || mapping.email == null} data-testid="import-columns" className="w-full text-left flex items-center gap-3 px-4 py-2.5" style={{ minHeight: 56 }}>
                <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold" style={main}>Columns we used</span><span className="block text-[12.5px] mt-0.5" style={quiet}>{used || 'None yet'}</span></span><span className="text-[14px] font-extrabold whitespace-nowrap" style={blue}>{columns ? 'Close' : 'Change ›'}</span>
              </button>
              {(columns || mapping.email == null) && (
                <div className="px-4 py-3.5" data-testid="import-pick">
                  {mapping.email == null && <p role="alert" className="text-[14px] font-bold mb-3" style={main} data-testid="import-need-email">Which column has the emails? We can only invite people by email.</p>}
                  <div className="grid grid-cols-2 gap-3">{pick('name', mapping.nameLast != null ? 'First name' : 'Name')}{pick('email', 'Email')}{pick('phone', 'Phone (optional)')}{pick('lastPlayed', 'Last played (optional)')}</div>
                  {mapping.nameLast != null && <p className="text-[12.5px] mt-2.5" style={quiet}>First and last name are joined for you.</p>}
                </div>
              )}
            </Rows>
            {mapping.email != null && toFix.length > 0 && (
              <Section title={toFix.length === 1 ? 'Fix an email' : 'Fix these emails'} right={toFix.length === 1 ? 'Or leave it out' : 'Or leave them out'} testId="invalid-list">
                <Rows>{toFix.slice(0, 20).map(r => (
                  <div key={r.line} data-testid="invalid-row" className="px-4 py-3">
                    <div className="flex items-center justify-between gap-3 mb-1.5"><span className="text-[14.5px] font-bold truncate" style={main}>{r.name}</span>{isEmail(normEmail(fixes[r.line] ?? '')) && <span className="text-[13px] font-extrabold shrink-0" style={{ color: 'var(--go-text)' }} data-testid="invalid-fixed">✓ Fixed</span>}</div>
                    <input defaultValue={fixes[r.line] ?? r.email} onChange={e => setFixes(f => ({ ...f, [r.line]: e.target.value }))} placeholder="name@email.com" aria-label={`Email for ${r.name}`} data-testid="invalid-input" type="email" inputMode="email" autoCapitalize="off" autoCorrect="off" className="w-full rounded-[13px] px-3.5 text-[16px]" style={{ ...field, minHeight: 46 }} />
                  </div>
                ))}</Rows>
                {toFix.length > 20 && <Note>And {toFix.length - 20} more, which are left out.</Note>}
              </Section>
            )}
          </div>
          <Section title="Your list" className="lg:mt-0 lg:row-span-2 lg:col-start-2" right={effective.length > SHOWN ? <button type="button" onClick={() => setAll(a => !a)} data-testid="import-see-all" className="font-extrabold px-2 -mr-2" style={{ minHeight: 36, ...blue }}>{all ? 'Show less' : `See all ${effective.length.toLocaleString()} ›`}</button> : undefined}>
            <Rows>{rows.map(r => { const st = said(r); return (
              <div key={r.line} data-testid="check-row" className="flex items-center justify-between gap-3 px-4 py-2.5" style={{ minHeight: 56 }}>
                <span className="min-w-0"><span className="block text-[14.5px] font-bold truncate" style={main}>{r.name}</span><span className="block text-[12.5px] mt-0.5 truncate" style={quiet}>{r.email || 'No email'}</span></span>
                <span className="text-[13px] font-bold whitespace-nowrap" style={{ color: st.color }}>{checking && st.text === 'Ready' ? '…' : st.text}</span>
              </div>) })}</Rows>
            {all && effective.length > MOST && <Note>Showing the first {MOST}. All {effective.length.toLocaleString()} are checked.</Note>}
          </Section>
          <div className="mt-5 lg:mt-4 lg:col-start-1">
            {failed && <div className="mb-3">{failed}</div>}
            <button type="button" {...whyNot(why, save)} disabled={busy} data-testid="import-continue" className="btn-main btn-main-lime disabled:opacity-60" style={{ borderRadius: 16, minHeight: 52 }}>{busy ? 'Saving…' : 'Save and continue'}</button>
            {under('Choose another file', () => { setStep('file'); setRaw(null); setError(null) })}
          </div>
        </div>
      </div>
    )
  }

  if (step === 'invite') {
    const why = busy ? null : inviteCount === 0 ? 'There’s nobody to invite' : !emailReady ? 'Email isn’t set up on PadelTech yet. Your players are saved' : !confirmed && 'Tick the box to say they gave you their details'
    return (
      <div className="w-full" data-testid="import-players">
        {head(2)}
        <div className="lg:grid lg:grid-cols-2 lg:gap-x-5 items-start" data-testid="import-step-invite">
          <BlueCard>
            <p className="text-[13.5px] font-bold" style={blueWords}>Saved to your list</p>
            <BigFigure testId="invite-count">{inviteCount.toLocaleString()} to invite</BigFigure>
            <p className="text-[14px] font-semibold mt-1.5" style={blueWords}>{result?.linked ? `${result.linked} already on PadelTech ${result.linked === 1 ? 'was' : 'were'} linked` : 'One email each, from PadelTech for your club'}</p>
          </BlueCard>
          <Section title="What they’ll get" className="lg:mt-0 lg:col-start-2 lg:row-start-1 lg:row-span-2">
            <div className="rounded-[18px] p-5" style={{ background: '#fff', color: '#1a1f24', border: '1px solid var(--border)' }} data-testid="invite-preview">
              <h3 className="text-[18px] font-extrabold mb-1.5" style={{ border: 0, padding: 0, color: '#1a1f24' }} data-testid="invite-heading">{copy.heading}</h3>
              <p className="text-[14px] leading-relaxed" data-testid="invite-intro-text">{copy.intro}</p>
              <span className="inline-block mt-3 rounded-full px-5 py-2.5 text-[14px] font-extrabold" style={{ background: '#2F70CC', color: '#fff' }}>{copy.cta}</span>
              <p className="text-[12px] mt-3" style={{ color: '#5c656f' }}>{FOOTER_TEXT(club)} <u>Unsubscribe</u></p>
            </div>
          </Section>
          <div className="lg:col-start-1">
            <label className="block rounded-[16px] px-4 py-2.5 mt-3" style={SURFACE}>
              <span className="block text-[12.5px] font-bold" style={quiet}>Add a line of your own (optional)</span>
              <textarea id="invite-intro" data-testid="invite-intro" value={intro} maxLength={INTRO_MAX} rows={2} onChange={e => setIntro(e.target.value)} placeholder="Come and see our new courts" className="w-full bg-transparent outline-none text-[16px] mt-0.5 resize-none" style={main} />
            </label>
            <label className="flex gap-3 items-start rounded-[16px] px-4 py-3.5 mt-3 cursor-pointer" style={SURFACE}>
              <input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} data-testid="invite-confirm" className="mt-0.5 w-6 h-6 shrink-0" style={{ accentColor: '#1f9a5f' }} />
              <span className="text-[14px] font-bold leading-snug" style={main}>I confirm these people gave {club} their details, and we&apos;re allowed to contact them about the club.</span>
            </label>
            {!emailReady && <p role="alert" className="text-[14px] mt-3 px-1" style={{ color: 'var(--brand-crimson)' }} data-testid="invite-not-ready">Email isn&apos;t set up on PadelTech yet, so invites can&apos;t be sent. Your players are saved.</p>}
            {failed}
            {progress && <p className="text-[14px] mt-3 px-1 font-bold" style={main} data-testid="invite-progress">Sent {progress.sent} of {progress.total}…</p>}
            <button type="button" {...whyNot(why, sendAll)} disabled={busy} data-testid="invite-send" className="btn-main btn-main-lime mt-4 disabled:opacity-60" style={{ borderRadius: 16, minHeight: 52 }}>{busy ? 'Sending…' : `Send ${inviteCount} ${inviteCount === 1 ? 'invite' : 'invites'}`}</button>
            {under('Save for later', () => { toast.success('Saved. You can send the invites any time from Players.'); router.push(`/players?venue=${venueSlug}`); router.refresh() }, 'invite-later')}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full" data-testid="import-players">
      {head(null)}
      <div className="max-w-[480px] mx-auto text-center py-6" data-testid="import-done">
        <span aria-hidden className="mx-auto grid place-items-center rounded-full text-[30px] font-black" style={{ width: 72, height: 72, background: 'rgba(212,245,60,.16)', color: 'var(--lime-text)' }}>✓</span>
        <h2 className="text-[22px] font-black mt-4" style={main}>{sentTotal > 0 ? `${sentTotal} ${sentTotal === 1 ? 'invite' : 'invites'} sent` : 'All done'}</h2>
        <p className="text-[14.5px] mt-2" style={quiet}>{sentTotal > 0 ? 'They show in Players as invited. In 7 days you can send one reminder to anyone who hasn’t joined. Nobody gets more than one.' : 'There was nobody new to invite.'}</p>
        <Link href={`/players?venue=${venueSlug}`} className="btn-main btn-main-lime mt-6" style={{ borderRadius: 16 }} data-testid="import-to-players">See your players</Link>
      </div>
    </div>
  )
}
