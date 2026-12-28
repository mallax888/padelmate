'use client'
import { createElement } from 'react'
import toast from 'react-hot-toast'

// A button that can't be used yet still answers a tap: it says why, instead of doing nothing (a dead tap reads as
// "broken"). Spread the result onto the button in place of `disabled` and `onClick`:
//   <button {...whyNot(!court && 'Pick a court first', save)}>
// With no reason it's an ordinary button. It looks greyed out via [aria-disabled] (app/globals.css), and screen
// readers and the browser tests treat it as unavailable, but the tap still arrives.
const INFO = () => createElement('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'var(--lime-text)', strokeWidth: 2.2, strokeLinecap: 'round', 'aria-hidden': true, className: 'shrink-0' }, createElement('circle', { cx: 12, cy: 12, r: 9 }), createElement('path', { d: 'M12 11v5M12 7.6v.1' }))
type Click = (e: React.MouseEvent<HTMLElement>) => void
export function whyNot(reason: string | false | null | undefined, onClick?: Click): { onClick?: Click; 'aria-disabled'?: true; 'data-why'?: string } {
  if (!reason) return { onClick }
  return {
    'aria-disabled': true,
    'data-why': reason,
    onClick: e => { e.preventDefault(); e.stopPropagation(); toast(reason, { id: 'why-not', icon: INFO() }) },
  }
}
