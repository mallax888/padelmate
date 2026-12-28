// The gift card itself, the same blue card the email shows: the amount, the club, and the code.
import Glyph from '@/components/ui/Glyph'

export default function GiftCardFace({ amount, club, code, small = false }: { amount: string; club: string; code?: string | null; small?: boolean }) {
  return (
    <div data-testid="gift-card-face" className="rounded-[18px] text-white relative overflow-hidden"
      style={{ padding: small ? '16px 18px' : '22px 22px 18px', background: 'radial-gradient(120% 90% at 100% 0%, rgba(127,176,255,.35), transparent 55%), linear-gradient(140deg, #1d3f8d, #2f6fe0)' }}>
      <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', opacity: 0.8 }}>PadelTech gift card</div>
      <div className="leading-none mt-2 price-figure" style={{ fontSize: small ? 30 : 40 }}>{amount}</div>
      <div className="text-[14px] font-semibold mt-1.5" style={{ opacity: 0.92 }}>to play at {club}</div>
      {code && <div className="mt-4 text-[14px] font-bold" style={{ fontFamily: 'ui-monospace, Menlo, monospace', letterSpacing: '0.08em' }}>{code}</div>}
      <span aria-hidden className="absolute text-[54px]" style={{ right: 14, bottom: 4, opacity: 0.22 }}><Glyph name="racket" /></span>
    </div>
  )
}
