// The drawings and little icons of "How do I…?" (lib/guide.ts). No client code.
import type { ReactNode } from 'react'
import type { Icon, Pic } from '@/lib/guide'

const D: Record<Icon, ReactNode> = {
  move: <path d="M4 12h15M13 6l6 6-6 6" />, cross: <path d="M6 6l12 12M18 6 6 18" />, person: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>,
  swap: <path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5" />, tick: <path d="M4.5 12.5 10 18 20 7" />, away: <><circle cx="10" cy="8" r="4" /><path d="M3 20.5a7.3 7.3 0 0 1 11.5-6M16.5 16.5l4.5 4.5M21 16.5 16.5 21" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>, clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></>,
  dollar: <path d="M12 3v18M16.5 7H10a3 3 0 0 0 0 5.5h4a3 3 0 0 1 0 5.5H7" />, racket: <g transform="rotate(45 12 12)"><ellipse cx="12" cy="8" rx="5.2" ry="6" /><path d="M12 14v6.6" strokeWidth="3.4" /><path d="M10.2 6.3h.01M13.8 6.3h.01M10.2 9.6h.01M13.8 9.6h.01" /></g>,
  spanner: <path d="M14.5 6.5a4.5 4.5 0 0 1 5.7-1.2l-3 3 .8 2 2 .8 1.5-1.5M14.5 6.5a4.5 4.5 0 0 0-.4 4.6L4.5 20.7M18.5 13a4.5 4.5 0 0 1-3.4-.9" />,
  trophy: <><path d="M7 4h10v5a5 5 0 0 1-10 0zM12 14v5M8.5 20h7" /><path d="M7 5.5H4c0 3 1 4.5 3.4 5M17 5.5h3c0 3-1 4.5-3.4 5" /></>, table: <path d="M5 20V11M12 20V5M19 20v-6" />,
  ladder: <path d="M8 3v18M16 3v18M8 8h8M8 13h8M8 18h8" />, message: <path d="M4 5h16v11H9l-5 4z" />, list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  bank: <path d="M4 10 12 4l8 6zM6 10v8M12 10v8M18 10v8M4 20.5h16" />, down: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />, plus: <path d="M12 5v14M5 12h14" />,
  undo: <path d="M9 6 4.5 10.5 9 15M5 10.5h9a5 5 0 0 1 0 10h-3" />, bell: <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10.5 21h3" />, calendar: <><rect x="4" y="5.5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10.5h16" /></>, flag: <path d="M6 21V4M6 5h12l-3 4 3 4H6" />,
}
export const JobIcon = ({ name, size = 40 }: { name: Icon; size?: number }) => (
  <span aria-hidden className="shrink-0 grid place-items-center rounded-[11px] text-white" style={{ width: size, height: size, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}>
    <svg width={size * .5} height={size * .5} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{D[name]}</svg>
  </span>
)
// Words between *stars* are button names: shown in bold.
export const Said = ({ children }: { children: string }) => <>{children.split('*').map((x, i) => (i % 2 ? <b key={i} className="font-black">{x}</b> : x))}</>

const LIME = '#d4f53c', main = { color: 'var(--text-primary)' } as const, quiet = { color: 'var(--text-muted)' } as const
const ring = { outline: `3px solid ${LIME}`, outlineOffset: 3 } as const // what to tap
const Pill = ({ children, lime = false }: { children: ReactNode; lime?: boolean }) => <span className="shrink-0 rounded-full px-3.5 inline-flex items-center text-[13px] font-black whitespace-nowrap" style={{ minHeight: 34, ...(lime ? { background: LIME, color: '#17240a' } : { background: '#2f6fd6', color: '#fff' }), ...ring }}>{children}</span>

// One small drawing of the part of the screen to tap; what to tap has the lime ring. A drawing, so it isn't read out.
export function GuidePic({ pic }: { pic: Pic }) {
  const box = (inner: ReactNode, pad = 'p-4') => <div aria-hidden className={`rounded-[16px] mt-3 max-w-[420px] ${pad}`} style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }} data-testid="guide-pic">{inner}</div>
  if (pic.kind === 'board') {
    const cell = 'rounded-[10px] grid place-items-center text-[13px] font-extrabold', half = <span className="rounded-[7px]" style={{ background: 'var(--bg-raised)' }} />, free = <span className="grid gap-[3px]" style={{ height: 40 }}>{half}{half}</span>, game = { background: '#2f6fd6', color: '#fff', height: 40 }
    return box(
      <div className="grid gap-2 items-center" style={{ gridTemplateColumns: '42px 1fr 1fr' }}>
        <span /><span className="text-[12px]" style={quiet}>Court 1</span><span className="text-[12px]" style={quiet}>Court 2</span>
        <span className="text-[12px]" style={quiet}>6 pm</span><span className={cell} style={{ ...game, ...ring }}>Alice</span>{free}
        <span className="text-[12px]" style={quiet}>7 pm</span>{free}<span className={cell} style={game}>Ben</span>
      </div>)
  }
  if (pic.kind === 'row') return box(
    <div className="flex items-center gap-3">
      {pic.mark && <span className="rounded-[10px] px-2 py-1.5 text-[12.5px] font-black text-white whitespace-nowrap" style={{ background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}>{pic.mark}</span>}
      <span className="min-w-0 flex-1"><span className="block text-[14px] font-bold" style={main}>{pic.title}</span><span className="block text-[12.5px]" style={quiet}>{pic.sub}</span></span>
      <Pill lime={pic.tone === 'lime'}>{pic.button}</Pill>
    </div>)
  if (pic.kind === 'switch') return box(
    <div className="flex items-center gap-3">
      <span className="min-w-0 flex-1"><span className="block text-[14px] font-bold" style={main}>{pic.title}</span><span className="block text-[12.5px]" style={quiet}>{pic.sub}</span></span>
      <span className="shrink-0 rounded-full p-[3px]" style={{ width: 46, height: 27, background: 'var(--bg-raised)', border: '1px solid var(--border)', ...ring }}><i className="block rounded-full" style={{ width: 19, height: 19, background: 'var(--text-muted)' }} /></span>
    </div>)
  if (pic.kind === 'fields') return box(<>
    <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${pic.fields.length}, minmax(0, 1fr))` }}>
      {pic.fields.map(([l, v]) => <span key={l}><span className="block text-[12px] font-bold mb-1" style={quiet}>{l}</span><span className="block rounded-[10px] px-3 py-2 text-[14px] font-bold" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', ...main }}>{v}</span></span>)}
    </div>
    <span className="mt-4 rounded-[12px] grid place-items-center text-[14px] font-black" style={{ height: 40, background: LIME, color: '#17240a' }}>{pic.button}</span>
  </>)
  if (pic.kind === 'tile') return box(
    <div className="rounded-[14px] px-3.5 py-3 max-w-[230px]" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', ...ring }}>
      <span className="block text-[12.5px]" style={quiet}>{pic.label}</span><span className="block text-[18px] font-black mt-0.5" style={main}>{pic.value}</span><span className="block text-[13px] font-extrabold mt-1" style={{ color: 'var(--label-blue)' }}>{pic.action} ›</span>
    </div>, 'p-5')
  if (pic.kind === 'choices') return box(
    <div className="flex flex-wrap gap-2.5">{pic.items.map((t, i) => <span key={t} className="rounded-full px-3.5 inline-flex items-center text-[13px] font-extrabold" style={{ minHeight: 36, ...(i === pic.on ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)' } : { border: '1px solid var(--border)', ...main }) }}>{t}</span>)}</div>)
  // A made-up code, so nobody scans the wrong thing.
  const N = 15, on = (x: number, y: number) => { for (const [a, b] of [[0, 0], [10, 0], [0, 10]]) { const dx = x - a, dy = y - b; if (dx >= -1 && dx <= 5 && dy >= -1 && dy <= 5) return dx >= 0 && dx < 5 && dy >= 0 && dy < 5 && (dx === 0 || dx === 4 || dy === 0 || dy === 4 || (dx === 2 && dy === 2)) } return (x * 7 + y * 5 + x * y) % 3 === 0 }
  return box(
    <div className="flex items-center gap-4">
      <span className="rounded-[12px] bg-white p-2.5 shrink-0"><svg width="76" height="76" viewBox={`0 0 ${N} ${N}`} shapeRendering="crispEdges">{Array.from({ length: N * N }, (_, i) => [i % N, Math.floor(i / N)]).filter(([x, y]) => on(x, y)).map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#0f151c" />)}</svg></span>
      <span><span className="block text-[14px] font-bold" style={main}>Scan to book</span><span className="block text-[12.5px] mt-0.5" style={quiet}>On your poster and your desk guide</span></span>
    </div>)
}
