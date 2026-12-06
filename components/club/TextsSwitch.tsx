'use client'
import { useState } from 'react'

// Stop reminder texts, or start them again. Asks first: phones and scanners open links, that alone changes nothing.
export default function TextsSwitch({ u, s, on: initial }: { u: string; s: string; on: boolean }) {
  const [on, setOn] = useState(initial)
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const go = async () => {
    setState('busy')
    try {
      const res = await fetch('/api/texts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ u, s, on: !on }) })
      if (!res.ok) { setState('error'); return }
      setOn(!on); setState('done')
    } catch { setState('error') }
  }
  return (
    <div>
      <p className="text-sm mt-2 mb-5" style={{ color: 'var(--text-muted)' }} data-testid="texts-state">
        {on ? 'You get a text when you owe a share of a booking and the game is coming up.' : 'You will not get reminder texts. You still see reminders in the app.'}
      </p>
      {state === 'done' && <p className="text-[15px] font-bold mb-4" style={{ color: 'var(--text-primary)' }} data-testid="texts-done">{on ? 'Reminder texts are back on.' : 'Done. No more reminder texts.'}</p>}
      <button type="button" onClick={go} disabled={state === 'busy'} data-testid="texts-toggle" className={on ? 'btn-main' : 'btn-main btn-main-quiet'}>
        {state === 'busy' ? 'Saving…' : on ? 'Stop reminder texts' : 'Text me reminders again'}
      </button>
      {state === 'error' && <p role="alert" className="text-[13px] mt-3" style={{ color: 'var(--brand-crimson)' }}>That did not work. Please try again.</p>}
    </div>
  )
}
