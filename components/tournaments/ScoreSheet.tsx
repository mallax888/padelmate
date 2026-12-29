'use client'
import { useState } from 'react'
import Sheet from '@/components/ui/Sheet'

export type ScoreFor = { id: string; court: string; heading: string; side1: string; side2: string; score1: number | null; score2: number | null; edit: boolean; noTies: boolean; /** Keep it point by point instead. */ liveHref?: string | null }

// Type in one match's final score, or put a saved one right.
export default function ScoreSheet({ m, busy, onSave, onClose }: { m: ScoreFor; busy: boolean; onSave: (a: number, b: number) => void; onClose: () => void }) {
  const [a, setA] = useState(m.score1 == null ? '' : String(m.score1))
  const [b, setB] = useState(m.score2 == null ? '' : String(m.score2))
  const [problem, setProblem] = useState('')
  const save = () => {
    const x = Number(a), y = Number(b)
    if (a === '' || b === '' || !Number.isInteger(x) || !Number.isInteger(y)) { setProblem('Enter both scores as whole numbers.'); return }
    if (x < 0 || y < 0) { setProblem('Scores cannot be negative.'); return }
    if (m.noTies && x === y) { setProblem('A knockout match needs a winner.'); return }
    setProblem(''); onSave(x, y)
  }
  const step = { width: 44, height: 44, border: '1px solid var(--border)', color: 'var(--text-primary)', background: 'var(--bg-raised)' } as const
  const row = (name: string, value: string, set: (v: string) => void, n: 1 | 2) => (
    <div className="flex items-center gap-2 py-3">
      <span className="flex-1 min-w-0 text-[15.5px] font-bold leading-snug" style={{ color: 'var(--text-primary)' }}>{name}</span>
      <button type="button" aria-label={`Take a point off ${name}`} className="shrink-0 grid place-items-center rounded-[13px] text-[20px] font-bold" style={step} onClick={() => set(String(Math.max(0, (Number(value) || 0) - 1)))}>−</button>
      <input type="number" inputMode="numeric" min={0} value={value} onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save() }} aria-label={`${name} score`} data-testid={`input-${n}`}
        className="input text-center !text-[20px] font-black [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" style={{ width: 66, height: 48, padding: 0 }} />
      <button type="button" aria-label={`Add a point to ${name}`} className="shrink-0 grid place-items-center rounded-[13px] text-[20px] font-bold" style={step} onClick={() => set(String((Number(value) || 0) + 1))}>+</button>
    </div>
  )
  return (
    <Sheet label={`${m.court} · ${m.heading}`} title={m.edit ? 'Correct the score' : 'Final score'} onClose={onClose} action={busy ? 'Saving…' : m.edit ? 'Save correction' : 'Save score'} onAction={save} busy={busy} testId="score-sheet">
      <div className="mt-3 [&>*+*]:border-t [&>*]:border-[var(--border)]">{row(m.side1, a, setA, 1)}{row(m.side2, b, setB, 2)}</div>
      {problem && <p role="alert" className="text-[13.5px] mt-1" style={{ color: 'var(--brand-crimson)' }}>{problem}</p>}
      {m.liveHref && <a href={m.liveHref} className="block text-center text-[14px] font-extrabold py-3 mt-1" style={{ color: 'var(--label-blue)' }} data-testid="score-live">Score it point by point instead ›</a>}
    </Sheet>
  )
}
