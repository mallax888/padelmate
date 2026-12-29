'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'

// One tap: nudges the friend who owes the share and the organiser (the same reminder as on Busy times).
export default function RemindShareButton({ id, name }: { id: string; name: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')
  const send = async () => {
    setState('busy')
    const res = await fetch('/api/admin/remind-shares', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { setState('idle'); toast.error(d.error ?? 'Could not send the reminder.'); return }
    setState('sent'); toast.success(d.summary ?? `Reminder sent to ${name}`, { duration: 6000 })
  }
  return (
    <button type="button" onClick={send} disabled={state !== 'idle'} data-testid="money-remind"
      className="shrink-0 rounded-xl px-3.5 text-[13px] font-extrabold disabled:opacity-60"
      style={{ minHeight: 40, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: state === 'sent' ? 'var(--text-muted)' : 'var(--text-primary)' }}>
      {state === 'sent' ? 'Sent' : state === 'busy' ? 'Sending…' : 'Remind'}
    </button>
  )
}
