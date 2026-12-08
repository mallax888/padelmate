import { createAdminClient } from '@/lib/supabase-admin'
import { Logo } from '@/components/ui/BrandMark'
import { verifyStop } from '@/lib/sms-server'
import { maskedMobile } from '@/lib/phone'
import TextsSwitch from '@/components/club/TextsSwitch'
import BackLink from '@/components/ui/BackLink'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Reminder texts | PadelTech', robots: { index: false } }

// Behind the "Stop texts" link in every reminder text.
export default async function TextsPage({ searchParams }: { searchParams: { u?: string; s?: string } }) {
  const valid = verifyStop(searchParams?.u, searchParams?.s)
  let me: { phone: string | null; sms_reminders: boolean } | null = null
  if (valid) {
    const { data } = await (createAdminClient() as any).from('profiles').select('phone, sms_reminders').eq('id', searchParams.u).maybeSingle()
    me = data ?? null
  }
  return (
    <main className="min-h-screen px-4 py-10 flex justify-center" style={{ background: 'radial-gradient(circle at 50% 0%, var(--brand-primary-muted), var(--bg-base) 60%)', color: 'var(--text-primary)' }}>
      <div className="w-full" style={{ maxWidth: 440 }}>
        <div className="mb-3"><BackLink /></div>
        <div className="mb-3"><Logo height={42} /></div>
        <div className="rounded-[22px] p-6" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="texts-page">
          {!me ? (
            <>
              <h1 className="text-xl font-extrabold" style={{ border: 0, padding: 0 }}>This link is not valid</h1>
              <p className="text-sm mt-2" style={{ color: 'var(--text-muted)' }}>It may be incomplete. Use the Stop texts link in the text we sent you.</p>
            </>
          ) : (
            <>
              <h1 className="text-xl font-extrabold" style={{ border: 0, padding: 0 }}>Reminder texts{me.phone ? ` to ${maskedMobile(me.phone)}` : ''}</h1>
              <TextsSwitch u={searchParams.u as string} s={searchParams.s as string} on={me.sms_reminders !== false} />
            </>
          )}
        </div>
      </div>
    </main>
  )
}
