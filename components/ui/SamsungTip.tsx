'use client'
// Samsung Internet paints its own dark filter over websites (it ignores that PadelTech has its own dark theme), which
// turns the lime and blue into dull dark shades. Nothing in the page can switch that off, so those who have it on get a
// one-time tip on how to let the app use its own colours. Hidden once closed, until they tap the light button.
import { useEffect, useState } from 'react'
import { SHOW_TIP, useBrowserDarkens } from '@/lib/browser-darkens'

export default function SamsungTip() {
  const [show, setShow] = useState(false), darkens = useBrowserDarkens()
  useEffect(() => {
    try { if (darkens && !localStorage.getItem('pt_samsung_tip')) setShow(true) } catch {}
    const ask = () => setShow(true) // the light button, tapped while the browser keeps the page dark
    window.addEventListener(SHOW_TIP, ask); return () => window.removeEventListener(SHOW_TIP, ask)
  }, [darkens])
  if (!show || !darkens) return null
  const close = () => { try { localStorage.setItem('pt_samsung_tip', '1') } catch {} setShow(false) }
  return (
    <div role="note" data-testid="samsung-tip" className="fixed left-3 right-3 z-[60] rounded-[16px] p-3.5 flex gap-3 items-start"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 10px)', background: '#1d3f8d', color: '#fff', boxShadow: '0 12px 30px rgba(0,0,0,.35)', fontSize: 14, lineHeight: 1.45 }}>
      <span className="flex-1"><b>Colours look dull?</b> Samsung Internet darkens websites. Tap <b>☰ Menu → Settings → Labs</b> and turn on <b>Use website dark theme</b>.</span>
      <button type="button" onClick={close} aria-label="Close" className="shrink-0 rounded-full w-8 h-8 grid place-items-center" style={{ background: 'rgba(255,255,255,.15)' }}>✕</button>
    </div>
  )
}
