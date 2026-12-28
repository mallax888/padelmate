// The page for a link that leads nowhere: the PadelTech mark, plain words, a lime button to find a club and a grey one
// to go home. Used by app/not-found.tsx (any dead link) and by a club's page when that club isn't on PadelTech right
// now (it names the club, and points to the live clubs nearby).
import Link from 'next/link'
import Glyph, { type GlyphName } from '@/components/ui/Glyph'
import BrandMark from '@/components/ui/BrandMark'
import BackLink from '@/components/ui/BackLink'

export type NearbyClub = { slug: string; name: string; region: string }

export default function NotFoundCard({ icon, kicker, title, text, action, nearby = [], testId = 'not-found' }: {
  icon: GlyphName; kicker: string; title: string; text: string; action: { label: string; href: string }; nearby?: NearbyClub[]; testId?: string
}) {
  return (
    <main className="min-h-screen px-4 pt-5 pb-10 md:px-10 md:pt-7 flex flex-col" style={{ background: 'radial-gradient(90% 50% at 50% 0%, var(--brand-primary-muted), var(--bg-base) 65%)', color: 'var(--text-primary)' }}>
      <div className="mx-auto w-full max-w-[440px]"><div className="mb-3"><BackLink /></div><BrandMark size={13} /></div>
      <div className="mx-auto w-full max-w-[440px] my-auto py-10 text-center" data-testid={testId}>
        <div aria-hidden className="mx-auto mb-4 flex items-center justify-center rounded-[24px] text-[34px]"
          style={{ width: 76, height: 76, background: 'linear-gradient(160deg,#2c5fc4,#1d3f8d)', boxShadow: '0 10px 30px rgba(44,95,196,.35)' }} data-icon={icon}><span style={{ color: '#ffffff' }}><Glyph name={icon} /></span></div>
        <div className="text-[11.5px] font-black uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>{kicker}</div>
        <h1 className="text-[26px] leading-[1.15] font-black mt-1.5" style={{ border: 0, padding: 0, letterSpacing: '-0.02em' }}>{title}</h1>
        <p className="text-[14.5px] mt-2.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{text}</p>
        <Link href={action.href} className="btn-main mt-6" style={{ borderRadius: 16 }} data-testid="not-found-action">{action.label}</Link>
        <Link href="/" className="btn-main btn-main-quiet mt-2.5" style={{ borderRadius: 16 }} data-testid="not-found-home">Go to PadelTech</Link>
        {nearby.length > 1 && (
          <div className="mt-7 text-left" id="nearby">
            <div className="text-[11.5px] font-extrabold uppercase mb-2.5 ml-0.5" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>Book now, nearby</div>
            <div className="flex flex-col gap-2.5">
              {nearby.map(v => (
                <Link key={v.slug} href={`/c/${v.slug}`} className="flex items-center gap-3.5 rounded-[20px] p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="not-found-nearby">
                  <span className="flex-1 min-w-0"><span className="block text-[15px] font-black truncate">{v.name}</span><span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{v.region}</span></span>
                  <span className="text-[18px] font-black" style={{ color: 'var(--label-blue)' }}>›</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
