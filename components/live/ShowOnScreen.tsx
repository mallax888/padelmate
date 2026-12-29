'use client'
import { useEffect, useState } from 'react'
import Glyph from '@/components/ui/Glyph'
import { ActionRow } from '@/components/ui/BoardBits'
import QRCode from 'qrcode'
import toast from 'react-hot-toast'
import { screenCode } from '@/lib/americano-live'

// "Show on a screen": put a tournament's live board on the club TV, a laptop or a tablet. Three ways: type a short
// code at /tv on the screen's browser, scan the QR code, or cast/mirror the phone.
export default function ShowOnScreen({ tournamentId, className = '', icon = false, row = false }: { tournamentId: string; className?: string; icon?: boolean; /** A row in a list of things to run. */ row?: boolean }) {
  const [open, setOpen] = useState(false)
  const [svg, setSvg] = useState('')
  const [origin, setOrigin] = useState('')
  useEffect(() => { setOrigin(window.location.origin) }, [])
  const link = `${origin}/t/${tournamentId}/tv`
  const code = screenCode(tournamentId)
  const host = origin.replace(/^https?:\/\//, '')
  useEffect(() => {
    if (!open || !origin) return
    QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }).then(s => setSvg(s.replace('<svg ', '<svg style="width:100%;height:100%;display:block" '))).catch(() => setSvg(''))
  }, [open, origin, link])
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast.success('Link copied') } catch { toast.error('Could not copy. Long-press the link instead.') } }

  return (
    <>
      {row ? <ActionRow icon="screen" title="Show on a screen" sub="The leaderboard on the club TV" onClick={() => setOpen(true)} testId="club-tv" /> : icon
        ? <button type="button" onClick={() => setOpen(true)} data-testid="club-tv" aria-label="Show on a screen" title="Show on a screen" className="grid place-items-center rounded-full text-[17px] shrink-0" style={{ width: 38, height: 38, background: 'var(--bg-raised)', border: '1px solid var(--border)' }}><Glyph name="screen" /></button>
        : <button type="button" onClick={() => setOpen(true)} data-testid="club-tv" className={className || 'flex-1 text-center rounded-full py-2.5 text-[13.5px] font-bold'} style={className ? undefined : { border: '1.5px solid var(--border)', color: 'var(--text-primary)', minWidth: 140 }}><Glyph name="screen" /> Show on a screen</button>}
      {open && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Show on a screen" onClick={() => setOpen(false)}>
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,.5)' }} />
          <div className="relative w-full sm:max-w-[440px] rounded-t-[24px] sm:rounded-[24px] p-5 flex flex-col gap-4" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)', maxHeight: '92vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()} data-testid="screen-sheet">
            <div className="flex items-center justify-between"><div className="text-[19px] font-black">Show on a screen</div><button type="button" onClick={() => setOpen(false)} aria-label="Close" className="text-[22px] leading-none px-2" style={{ color: 'var(--text-muted)' }}>×</button></div>
            <div className="rounded-2xl p-4" style={{ background: 'var(--bg-raised)' }}>
              <div className="text-[11px] font-extrabold" style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>1 · ON THE TV&apos;S BROWSER</div>
              <div className="text-[14px] mt-1">Go to <b>{host}/tv</b> and type:</div>
              <div className="text-[40px] font-black tracking-[0.25em] text-center mt-2" data-testid="screen-code">{code}</div>
            </div>
            <div className="rounded-2xl p-4 flex items-center gap-4" style={{ background: 'var(--bg-raised)' }}>
              <div className="shrink-0 rounded-xl p-2" style={{ width: 112, height: 112, background: '#fff' }} data-testid="screen-qr" dangerouslySetInnerHTML={{ __html: svg }} />
              <div className="text-[13.5px]"><div className="text-[11px] font-extrabold mb-1" style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>2 · TABLET OR LAPTOP</div>Scan this with its camera to open the live screen.</div>
            </div>
            <div className="rounded-2xl p-4 text-[13.5px]" style={{ background: 'var(--bg-raised)' }}>
              <div className="text-[11px] font-extrabold mb-1" style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>3 · CAST FROM THIS PHONE</div>
              Open the screen here, then use <b>Screen Mirroring</b> (iPhone) or <b>Cast</b> in Chrome&apos;s menu (Android) to send it to the TV.
            </div>
            <div className="grid grid-cols-2 gap-2">
              <a href={`/t/${tournamentId}/tv`} target="_blank" rel="noopener noreferrer" className="text-center rounded-full py-3 font-extrabold text-[14px]" style={{ background: 'var(--lime)', color: '#0b1220' }} data-testid="screen-open">Open the screen</a>
              <button type="button" onClick={copy} className="rounded-full py-3 font-bold text-[14px]" style={{ border: '1.5px solid var(--border)' }}>Copy link</button>
            </div>
            <p className="text-[11.5px]" style={{ color: 'var(--text-subtle)' }}>The screen updates by itself as each court scores. It shows first names and scores only.</p>
          </div>
        </div>
      )}
    </>
  )
}
