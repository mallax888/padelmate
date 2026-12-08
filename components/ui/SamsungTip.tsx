'use client'
// Samsung Internet paints its own dark filter over websites (it ignores that PadelTech has its own dark theme), which
// turns the lime and blue into dull dark shades. Nothing in the page can switch that off, so Samsung Internet users get
// a one-time tip on how to let the app use its own colours. Hidden for good once closed.
import { useEffect, useState } from 'react'

export default function SamsungTip() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    try { // Only when the phone is in dark mode: that is when Samsung Internet darkens pages.
    if (/SamsungBrowser/i.test(navigator.userAgent) && window.matchMedia('(prefers-color-scheme: dark)').matches && !localStorage.getItem('pt_samsung_tip')) setShow(true) } catch {}
  }, [])
  if (!show) return null
  const close = () => { try { localStorage.setItem('pt_samsung_tip', '1') } catch {} setShow(false) }
  return (
    <div role="note" data-testid="samsung-tip" className="fixed left-3 right-3 z-[60] rounded-[16px] p-3.5 flex gap-3 items-start"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 10px)', background: '#1d3f8d', color: '#fff', boxShadow: '0 12px 30px rgba(0,0,0,.35)', fontSize: 14, lineHeight: 1.45 }}>
      <span className="flex-1"><b>Colours look dull?</b> Samsung Internet darkens websites. Tap <b>☰ Menu → Settings → Labs</b> and turn on <b>Use website dark theme</b>.</span>
      <button type="button" onClick={close} aria-label="Close" className="shrink-0 rounded-full w-8 h-8 grid place-items-center" style={{ background: 'rgba(255,255,255,.15)' }}>✕</button>
    </div>
  )
}
